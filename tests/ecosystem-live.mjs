// Live ecosystem test. Run it while the real Sagi Go helper is listening on http://localhost:8765:
//   node tests/ecosystem-live.mjs
// It uses the real helper over HTTP and the real app modules. No helper responses are mocked.
// Optional env: SAGI_ECO_HOME (helper's HOME, to check the encrypted sync file on disk).
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const SagiSDK = require('../www/sagi-sdk.js');
const BASE = 'http://localhost:8765';
const root = new URL('../www/', import.meta.url);
const read = f => readFileSync(new URL(f, root), 'utf8');
const nodeFetch = globalThis.fetch.bind(globalThis);
const H = { 'Content-Type': 'application/json', Origin: BASE };
const passed = [];
const step = name => { passed.push(name); console.log('  ok  ' + name); };

async function raw(url, opts = {}) {
  const r = await nodeFetch(url, opts);
  const text = await r.text();
  let json = null; try { json = text ? JSON.parse(text) : null; } catch { }
  return { r, text, json };
}
async function page(op, body = {}) {
  const { r, text } = await raw(BASE + '/act?op=' + encodeURIComponent(op), { method: 'POST', headers: H, body: JSON.stringify(body) });
  if (!r.ok) throw Error('helper op ' + op + ' failed: HTTP ' + r.status + ' ' + text.slice(0, 200));
  return text;
}
async function pageJson(op, body = {}) { return JSON.parse(await page(op, body)); }
async function pageFail(op, body = {}, status = 400) {
  const { r, text } = await raw(BASE + '/act?op=' + encodeURIComponent(op), { method: 'POST', headers: H, body: JSON.stringify(body) });
  assert.equal(r.status, status, 'helper op ' + op + ' should fail with ' + status + ', got ' + r.status + ': ' + text.slice(0, 160));
  return text;
}

// The VM runs the real www scripts. Its fetch sends relative /act calls to the real helper with the Sagi Origin.
function makeEnv(settings = {}, extra = {}) {
  const store = new Map();
  const localStorage = {
    get length() { return store.size; },
    key(i) { return [...store.keys()][i] ?? null; },
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(k, String(v)); },
    removeItem(k) { store.delete(k); }
  };
  const get = (k, d) => { try { const v = localStorage.getItem('sagi.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const put = (k, v) => { try { localStorage.setItem('sagi.' + k, JSON.stringify(v)); return true; } catch { return false; } };
  const set = { name: '', notes: [], tasks: [], model: 'sagi', web: true, ...settings };
  const saveSet = () => put('settings', set);
  const toasts = [], sent = [];
  const liveFetch = (input, init = {}) => {
    let u = String(input);
    const headers = { ...(init.headers || {}) };
    if (u.startsWith('/')) { headers.Origin = BASE; u = BASE + u; }
    return nodeFetch(u, { ...init, headers });
  };
  const ctx = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, TextEncoder, TextDecoder, URL, URLSearchParams,
    Response, Request, Headers, AbortController, AbortSignal, DOMException, fetch: liveFetch,
    crypto: globalThis.crypto, btoa, atob, navigator: { language: 'en-US', platform: 'Linux' },
    localStorage, get, put, set, saveSet, API: 'http://127.0.0.1:11434', MAC: false, LINUX: false, models: [],
    toast: t => toasts.push(String(t)),
    el: (tag) => ({ tag, style: {}, setAttribute() { }, append() { }, remove() { }, addEventListener() { }, focus() { }, click() { } }),
    icon: () => ({}), $: () => null,
    send: async (text, spoken, bg) => { sent.push({ text, spoken, bg }); return { c: 'Automated answer for: ' + text }; },
    Me: { blocks: () => false },
    Deck: { did() { } },
    More: { notify() { } }
  };
  Object.assign(ctx, extra);
  vm.createContext(ctx);
  const load = (file, name) => {
    vm.runInContext(read(file), ctx, { filename: file });
    if (name) return vm.runInContext(name, ctx);
  };
  load('core.js', 'Core');
  load('act.js', 'Act');
  load('skills.js', 'Skills');
  load('connectors.js', 'Connectors');
  load('sync.js', 'Sync');
  load('automate.js', 'Automate');
  load('ecosystem.js', 'Ecosystem');
  const getv = name => vm.runInContext(name, ctx);
  return { ctx, store, localStorage, get, put, set, saveSet, toasts, sent, load, getv, Core: getv('Core'), Act: getv('Act'), Skills: getv('Skills'), Connectors: getv('Connectors'), Sync: getv('Sync'), Automate: getv('Automate'), Ecosystem: getv('Ecosystem') };
}

async function waitForJob(type, timeoutMs = 12000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const d = await pageJson('link_poll');
    const j = (d.jobs || []).find(x => x.type === type);
    if (j) return j;
    await new Promise(r => setTimeout(r, 120));
  }
  throw Error('Timed out waiting for a Link job of type ' + type);
}
async function waitFor(pred, timeoutMs = 15000, ms = 150) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) { const v = await pred(); if (v) return v; await new Promise(r => setTimeout(r, ms)); }
  throw Error('Timed out waiting for condition');
}

