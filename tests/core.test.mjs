// Sagi Core: one brain for models, memory and safety. These tests use no AI and no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const code = fs.readFileSync(new URL('../www/core.js', import.meta.url), 'utf8');

function load(over = {}) {
  const calls = [], saved = { n: 0 };
  const box = {
    console, Date, setTimeout, clearTimeout,
    API: 'http://127.0.0.1:11434',
    set: { model: 'sagi', notes: [], one: false },
    models: ['sagi', 'gemma4:e4b', 'qwen3.5:4b'],
    saveSet() { saved.n++; },
    asked: t => /speak english/i.test(t) ? 'en' : '',
    letters: t => /[\u0C00-\u0C7F]/.test(t) ? 'te' : '',
    fetch: async (url, opts) => { calls.push({ url: String(url), opts, body: opts?.body ? JSON.parse(opts.body) : null }); return { ok: true, status: 200, json: async () => ({ message: { content: 'ok' } }) }; },
    ...over
  };
  vm.createContext(box);
  vm.runInContext(code + '\nglobalThis.Core = Core; globalThis.FAST = FAST; globalThis.INDIAN = INDIAN; globalThis.KEEP = KEEP;', box);
  return { Core: box.Core, box, calls, saved };
}
const jsonReply = (obj, ok = true, status = 200) => ({ ok, status, json: async () => obj });

test('one model is picked for every language and task', () => {
  const { Core, box } = load();
  assert.equal(Core.isIndian('te'), true); assert.equal(Core.isIndian('en'), false);
  assert.equal(Core.modelFor('chat', { lang: 'te' }), 'gemma4:e4b');
  assert.equal(Core.modelFor('chat', { lang: 'en' }), 'sagi');
  assert.equal(Core.modelFor('translate', { from: 'en', to: 'te' }), 'gemma4:e4b');
  assert.equal(Core.modelFor('translate', { from: 'es', to: 'fr' }), 'sagi');
  assert.equal(Core.modelFor('email'), 'sagi');
  assert.equal(Core.modelFor('write'), 'sagi');
  box.models = ['sagi'];
  assert.equal(Core.modelFor('chat', { lang: 'te' }), 'sagi');
  assert.equal(Core.modelFor('translate', { from: 'en', to: 'hi' }), 'sagi');
});
test('a chat in two languages stays with one model when memory holds only one', () => {
  const { Core, box } = load();
  box.set.one = true;
  const chat = { ai: 'sagi', m: [{ r: 'user', c: 'నమస్తే' }, { r: 'user', c: 'రేపు ఉదయం నాకు గుర్తు చేయి' }] };
  assert.equal(Core.pick('te', { chat }), 'gemma4:e4b');
  const mixed = { ai: 'gemma4:e4b', m: [{ r: 'user', c: 'నమస్తే' }, { r: 'user', c: 'hello' }] };
  assert.equal(Core.pick('en', { chat: mixed }), 'gemma4:e4b');
  const askedEn = { ai: 'gemma4:e4b', m: [{ r: 'user', c: 'నమస్తే' }, { r: 'user', c: 'please speak english' }] };
  assert.equal(Core.pick('en', { chat: askedEn }), 'sagi');
});

test('the local engine is checked, and model facts are kept', async () => {
  const { Core, calls } = load({
    fetch: async (url, opts) => {
      calls.push({ url: String(url), body: opts?.body ? JSON.parse(opts.body) : null });
      if (String(url).endsWith('/api/tags')) return jsonReply({ models: [{ name: 'sagi:latest' }, { name: 'qwen3.5:4b' }] });
      return jsonReply({ system: 'CUSTOM', capabilities: ['tools', 'vision'], details: { parameter_size: '8.2B' } });
    }
  });
  const list = await Core.refresh();
  assert.deepEqual(Array.from(list), ['qwen3.5:4b', 'sagi']);
  assert.equal(Core.state.online, true);
  assert.equal(Core.status().fast, true); assert.equal(Core.status().indian, false);
  const a = await Core.info('sagi'), b = await Core.info('sagi');
  assert.equal(a.system, 'CUSTOM'); assert.equal(a.vision, true); assert.equal(a.size, '8.2B');
  assert.equal(a, b);
  assert.equal(calls.filter(c => c.url.endsWith('/api/show')).length, 1);
  assert.equal(await Core.vision('sagi'), true);
});
test('an offline engine is clear, and a model without sight is noticed', async () => {
  const off = load({ fetch: async () => { throw new TypeError('Failed to fetch'); } });
  await assert.rejects(() => off.Core.refresh());
  assert.equal(off.Core.state.online, false);
  assert.match(off.Core.describe(new TypeError('Failed to fetch')), /lost its connection to Ollama/);
  assert.deepEqual(Array.from(off.Core.status().models), []);
  const noSight = load({ fetch: async () => jsonReply({ capabilities: ['tools'] }) });
  assert.equal(await noSight.Core.vision('sagi'), false);
  const unknown = load({ fetch: async () => ({ ok: false, status: 500, json: async () => ({}) }) });
  assert.equal(await unknown.Core.vision('sagi'), true);
});

