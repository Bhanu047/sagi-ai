// Static checks for the iPhone, Android, glasses, window and documentation fixes.
// There is no Swift or Android compiler on the build servers used for these tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('iPhone pairing checks the whole host and the key letters', () => {
  const s = read('ios/Sagi/Link.swift');
  assert.match(s, /static func validHost\(_ h: String\) -> Bool/, 'validHost helper is missing');
  assert.match(s, /p\.count == 4/, 'host must have exactly four number parts');
  assert.match(s, /\$0 <= 255/, 'host numbers must be checked against 255');
  assert.match(s, /n\[0\] == 10 \|\| n\[0\] == 127/, 'private host ranges must be listed');
  assert.match(s, /Link\.validHost\(h\)/, 'pair() must use the full host check');
  assert.ok(s.includes('^[A-Za-z0-9_-]{20,40}$'), 'key must be checked with the exact letter set and length');
  assert.ok(s.includes('Link.validKey(k)'), 'pair() must validate the key');
  assert.ok(!s.includes('f.count >= 18'), 'old short key check must be gone');
  assert.ok(!s.includes('h.range(of: #"^(10|127|192\\.168'), 'old start-only host regex must be gone');
});

test('iPhone keeps the pairing key in the Keychain and never writes it to settings.json', () => {
  const s = read('ios/Sagi/Store.swift');
  assert.match(s, /import Security/);
  assert.match(s, /enum PCKeychain/);
  assert.match(s, /SecItemAdd\(/);
  assert.match(s, /SecItemCopyMatching\(/);
  assert.match(s, /PCKeychain\.write\(settings\.pcKey\)/);
  const enc = s.match(/func encode\(to e: Encoder\) throws \{([\s\S]*?)\n  \}/);
  assert.ok(enc, 'custom Settings encode is missing');
  assert.ok(!enc[1].includes('.pcKey'), 'Settings encode must not write pcKey');
  assert.match(s, /decodeIfPresent\(String\.self, forKey: \.pcKey\)/, 'old plain keys must still be read once for migration');
  assert.match(s, /lastError/, 'save errors must be kept for the owner');
});

test('iPhone downloads clear busy on every failure path', () => {
  const d = read('ios/Sagi/Download.swift');
  assert.ok(!d.includes('catch { return }'), 'move failure must not leave busy set');
  assert.match(d, /moveItem\(at: l, to: to\)[\s\S]{0,160}self\.busy = false/, 'save failure must clear busy');
  assert.match(d, /self\.ready = saved/, 'ready only when the file was saved');
  const m = read('ios/Sagi/Mouth.swift');
  assert.match(m, /The voice download failed[\s\S]{0,80}busy = false|self\.busy = false; self\.state = "The voice download failed/, 'bad voice download must clear busy');
  assert.match(m, /self\.busy = false; self\.state = good \?/);
  assert.ok(!m.includes('else { return }'), 'voice finish must not silently return');
});

test('old Android app: Bell receiver is private and the bridge is narrow', () => {
  const man = read('android/app/src/main/AndroidManifest.xml');
  assert.match(man, /<receiver android:name="\.Bell" android:exported="false">/);
  const s = read('android/app/src/main/java/com/bhanuvejendla/sagi/Main.java');
  assert.ok(!s.includes('AT_HOME'), 'old broad URL regex must be gone');
  assert.match(s, /static boolean homeHost\(String h\)/);
  assert.match(s, /n\[i\] > 255/, 'each address number must be checked');
  assert.match(s, /"\/p\/send"\.equals\(path\)/, 'only the phone paths are allowed');
  assert.match(s, /origin\.equals\("http:\/\/" \+ host \+ ":" \+ port\)/, 'Origin must match the target');
  assert.match(s, /setRequestProperty\("Origin", origin\); c\.setRequestProperty\("X-Sagi-Key", key\)/, 'only the two allowed headers are sent');
  assert.match(s, /b\.length > 2_000_000/, 'body size must be capped');
  assert.ok(!s.includes('h.keys()') && !s.includes('for (java.util.Iterator<String> i = h.keys()'), 'arbitrary header loop must be gone');
});

test('window clients: safe download name and visible startup error', () => {
  const sw = read('window/Sagi.swift');
  assert.match(sw, /lastPathComponent/);
  assert.ok(!sw.includes('dir.appendingPathComponent(n)'), 'raw suggested filename must not be used as a path');
  const cs = read('window/Sagi.cs');
  assert.match(cs, /MessageBox\.Show\(this, waiting\.Text/, 'startup error must be shown');
});

test('docs state the Windows ecosystem limit, Keychain storage and retired Android app', () => {
  const readme = read('README.md');
  assert.match(readme, /On Windows, the Ecosystem hub has Skills and Automations\. Sagi Link, MCP connectors and the Sync file need the Mac or Linux app\./);
  assert.match(readme, /On Windows, Skills and Automations work; Sagi Link, MCP connectors and file Sync need the Mac or Linux app\./);
  const eco = read('docs/ecosystem.md');
  assert.match(eco, /Ecosystem hub hides Link, Connectors and Sync/);
  assert.match(eco, /600,000 rounds/);
  assert.match(eco, /expire after 30 days without use/);
  const sec = read('SECURITY.md');
  assert.match(sec, /iOS Keychain/);
  assert.match(sec, /test jobs on pull requests never receive them/);
  assert.match(read('docs/android.md'), /old Android app in this repository is retired/);
  assert.match(read('docs/iphone.md'), /iPhone Keychain/);
});