// 1. Real helper serves the app and enforces its origin rule.
async function testHelperBasics() {
  assert.equal((await raw(BASE + '/ping')).text, 'sagi-ok');
  const index = (await raw(BASE + '/')).text;
  assert.match(index, /\/ecosystem\.js/);
  assert.match(index, /\/projects\.js/);
  assert.equal((await raw(BASE + '/sagi-sdk.js')).text, read('sagi-sdk.js'));
  assert.equal((await raw(BASE + '/ecosystem.js')).text, read('ecosystem.js'));
  const noOrigin = await raw(BASE + '/act?op=link_status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(noOrigin.r.status, 403);
  const badOrigin = await raw(BASE + '/act?op=link_status', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://evil.example' }, body: '{}' });
  assert.equal(badOrigin.r.status, 403);
  const opt = await raw(BASE + '/link/v1/pair', { method: 'OPTIONS', headers: { Origin: 'https://other.example', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type' } });
  assert.equal(opt.r.status, 204);
  assert.equal(opt.r.headers.get('access-control-allow-origin'), '*');
  assert.match(opt.r.headers.get('access-control-allow-methods') || '', /POST/);
  step('helper serves app, checks Origin and CORS');
}

// 2. Real Link flow with SDK and real page ops.
async function testLink(env) {
  // Clean state first.
  await pageJson('link_toggle', { on: false });
  const before = await pageJson('link_status');
  for (const a of before.apps || []) await pageJson('link_revoke', { id: a.id });
  assert.equal((await raw(BASE + '/link/v1/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Nope' }) })).r.status, 403);
  await pageJson('link_toggle', { on: true });
  assert.equal((await pageJson('link_status')).enabled, true);
  step('Link is off by default, then turns on');

  // Manual pair -> appears in page status -> approved -> token only via pair poll -> denied flow.
  const p = await raw(BASE + '/link/v1/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Manual app', scopes: ['read', 'ask'] }) });
  assert.equal(p.r.status, 200);
  assert.match(p.json.id, /^pr_/); assert.match(p.json.code, /^\d{6}$/);
  const st = await pageJson('link_status');
  assert.equal(st.pending.some(x => x.id === p.json.id && x.name === 'Manual app'), true);
  const appr = await pageJson('link_approve', { code: p.json.code });
  assert.equal(appr.ok, true);
  const tokenRes = await raw(BASE + '/link/v1/pair?id=' + encodeURIComponent(p.json.id));
  assert.equal(tokenRes.json.status, 'approved');
  assert.match(tokenRes.json.token, /^slk_/);
  const manualToken = tokenRes.json.token;
  const manualStatus = await raw(BASE + '/link/v1/status', { headers: { Authorization: 'Bearer ' + manualToken } });
  assert.equal(manualStatus.r.status, 200);
  assert.equal((await raw(BASE + '/link/v1/status')).r.status, 401);
  await pageJson('link_revoke', { id: (await pageJson('link_status')).apps.find(a => a.name === 'Manual app').id });
  assert.equal((await raw(BASE + '/link/v1/status', { headers: { Authorization: 'Bearer ' + manualToken } })).r.status, 401);
  const p2 = await raw(BASE + '/link/v1/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Denied app' }) });
  await pageJson('link_deny', { code: p2.json.code });
  const denied = await raw(BASE + '/link/v1/pair?id=' + encodeURIComponent(p2.json.id));
  assert.equal(denied.json.status, 'denied');
  step('Link pairing, approval, token poll, revoke and deny');

  // Real SDK pair with owner approval, scopes, status, notify, remember, ask queue, errors.
  let approved = null;
  const sagi = await SagiSDK.pair('Live test app', {
    scopes: ['read', 'ask', 'remember', 'notify', 'automate'], pollMs: 250, timeoutMs: 15000,
    onCode: code => { approved = pageJson('link_approve', { code }); }
  });
  assert.ok(approved); await approved;
  const heartbeat = await pageJson('link_heartbeat', { online: true, model: 'sagi', name: 'Live' });
  assert.equal(heartbeat.ok, true);
  const status = await sagi.status();
  assert.equal(status.ok, true); assert.equal(status.online, true); assert.equal(status.name, 'Live'); assert.equal(status.model, 'sagi');
  assert.equal(await sagi.notify('Live ecosystem check', { title: 'Sagi test' }), true);
  step('SDK pairs with the real helper and calls status and notify');

  env.set.notes = [];
  const remP = sagi.remember('Live memory from the SDK', { pollMs: 250, timeoutMs: 15000 });
  const remJob = await waitForJob('remember');
  assert.equal(remJob.text, 'Live memory from the SDK');
  assert.equal(await env.Ecosystem.handleJob(remJob), true);
  assert.equal(await remP, 'Remembered.');
  assert.deepEqual(Array.from(env.Core.memory.all()), ['Live memory from the SDK']);
  step('Link remember job reaches real Core memory and returns to the app');

  const askP = sagi.ask('What is the live answer?', { pollMs: 250, timeoutMs: 15000 });
  const askJob = await waitForJob('ask');
  assert.equal(askJob.text, 'What is the live answer?');
  await pageJson('link_reply', { id: askJob.id, reply: 'Live helper answer.' });
  assert.equal(await askP, 'Live helper answer.');
  step('Link ask job goes out and the answer returns to the SDK');

  // Real Ecosystem.handleJob with no Ollama here: the error path must reach the SDK, not hang.
  const askErrP = sagi.ask('Are you there?', { pollMs: 250, timeoutMs: 20000 });
  const askErrJob = await waitForJob('ask');
  const handled = await env.Ecosystem.handleJob(askErrJob);
  assert.equal(handled, false);
  await assert.rejects(askErrP, /Ollama|connection|off/i);
  step('Link ask error path reports the real Core error to the app');

  const linkRule = env.Automate.add({ name: 'Live link rule', on: 'interval', every: 5, action: 'ask', prompt: 'Show the linked automation answer.', aloud: false, enabled: true });
  const autP = sagi.runAutomation('Live link rule', { pollMs: 250, timeoutMs: 15000 });
  const autJob = await waitForJob('automate');
  assert.equal(autJob.text, 'Live link rule');
  assert.equal(await env.Ecosystem.handleJob(autJob), true);
  assert.match(await autP, /Automated answer/);
  assert.equal(env.Automate.rules().find(x => x.id === linkRule.id).lastAt, linkRule.lastAt);
  env.Automate.remove(linkRule.id);
  env.sent.length = 0;
  step('SDK runAutomation job runs a rule through Link and the real Automations module');

  // Read-only app cannot ask, remember, notify or run automations; revoke stops it.
  let approved2 = null;
  const sagi2 = await SagiSDK.pair('Read only app', { scopes: ['read'], pollMs: 250, timeoutMs: 15000, onCode: c => { approved2 = pageJson('link_approve', { code: c }); } });
  assert.ok(approved2); await approved2;
  assert.equal((await sagi2.status()).ok, true);
  await assert.rejects(sagi2.ask('No'), /403|not allowed|answered/i);
  await assert.rejects(sagi2.remember('No'), /403|not allowed|answered/i);
  await assert.rejects(sagi2.notify('No'), /403|not allowed|answered/i);
  await assert.rejects(sagi2.runAutomation('Live link rule'), /403|not allowed|answered/i);
  const readApp = (await pageJson('link_status')).apps.find(a => a.name === 'Read only app');
  await pageJson('link_revoke', { id: readApp.id });
  await assert.rejects(() => sagi2.status(), /token is not valid/);
  step('Link scopes and revoke are enforced');

  // Clean up apps and turn Link off again.
  for (const a of (await pageJson('link_status')).apps || []) await pageJson('link_revoke', { id: a.id });
  await pageJson('link_toggle', { on: false });
}

