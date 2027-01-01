import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const code = readFileSync(new URL('../www/automate.js', import.meta.url), 'utf8');

function load(extra = {}) {
  const store = { set: { automations: [] }, saved: 0 };
  const ctx = {
    set: store.set,
    saveSet: () => { store.saved++; },
    toast: () => { },
    setTimeout: () => 0,
    setInterval: () => 0,
    clearTimeout: () => { },
    clearInterval: () => { },
    Date, Math, JSON, Object, Array, String, Number, Error,
    ...extra
  };
  ctx.globalThis = ctx;
  vm.runInNewContext(code + '\n;globalThis.Automate = Automate;', ctx);
  return { A: ctx.Automate, ctx, store };
}

test('validate accepts a good rule and rejects bad rules', () => {
  const { A } = load();
  const r = A.validate({ name: '  Morning   plan ', on: 'schedule', time: '8:05', days: 'work', action: 'ask', prompt: ' Plan my day ', aloud: true });
  assert.equal(r.name, 'Morning plan');
  assert.equal(r.time, '08:05');
  assert.equal(r.days, 'work');
  assert.equal(r.aloud, true);
  assert.equal(r.enabled, true);
  assert.equal(r.action, 'ask');
  assert.equal(r.prompt, 'Plan my day');
  assert.throws(() => A.validate({ name: '', prompt: 'x' }), /name/i);
  assert.throws(() => A.validate({ name: 'A', on: 'schedule', time: '25:00', prompt: 'x' }), /time/i);
  assert.throws(() => A.validate({ name: 'A', on: 'interval', every: 2, prompt: 'x' }), /interval/i);
  assert.throws(() => A.validate({ name: 'A', on: 'schedule', time: '09:00', prompt: '' }), /do/i);
  assert.throws(() => A.validate({ name: 'A', on: 'schedule', time: '09:00', action: 'skill', skillId: '' }), /skill/i);
  const s = A.validate({ name: 'Skill run', on: 'startup', action: 'skill', skillId: 'explain', skillInputs: { text: ' hello ', badKey: 'x' } });
  assert.equal(s.on, 'startup');
  assert.deepEqual(JSON.parse(JSON.stringify(s.skillInputs)), { text: 'hello' });
});

test('schedule due windows, days and lastDay', () => {
  const { A } = load();
  const mon = new Date(2027, 0, 4, 8, 0, 0); // Monday
  const rule = { enabled: true, on: 'schedule', time: '08:00', days: 'all' };
  assert.equal(A.due(rule, new Date(2027, 0, 4, 7, 59)), false);
  assert.equal(A.due(rule, mon), true);
  assert.equal(A.due(rule, new Date(2027, 0, 4, 19, 59)), true);
  assert.equal(A.due(rule, new Date(2027, 0, 4, 20, 0)), false);
  assert.equal(A.due({ ...rule, lastDay: '2027-01-04' }, mon), false);
  assert.equal(A.due({ ...rule, lastDay: '2027-01-04' }, new Date(2027, 0, 5, 8, 0)), true);
  assert.equal(A.due({ ...rule, days: 'work' }, new Date(2027, 0, 9, 8, 0)), false); // Saturday
  assert.equal(A.due({ ...rule, days: 'work' }, mon), true);
  assert.equal(A.due({ ...rule, days: '1' }, mon), true);
  assert.equal(A.due({ ...rule, days: '1' }, new Date(2027, 0, 5, 8, 0)), false);
  assert.equal(A.due({ ...rule, enabled: false }, mon), false);
});

test('interval and startup due rules', () => {
  const { A } = load();
  const base = new Date(2027, 0, 4, 9, 0, 0).getTime();
  const rule = { enabled: true, on: 'interval', every: 30, lastAt: base };
  assert.equal(A.due(rule, new Date(base + 29 * 60000)), false);
  assert.equal(A.due(rule, new Date(base + 30 * 60000)), true);
  assert.equal(A.due({ ...rule, lastAt: 0 }, new Date(base + 60 * 60000)), false);
  const s = { enabled: true, on: 'startup' };
  const session = { id: 'sess1', startedAt: base };
  assert.equal(A.due(s, new Date(base + 10000), { session }), false);
  assert.equal(A.due(s, new Date(base + 15000), { session }), true);
  assert.equal(A.due({ ...s, lastStart: 'sess1' }, new Date(base + 20000), { session }), false);
  assert.equal(A.due(s, new Date(base + 20000), {}), false);
});

