import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const code = readFileSync(new URL('../www/projects.js', import.meta.url), 'utf8');

function load(extra = {}) {
  const savedChats = [], toasts = [];
  const store = { set: { projects: [] }, saved: 0 };
  const ctx = {
    console, Date, Math, JSON, Object, Array, String, Number, Error,
    set: store.set,
    saveSet: () => { store.saved++; },
    saveChat: c => { savedChats.push(JSON.parse(JSON.stringify(c))); },
    toast: t => { toasts.push(t); },
    draw: () => { },
    chats: () => [],
    ...extra
  };
  ctx.globalThis = ctx;
  vm.runInNewContext(code + '\n;globalThis.Projects = Projects;', ctx);
  return { P: ctx.Projects, ctx, store, savedChats, toasts };
}

test('projects are checked, added, changed and removed', () => {
  const { P, store } = load();
  assert.throws(() => P.validate({ name: '  ' }), /name/i);
  const p = P.add({ name: '  Work   notes ', instructions: '  Use short answers.\r\nNo jokes.  ' });
  assert.match(p.id, /^pj_/);
  assert.equal(p.name, 'Work notes');
  assert.equal(p.instructions, 'Use short answers.\nNo jokes.');
  assert.ok(p.updatedAt > 0);
  assert.equal(store.saved, 1);
  assert.equal(P.all().length, 1);
  assert.equal(P.find(p.id).name, 'Work notes');

  const u = P.update(p.id, { name: 'Studies', instructions: 'Explain each step.' });
  assert.equal(u.id, p.id);
  assert.equal(u.name, 'Studies');
  assert.equal(u.instructions, 'Explain each step.');
  assert.equal(store.set.projects.length, 1);
  assert.throws(() => P.update('missing', { name: 'X' }), /not here/);
  assert.throws(() => P.update(p.id, { name: '' }), /name/i);

  assert.equal(P.remove(p.id), true);
  assert.equal(P.remove(p.id), false);
  assert.equal(P.all().length, 0);
  assert.equal(P.find(p.id), null);
});

test('project instructions go into the prompt only for chats in that project', () => {
  const { P } = load();
  const p = P.add({ name: 'Home', instructions: 'Use dollars.' });
  const prompt = P.promptFor({ project: p.id });
  assert.match(prompt, /Project: Home/);
  assert.match(prompt, /Use dollars/);
  assert.equal(P.promptFor({}), '');
  assert.equal(P.promptFor({ project: 'gone' }), '');
});

test('chat export includes the project, files and message text', () => {
  const { P } = load();
  const p = P.add({ name: 'Work', instructions: 'Be brief.' });
  const text = P.textOf({
    id: 'c1', title: 'Plan the week', t: new Date('2027-01-04T09:00:00Z').getTime(), project: p.id,
    m: [
      { r: 'user', c: 'Check the plan', f: [{ name: 'notes.txt' }] },
      { r: 'assistant', c: 'Here is the plan.' },
      { r: 'assistant', c: '', err: 'The model stopped.' }
    ]
  });
  assert.match(text, /^# Plan the week/);
  assert.match(text, /Project: Work/);
  assert.match(text, /Project instructions: Be brief\./);
  assert.match(text, /## You/);
  assert.match(text, /Files: notes\.txt/);
  assert.match(text, /## Sagi\n\nHere is the plan\./);
  assert.match(text, /Error: The model stopped\./);
  const plain = P.textOf({ title: 'Plain', m: [{ r: 'user', c: 'Hi' }] });
  assert.equal(/Project:/.test(plain), false);
  assert.equal(P.textOf(null), '');
});

test('leaving a project keeps the chat but removes its project link', () => {
  const { P, ctx, savedChats } = load();
  const p = P.add({ name: 'Home', instructions: 'Be short.' });
  ctx.cur = { id: 'c1', title: 'Chat', project: p.id, m: [{ r: 'user', c: 'Hi' }] };
  P.leave();
  assert.equal(ctx.cur.project, undefined);
  assert.equal(savedChats.length, 1);
  assert.equal(savedChats[0].project, undefined);
});

test('starting a missing project is refused in simple words', () => {
  const { P } = load();
  assert.throws(() => P.start('missing'), /not here/);
});