// 3. Helper fetch and real Skills.
async function testSkillsAndFetch(env) {
  await pageFail('fetch', { url: 'http://example.com', method: 'GET' });
  await pageFail('fetch', { url: 'file:///etc/passwd', method: 'GET' });
  await pageFail('fetch', { url: 'https://user:pass@example.com', method: 'GET' });
  await pageFail('fetch', { url: 'https://example.com', method: 'DELETE' });
  await pageFail('fetch', { url: 'https://example.com', method: 'GET', hosts: ['api.github.com'] });
  const ex = await pageJson('fetch', { url: 'https://example.com', method: 'GET' });
  assert.equal(ex.status, 200); assert.match(ex.text, /Example Domain/);
  step('helper fetch allows only safe https GET/POST');

  const local = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Mcp-Session-Id', 'live-sess');
      res.end(JSON.stringify({ ok: true, body, auth: req.headers.authorization || '' }));
    });
  });
  await new Promise(r => local.listen(0, '127.0.0.1', r));
  const localUrl = 'http://127.0.0.1:' + local.address().port + '/mcp';
  try {
    const proxied = await pageJson('mcp_http', { url: localUrl, headers: { Authorization: 'Bearer live' }, body: '{"jsonrpc":"2.0"}' });
    assert.equal(proxied.status, 200);
    assert.equal(proxied.sessionId, 'live-sess');
    const inner = JSON.parse(proxied.text);
    assert.equal(inner.auth, 'Bearer live');
    assert.equal(inner.body, '{"jsonrpc":"2.0"}');
    await pageFail('mcp_http', { url: 'http://example.com/mcp', body: '{}' });
  } finally { local.close(); }
  step('helper mcp_http proxy sends POST locally and refuses unsafe http');

  const gh = env.Skills.CATALOG.find(s => s.id === 'github-repo');
  const r = env.Skills.install(gh);
  assert.equal(r.ok, true);
  assert.ok((env.Act.tools({}) || []).some(t => t.function.name === 'skill_github_repo'));
  const msg = { acts: [] };
  const x = { text: 'Look up the repo', auto: true, paint() { }, signal: new AbortController().signal, ask: null, here: null };
  const out = await env.Act.run('skill_github_repo', { owner: 'Bhanu047', name: 'sagi-ai' }, msg, x);
  assert.match(out, /External information/);
  assert.match(out, /sagi-ai/);
  assert.equal(msg.acts.length, 1);
  assert.equal(msg.acts[0].no, undefined);
  assert.match(msg.acts[0].line, /Used skill: GitHub repo/);
  step('web skill installed, registered and ran through the real helper fetch');

  const html = env.Skills.CATALOG.find(s => s.id === 'public-holidays');
  assert.equal(env.Skills.install(html).ok, true);
  assert.ok((env.Act.tools({}) || []).some(t => t.function.name === 'skill_public_holidays'));
  await assert.rejects(env.Skills.fetchText('http://example.com'), /https/i);
  step('second web skill registers and http is refused');

  const bk = env.Skills.CATALOG.find(s => s.id === 'book-search');
  assert.equal(env.Skills.install(bk).ok, true);
  const msg2 = { acts: [] };
  const x2 = { text: 'Search books', auto: true, paint() { }, signal: new AbortController().signal, ask: null, here: null };
  const books = await env.Act.run('skill_book_search', { query: 'the hobbit' }, msg2, x2);
  assert.match(books, /External information/);
  assert.match(books, /hobbit/i);
  step('catalog book skill returns real Open Library data');

  // Prompt skill in the same module.
  const ps = env.Skills.install(env.Skills.CATALOG.find(s => s.prompt));
  assert.equal(ps.ok, true);
  assert.match(env.Skills.promptFor(ps.skill.id, { text: 'Hello world' }), /Hello world/);
  step('prompt skill installs and renders');
}