test('add, setOn, remove and persistence', () => {
  const { A, store } = load();
  const now = new Date(2027, 0, 4, 8, 30);
  const past = A.add({ name: 'Past', on: 'schedule', time: '08:00', days: 'all', prompt: 'x' }, now);
  assert.equal(past.id.startsWith('au_'), true);
  assert.equal(past.lastDay, '2027-01-04');
  const future = A.add({ name: 'Future', on: 'schedule', time: '10:00', days: 'all', prompt: 'x' }, now);
  assert.equal(future.lastDay, undefined);
  const every = A.add({ name: 'Often', on: 'interval', every: 15, prompt: 'x' }, now);
  assert.equal(every.lastAt, now.getTime());
  assert.ok(every.updatedAt > 0);
  assert.equal(store.set.automations.length, 3);
  assert.ok(store.saved >= 3);
  // Disabled rules never run, and the change carries a new update time for Sync.
  every.updatedAt = 1;
  assert.equal(A.setOn(every.id, false), true);
  assert.ok(every.updatedAt > 1);
  assert.equal(A.due(every, new Date(now.getTime() + 60 * 60000)), false);
  // Re-enabling an interval restarts its wait.
  const later = new Date(now.getTime() + 90 * 60000);
  assert.equal(A.setOn(every.id, true, later), true);
  assert.equal(A.due(every, now), false);
  assert.equal(A.due(every, new Date(later.getTime() + 15 * 60000)), true);
  assert.equal(A.remove(every.id), true);
  assert.equal(A.remove('missing'), false);
  assert.equal(store.set.automations.length, 2);
});

test('tick runs a due rule once, skips when busy, and saves the result', async () => {
  const { A, ctx } = load();
  const now = new Date(2027, 0, 4, 8, 0);
  A.add({ name: 'Morning plan', on: 'schedule', time: '08:00', days: 'all', prompt: 'Plan my day' }, new Date(2027, 0, 3, 12, 0));
  const calls = [];
  A.testRunner = async (prompt, opts) => { calls.push({ prompt, rule: opts.rule.name, aloud: opts.aloud }); return { c: 'Here is your plan.' }; };
  // Busy Sagi waits.
  ctx.job = { chat: {} };
  assert.equal(await A.tick(now), null);
  ctx.job = null;
  const first = await A.tick(now);
  assert.equal(first, A.rules()[0].id);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], { prompt: 'Plan my day', rule: 'Morning plan', aloud: false });
  assert.equal(A.rules()[0].lastResult, 'Here is your plan.');
  assert.equal(A.rules()[0].lastDay, '2027-01-04');
  assert.equal(await A.tick(now), null);
  assert.equal(calls.length, 1);
});

test('run supports skill actions and keeps errors', async () => {
  const { A, ctx } = load({ Skills: { promptFor: (id, inputs) => 'Run ' + id + ' with ' + inputs.text } });
  const rule = A.add({ name: 'Skill run', on: 'startup', action: 'skill', skillId: 'explain', skillInputs: { text: 'gravity' } });
  let seen = '';
  A.testRunner = async prompt => { seen = prompt; return { c: 'Explained.' }; };
  const ok = await A.run(rule);
  assert.equal(ok.ok, true);
  assert.equal(seen, 'Run explain with gravity');
  assert.equal(rule.lastResult, 'Explained.');
  A.testRunner = async () => { throw Error('model missing'); };
  const bad = await A.run(rule);
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'model missing');
  assert.match(rule.lastResult, /Error: model missing/);
  ctx.Skills = null;
  A.testRunner = async () => 'never';
  const none = await A.run(rule);
  assert.equal(none.ok, false);
  assert.match(none.error, /skill/i);
});

test('default runner uses Sagi send with a new chat, and tick uses startup session', async () => {
  const sent = [];
  const { A, ctx } = load({
    send: async (text, spoken, bg) => { sent.push({ text, spoken, aloud: bg.aloud, title: bg.chat.title }); return { c: 'Done well.' }; }
  });
  const s = A.begin();
  assert.ok(s.id);
  A.add({ name: 'Startup rule', on: 'startup', prompt: 'Say hello' });
  A.add({ name: 'Later rule', on: 'startup', prompt: 'Say bye' });
  // Added while Sagi is open: startup rules wait for the next launch.
  const r0 = A.rules()[0];
  assert.equal(r0.lastStart, s.id);
  ctx.set.automations[0].lastStart = '';
  const after = new Date(Date.now() + 16000);
  const ran = await A.tick(after);
  assert.equal(ran, r0.id);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].text, 'Say hello');
  assert.equal(sent[0].aloud, false);
  assert.equal(sent[0].title, 'Automation: Startup rule');
  A.stop();
});