test('every chat request has the same local shape', async () => {
  const { Core, calls } = load({
    fetch: async (url, opts) => {
      calls.push({ url: String(url), opts, body: opts?.body ? JSON.parse(opts.body) : null });
      return jsonReply({ message: { content: 'Hello there' } });
    }
  });
  const signal = new AbortController().signal, tools = [{ type: 'function', function: { name: 'read_file' } }], format = { type: 'object' };
  await Core.fetchChat([{ role: 'user', content: 'hi' }], { lang: 'en', stream: true, think: true, tools, format, options: { temperature: .3, num_predict: 20 }, signal });
  const r = calls[0];
  assert.equal(r.url, 'http://127.0.0.1:11434/api/chat');
  assert.equal(r.opts.method, 'POST');
  assert.equal(r.opts.headers['Content-Type'], 'application/json');
  assert.equal(r.opts.signal, signal);
  assert.equal(r.body.model, 'sagi'); assert.equal(r.body.stream, true); assert.equal(r.body.think, true);
  assert.equal(r.body.keep_alive, '6h');
  assert.deepEqual(r.body.options, { num_ctx: 16384, temperature: .3, num_predict: 20 });
  assert.deepEqual(r.body.tools, tools); assert.deepEqual(r.body.format, format);
  assert.deepEqual(r.body.messages, [{ role: 'user', content: 'hi' }]);
  assert.equal(Core.state.lastModel, 'sagi');
  const text = await Core.chat([{ role: 'user', content: 'hello' }], { options: { num_predict: 12 } });
  assert.equal(text, 'Hello there');
  const c = calls[1].body;
  assert.equal(c.stream, false); assert.equal(c.think, false);
  assert.deepEqual(c.options, { num_ctx: 16384, temperature: 0, num_predict: 12 });
  assert.equal(c.keep_alive, '6h');
  await Core.fetchChat([{ role: 'user', content: 'namaste' }], { task: 'translate', from: 'te', to: 'en' });
  assert.equal(calls[2].body.model, 'gemma4:e4b');
});
test('a failed answer explains itself, and the brain can test itself', async () => {
  const bad = load({ fetch: async () => jsonReply({ error: 'model "sagi" not found' }, false, 404) });
  await assert.rejects(() => bad.Core.chat([{ role: 'user', content: 'hi' }]), /not found/);
  assert.match(bad.Core.describe('model "sagi" not found'), /not on this computer/);
  assert.match(bad.Core.describe('out of memory'), /enough free memory/);
  assert.match(bad.Core.describe('llama runner terminated'), /stopped in the middle/);
  assert.match(bad.Core.describe('odd failure'), /^Something went wrong: odd failure$/);
  const good = load({ fetch: async () => jsonReply({ message: { content: 'Sagi Core is ready.' } }) });
  const ok = await good.Core.test();
  assert.equal(ok.ok, true); assert.equal(ok.model, 'sagi'); assert.equal(ok.text, 'Sagi Core is ready.');
  const lost = load({ fetch: async () => { throw new TypeError('Failed to fetch'); } });
  const no = await lost.Core.test();
  assert.equal(no.ok, false); assert.match(no.error, /Open the Ollama app/);
});

test('memory is one list, and secrets never go in', () => {
  const { Core, box, saved } = load();
  const m = Core.memory;
  assert.deepEqual(Array.from(m.all()), []);
  assert.equal(m.prompt(), '');
  assert.equal(m.add('').ok, false);
  assert.equal(m.add('I prefer short answers').ok, true);
  assert.equal(m.add('  I prefer   short answers ').same, true);
  assert.equal(box.set.notes.length, 1);
  assert.equal(saved.n, 1);
  assert.match(m.prompt(), /Notes your owner asked you to remember/);
  assert.match(m.prompt(), /- I prefer short answers/);
  assert.equal(m.add('my password is hunter2').secret, true);
  assert.match(m.add('my password is hunter2').reason, /Please do not save passwords/);
  assert.equal(m.add('my password is in the drawer').ok, true);
  assert.equal(m.add('4111 1111 1111 1111').secret, true);
  assert.equal(m.add('x'.repeat(401)).ok, false);
  assert.match(m.find('drawer').join(), /password is in the drawer/);
  assert.equal(m.remove('I PREFER SHORT ANSWERS'), 'I prefer short answers');
  assert.equal(m.all().length, 1);
  const second = m.add('Likes tea').note;
  assert.equal(m.removeAt(1), second);
  assert.equal(m.all().length, 1);
  m.clear(); assert.equal(m.all().length, 0);
  box.set.notes = Array.from({ length: 100 }, (_, i) => 'fact ' + i);
  assert.equal(m.add('one more').ok, false);
});

test('one safety rule decides when Sagi asks first', () => {
  const { Core } = load();
  const mode = Core.safety.toolMode;
  assert.equal(mode({ quiet: true }), 'quiet');
  assert.equal(mode({ safe: false }), 'card');
  assert.equal(mode({ safe: true }, { askMode: 'change' }), 'quiet');
  assert.equal(mode({ safe: true }, { askMode: 'all' }), 'card');
  assert.equal(mode({ web: true }, { web: true }), 'quiet');
  assert.equal(mode({ web: true }, { web: false }), 'card');
  assert.equal(mode({ web: true }, { auto: true, web: false }), 'quiet');
  assert.equal(mode({ safe: true, quiet: false }, { auto: true }), 'quiet');
  assert.equal(mode({ safe: false }, { auto: true }), 'blocked');
  assert.equal(mode({ safe: false }, { auto: true, remote: true }), 'auto-ask');
  assert.equal(mode({ safe: true }, { auto: true, choice: true, remote: true }), 'auto-ask');
  assert.equal(mode({ safe: true }, { auto: true, choice: true }), 'blocked');
  assert.equal(mode({ safe: false }, { auto: true, named: true }), 'quiet');
  assert.equal(mode({ safe: false }, { named: true }), 'card');
  assert.equal(mode({}, { web: true }), 'card');
});