// 4. Real encrypted sync through helper folder.
async function testSync(envA) {
  await pageFail('sync_read', { folder: '../outside' });
  await pageFail('sync_read', { folder: '/tmp/absolute' });
  await pageFail('sync_write', { folder: '../outside', data: 'x' });
  await pageFail('sync_write', { folder: 'SagiSync/../../outside', data: 'x' });
  envA.set.notes = ['Note A'];
  envA.Sync.begin();
  const a1 = await envA.Sync.syncNow('live-passphrase-123');
  assert.equal(a1.ok, true); assert.equal(a1.pushed, true);
  const home = process.env.SAGI_ECO_HOME;
  if (home) {
    const file = path.join(home, 'SagiSync', 'sagi-sync.enc');
    assert.ok(existsSync(file), 'encrypted file should exist in helper HOME/SagiSync');
    const disk = readFileSync(file, 'utf8');
    assert.ok(statSync(file).size > 100);
    assert.equal(disk.includes('Note A'), false, 'plaintext must not be on disk');
    assert.equal(disk.includes('live-passphrase-123'), false);
    assert.equal(JSON.parse(disk).kdf, 'PBKDF2-SHA256');
  }
  step('Sync pushes a locked file through the real helper');

  const envB = makeEnv({ notes: ['Note B'], name: 'B' });
  envB.Sync.begin();
  await assert.rejects(() => envB.Sync.syncNow('wrong-passphrase'), /passphrase is wrong/i);
  const b1 = await envB.Sync.syncNow('live-passphrase-123');
  assert.equal(b1.ok, true); assert.equal(b1.merged, true);
  assert.deepEqual(Array.from(envB.set.notes).sort(), ['Note A', 'Note B']);
  step('Sync rejects a wrong passphrase and merges a second computer');

  const a2 = await envA.Sync.syncNow('live-passphrase-123');
  assert.equal(a2.ok, true);
  assert.deepEqual(Array.from(envA.set.notes).sort(), ['Note A', 'Note B']);
  step('Sync merges the other computer back');
}

