import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const SagiSDK = require('../www/sagi-sdk.js');

function mockFetch(list) {
  const calls = [];
  const old = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    calls.push({ url: String(url), method: opts.method || 'GET', headers: opts.headers || {}, body: opts.body ? JSON.parse(opts.body) : undefined });
    if (!list.length) throw Error('unexpected fetch ' + url);
    const item = list.shift();
    const code = item.code || 200;
    return new Response(item.text != null ? item.text : JSON.stringify(item.json ?? {}), { status: code, headers: { 'Content-Type': 'application/json' } });
  };
  return { calls, restore: () => { globalThis.fetch = old; } };
}

test('pair waits for owner approval and returns a ready client', async () => {
  const m = mockFetch([
    { json: { id: 'pr_1', code: '123456' } },
    { json: { status: 'pending' } },
    { json: { status: 'approved', token: 'slk_abc', name: 'Notes app', scopes: ['read', 'ask'] } }
  ]);
  try {
    let shown = '';
    const sagi = await SagiSDK.pair('Notes app', { scopes: ['read', 'ask'], pollMs: 1, onCode: c => { shown = c; } });
    assert.equal(shown, '123456');
    assert.equal(sagi.base, 'http://localhost:8765/link/v1');
    assert.deepEqual(sagi.scopes, ['read', 'ask']);
    assert.equal(m.calls[0].url, 'http://localhost:8765/link/v1/pair');
    assert.deepEqual(m.calls[0].body, { name: 'Notes app', scopes: ['read', 'ask'] });
    assert.equal(m.calls[1].url, 'http://localhost:8765/link/v1/pair?id=pr_1');
  } finally { m.restore(); }
});

test('pair stops on deny or timeout and rejects bad scopes', async () => {
  let m = mockFetch([{ json: { id: 'pr_1', code: '1' } }, { json: { status: 'denied' } }]);
  try { await assert.rejects(() => SagiSDK.pair('X', { pollMs: 1, scopes: ['read'] }), /did not approve/); } finally { m.restore(); }
  await assert.rejects(() => SagiSDK.pair('X', { scopes: ['root'] }), /Unknown scope/);
  await assert.rejects(() => SagiSDK.pair('', {}), /name/);
  await assert.rejects(() => SagiSDK.pair('X', { base: 'localhost:8765' }), /http/);
});

test('ask polls the result and sends the bearer token', async () => {
  const m = mockFetch([
    { json: { id: 'jl_1', status: 'waiting' } },
    { json: { id: 'jl_1', status: 'waiting' } },
    { json: { id: 'jl_1', status: 'done', reply: 'Two meetings today.' } }
  ]);
  try {
    const sagi = SagiSDK.connect({ token: 'slk_abc' });
    const answer = await sagi.ask('What is today like?', { pollMs: 1 });
    assert.equal(answer, 'Two meetings today.');
    assert.equal(m.calls[0].url, 'http://localhost:8765/link/v1/ask');
    assert.equal(m.calls[0].headers.Authorization, 'Bearer slk_abc');
    assert.deepEqual(m.calls[0].body, { text: 'What is today like?' });
    assert.equal(m.calls[2].url, 'http://localhost:8765/link/v1/result?id=jl_1');
    assert.equal(m.calls[2].headers.Authorization, 'Bearer slk_abc');
  } finally { m.restore(); }
});

test('remember, notify, status and errors use simple words', async () => {
  const m = mockFetch([
    { json: { id: 'jl_2' } },
    { json: { id: 'jl_2', status: 'done', reply: 'Remembered.' } },
    { json: { ok: true } },
    { json: { ok: true, online: true, model: 'sagi' } },
    { code: 401, json: { error: 'bad token' } },
    { code: 403, json: { error: 'Sagi Link is off.' } }
  ]);
  try {
    const sagi = SagiSDK.connect({ token: 'slk_abc' });
    assert.equal(await sagi.remember('I like tea.', { pollMs: 1 }), 'Remembered.');
    assert.equal(m.calls[0].body.text, 'I like tea.');
    assert.equal(await sagi.notify('Files ready', { title: 'Sagi' }), true);
    assert.equal(m.calls[2].body.title, 'Sagi');
    const st = await sagi.status();
    assert.equal(st.online, true);
    await assert.rejects(() => sagi.status(), /token is not valid/);
    await assert.rejects(() => sagi.status(), /Link is off/);
    assert.throws(() => SagiSDK.connect({}), /token/);
    await assert.rejects(() => sagi.ask('  '), /question/);
  } finally { m.restore(); }
});

test('network and job errors do not leak help text', async () => {
  const m = mockFetch([{ code: 500, json: { error: '' } }]);
  try {
    const sagi = SagiSDK.connect({ token: 'slk_abc' });
    await assert.rejects(() => sagi.status(), /answered with 500/);
  } finally { m.restore(); }
  const old = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError('fetch failed'); };
  try {
    await assert.rejects(() => SagiSDK.connect({ token: 'slk_abc' }).status(), /not answering/);
  } finally { globalThis.fetch = old; }
});

test('runAutomation posts the rule name or id and returns the reply', async () => {
  assert.equal(SagiSDK.SCOPES.includes('automate'), true);
  const m = mockFetch([
    { json: { id: 'jl_3' } },
    { json: { id: 'jl_3', status: 'done', reply: 'Plan ready.' } }
  ]);
  try {
    const sagi = SagiSDK.connect({ token: 'slk_abc' });
    const answer = await sagi.runAutomation('  Morning   plan ', { pollMs: 1 });
    assert.equal(answer, 'Plan ready.');
    assert.equal(m.calls[0].url, 'http://localhost:8765/link/v1/automate');
    assert.deepEqual(m.calls[0].body, { id: 'Morning plan' });
    await assert.rejects(() => sagi.runAutomation('   '), /automation/i);
  } finally { m.restore(); }
});
