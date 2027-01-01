// Static checks for the installers, the Windows server script and the CI workflows.
// No Windows or Mac runner is needed: these tests read the files and check the safety rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

function jobBlock(text, name) {
  const m = new RegExp('\\n  ' + name + ':[^\\n]*\\n').exec(text);
  assert.ok(m, 'missing job ' + name);
  const rest = text.slice(m.index + 1);
  const end = /\n  [a-z][a-z0-9-]*:(?:[^\n]*)?\n/.exec(rest.slice(1));
  return end ? rest.slice(0, end.index + 1) : rest;
}

test('shell installers have valid syntax', () => {
  for (const f of ['install.sh', 'install-linux.sh']) {
    const r = spawnSync('bash', ['-n', path.join(root, f)], { encoding: 'utf8' });
    assert.equal(r.status, 0, f + ': ' + r.stderr);
  }
});

test('pull request jobs never get signing secrets', () => {
  const text = read('.github/workflows/tests.yml');
  const jobs = ['rules', 'mac', 'mac-apple', 'windows', 'linux', 'mac-sign', 'windows-sign', 'release', 'update'];
  for (const name of jobs) {
    const block = jobBlock(text, name);
    const hasSecret = /secrets\./.test(block);
    if (['mac-sign', 'windows-sign'].includes(name)) {
      assert.ok(hasSecret, name + ' should hold the signing secrets');
      assert.match(block, /if: github\.ref == 'refs\/heads\/main' && github\.event_name != 'pull_request'/);
    } else {
      assert.equal(hasSecret, false, name + ' must not use repository secrets');
    }
  }
  const mac = jobBlock(text, 'mac');
  assert.doesNotMatch(mac, /Sign and notarize|MAC_CERT/);
  const win = jobBlock(text, 'windows');
  assert.doesNotMatch(win, /Sign the setup program|WIN_CERT/);
  const rel = jobBlock(text, 'release');
  assert.match(rel, /needs: \[rules, mac, windows, linux, mac-sign, windows-sign\]/);
});

test('mobile workflows run checks on pull requests and publish safely', () => {
  const ip = read('.github/workflows/iphone.yml');
  assert.match(ip, /pull_request:/);
  assert.doesNotMatch(ip, /secrets\./);
  const pub = jobBlock(ip, 'publish');
  assert.match(pub, /github\.event_name != 'pull_request'/);
  const and = read('.github/workflows/android.yml');
  assert.match(and, /pull_request:/);
  assert.doesNotMatch(and, /secrets\./);
  assert.doesNotMatch(and, /\n  publish:/);
  assert.doesNotMatch(and, /contents: write/);
});

test('Windows updater stages a new folder first and can roll back', () => {
  const s = read('get.ps1');
  assert.match(s, /\$stage = "\$dest\.new"/);
  assert.match(s, /Move-Item -LiteralPath \$stage -Destination \$dest/);
  assert.match(s, /if \(\$swapped\)/);
  assert.match(s, /Move-Item -LiteralPath \$old -Destination \$dest/);
  assert.doesNotMatch(s, /Copy-Item \(Join-Path \$From '\*'\) \$dest -Recurse/);
});

test('Mac and Linux installers stage files and can roll back', () => {
  for (const f of ['install.sh', 'install-linux.sh']) {
    const s = read(f);
    assert.match(s, /STAGE="\$DEST\.new"; OLD="\$DEST\.old"; SWAPPED=0/, f);
    assert.match(s, /rollback\(\)/, f);
    assert.match(s, /trap finish EXIT/, f);
    assert.match(s, /\[ -s "\$STAGE\/www\/index\.html" \] && \[ -x "\$STAGE\/sagi-helper" \]/, f);
    assert.doesNotMatch(s, /rm -rf "\$DEST\/www"/, f);
  }
});

test('Windows setup waits with a limit and checks the version it installed', () => {
  const s = read('setup/Setup.cs');
  assert.match(s, /FromMinutes\(30\)/);
  assert.match(s, /WaitForExit\(1000\)/);
  assert.match(s, /tag\.TrimStart\('v'\)/);
  assert.match(s, /p\.Kill\(\)/);
});

test('Windows server caps bodies, logs errors and runs updates in the background', () => {
  const s = read('start.ps1');
  assert.match(s, /function Read-Body\(\$request, \[int64\]\$max = 25MB\)/);
  assert.match(s, /ContentLength64 -gt 64KB/);
  assert.match(s, /sagi-error\.log/);
  assert.match(s, /Write-ErrLog/);
  assert.match(s, /StatusCode = 500/);
  assert.match(s, /\$get = Join-Path \$PSScriptRoot 'get\.ps1'/);
  assert.doesNotMatch(s, /-DownloadOnly/);
});