// 5. Real local MCP server through helper, plus Connectors with a real remote server.
async function testConnectors(env) {
  const fixture = fileURLToPath(new URL('mcp-fixture.mjs', import.meta.url));
  const childEnv = { MCP_CHILD: '1' };
  const direct = body => pageJson('mcp', { command: process.execPath, args: [fixture], env: childEnv, ...body });
  const list = await direct({ action: 'list' });
  assert.equal(list.tools.length, 1); assert.equal(list.tools[0].name, 'echo');
  const c1 = await direct({ action: 'call', tool: 'echo', arguments: { text: 'hello' } });
  const c2 = await direct({ action: 'call', tool: 'echo', arguments: { text: 'again' } });
  const m1 = /^Echo: hello pid=(\d+) child=(\d+)$/.exec(c1.content[0].text);
  const m2 = /^Echo: again pid=(\d+) child=(\d+)$/.exec(c2.content[0].text);
  assert.ok(m1 && m2, c1.content[0].text + ' / ' + c2.content[0].text);
  assert.equal(m1[1], m2[1], 'the server process must be reused');
  assert.equal(m1[2], m2[2], 'the child process must come from the same server');
  await direct({ action: 'stop' });
  const alive = pid => {
    try {
      const stat = readFileSync('/proc/' + pid + '/stat', 'utf8');
      const state = stat.slice(stat.lastIndexOf(')') + 2, stat.lastIndexOf(')') + 3);
      return state !== 'Z';
    } catch { return false; }
  };
  const gone = async pid => {
    for (let i = 0; i < 25; i++) { if (!alive(pid)) return true; await new Promise(r => setTimeout(r, 100)); }
    return !alive(pid);
  };
  assert.ok(await gone(+m1[1]), 'the server process must stop');
  assert.ok(await gone(+m1[2]), 'the child process must stop with its group');
  await pageFail('mcp', { command: '/definitely/not/here', args: [], action: 'list' });
  step('helper reuses one local MCP process and stop kills its process group');

  const add = env.Connectors.add({ name: 'Fixture', kind: 'stdio', command: process.execPath, args: [fixture] });
  assert.equal(add.ok, true);
  const conn = await env.Connectors.connect(add.connector.id);
  assert.equal(conn.ok, true, conn.reason || '');
  assert.equal(conn.tools.length, 1);
  const names = (env.Act.tools({}) || []).map(t => t.function.name);
  assert.ok(names.some(n => /^mcp_fixture_echo$/.test(n)), 'stdio tool should register: ' + names.filter(n => n.startsWith('mcp_')).join(','));
  env.Connectors.remove(add.connector.id);
  assert.equal((env.Act.tools({}) || []).some(n => /^mcp_fixture_echo$/.test(n)), false);
  step('local connector lists, registers, stops and removes tools');

  const remote = env.Connectors.add({ name: 'DeepWiki', kind: 'http', url: 'https://mcp.deepwiki.com/mcp' });
  assert.equal(remote.ok, true);
  const rc = await env.Connectors.connect(remote.connector.id);
  if (rc.ok) {
    assert.ok(rc.tools.length > 0);
    const toolNames = (env.Act.tools({}) || []).map(t => t.function.name).filter(n => n.startsWith('mcp_deepwiki_'));
    assert.ok(toolNames.length > 0, 'remote tools should register');
    env.Connectors.remove(remote.connector.id);
    step('real remote MCP (DeepWiki) connects and registers ' + toolNames.length + ' tools');
  } else {
    console.log('  note remote DeepWiki MCP did not connect: ' + rc.reason);
    env.Connectors.remove(remote.connector.id);
  }
}

