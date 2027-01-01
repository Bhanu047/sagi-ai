import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const code = readFileSync(new URL('../www/ecosystem.js', import.meta.url), 'utf8');

function load(over = {}) {
  const calls = [];
  const notes = [];
  const ctx = {
    Core: {
      state: { online: true },
      memory: {
        add: t => { if (/password/i.test(t)) return { ok: false, reason: 'Please do not save passwords.' }; notes.push(t); return { ok: true }; },
        prompt: () => 'Notes your owner asked you to remember:\n- I like short answers',
        all: () => notes.slice()
      },
      chat: async (messages, opts) => { calls.push({ messages, opts }); return '  Sagi says hello.  '; },
      describe: e => 'Friendly: ' + (e && e.message || e)
    },
    Act: { kit: { call: async () => { throw Error("Sagi's helper is not running."); } } },
    set: { model: 'sagi', name: 'Bhanu' },
    toast: () => { },
    console
  };
  Object.assign(ctx, over);
  vm.runInNewContext(code + '\n;globalThis.__Ecosystem = Ecosystem;', ctx);
  return { Eco: ctx.__Ecosystem, calls, notes };
}

test('ask jobs answer with Core chat, memory and the chosen model task', async () => {
  const { Eco, calls } = load();
  const replies = [];
  const ok = await Eco.handleJob({ id: 'jl_1', type: 'ask', app: 'Phone', text: 'What did I ask you to remember?' }, async (id, body) => { replies.push({ id, ...body }); });
  assert.equal(ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].opts.task, 'chat');
  assert.match(calls[0].messages[0].content, /You are Sagi/);
  assert.match(calls[0].messages[0].content, /I like short answers/);
  assert.equal(calls[0].messages[1].content, 'What did I ask you to remember?');
  assert.deepEqual(replies, [{ id: 'jl_1', reply: 'Sagi says hello.' }]);
});

test('remember jobs use Core memory and reject secrets', async () => {
  const { Eco, notes } = load();
  const replies = [];
  const back = async (id, body) => { replies.push({ id, ...body }); };
  assert.equal(await Eco.handleJob({ id: 'jl_2', type: 'remember', text: 'My sister lives in Dallas.' }, back), true);
  assert.deepEqual(notes, ['My sister lives in Dallas.']);
  assert.equal(replies[0].reply, 'Remembered.');
  assert.equal(await Eco.handleJob({ id: 'jl_3', type: 'remember', text: 'my password is hunter2' }, back), false);
  assert.match(replies[1].error, /do not save passwords/);
});

test('offline brain and unknown jobs send a clear error back', async () => {
  const { Eco } = load({ Core: { state: { online: false }, memory: { prompt: () => '' }, chat: async () => 'x', describe: e => e.message } });
  const replies = [];
  const back = async (id, body) => { replies.push({ id, ...body }); };
  await Eco.handleJob({ id: 'jl_4', type: 'ask', text: 'Hi' }, back);
  assert.match(replies[0].error, /local AI is off/);
  await Eco.handleJob({ id: 'jl_5', type: 'open_pod_bay' }, back);
  assert.match(replies[1].error, /not supported/);
  assert.equal(await Eco.handleJob(null, back), false);
});

test('the hub starts with link off in a preview and exposes all panels', async () => {
  const { Eco } = load();
  await Eco.linkStatus();
  assert.equal(Eco.link.ok, false);
  assert.equal(JSON.stringify(Eco.PANELS), JSON.stringify(['link', 'skills', 'connectors', 'sync', 'automations']));
});