// 6. Real Automations module using its default send path.
async function testAutomations(env) {
  const r = env.Automate.add({ name: 'Live auto', on: 'interval', every: 5, action: 'ask', prompt: 'Show the live automation answer.', aloud: false, enabled: true });
  const saved = env.Automate.rules().find(x => x.id === r.id);
  saved.lastAt = Date.now() - 6 * 60000;
  env.saveSet();
  const ran = await env.Automate.tick(new Date());
  assert.equal(ran, r.id);
  assert.equal(env.sent.length, 1);
  assert.equal(env.sent[0].text, 'Show the live automation answer.');
  assert.match(env.sent[0].bg.chat.title, /^Automation: Live auto/);
  assert.match(env.Automate.rules()[0].lastResult, /Automated answer/);
  step('automation tick runs its rule through send');
}

async function main() {
  try { await raw(BASE + '/ping'); } catch { console.error('Sagi helper is not running on localhost:8765. Start it first.'); process.exit(2); }
  const env = makeEnv({ name: 'A' });
  console.log('Live ecosystem checks against the real helper at ' + BASE);
  await testHelperBasics();
  await testLink(env);
  await testSkillsAndFetch(env);
  await testSync(env);
  await testConnectors(env);
  await testAutomations(env);
  console.log('\nAll ' + passed.length + ' live ecosystem checks passed.');
}
main().catch(e => { console.error('\nLIVE CHECK FAILED:', e && e.stack || e); process.exit(1); });
