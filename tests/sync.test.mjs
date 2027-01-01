import test from 'node:test';
import assert from 'node:assert';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const code = readFileSync(new URL('../www/sync.js', import.meta.url), 'utf8');

function env(extra = {}) {
  const store = new Map(), base = {
    notes: ['Local note'], tasks: [], skills: [], automations: [], connectors: [], track: {}, sync: {}
  };
  const ctx = {
    console, crypto: globalThis.crypto, TextEncoder, TextDecoder, btoa, atob,
    localStorage: {
      getItem: k => store.has(k) ? store.get(k) : null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k),
      key: i => [...store.keys()][i] ?? null,
      get length() { return store.size; }
    },
    set: { ...base, ...(extra.set || {}) },
    saveSet() { store.set('sagi.settings', JSON.stringify(ctx.set)); },
    get(k, d) { try { const v = store.get('sagi.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    put(k, v) { store.set('sagi.' + k, JSON.stringify(v)); return true; },
    saveChat(c) { store.set('sagi.chat.' + c.id, JSON.stringify(c)); },
    chats() {
      return [...store.keys()].filter(k => k.startsWith('sagi.chat.')).map(k => JSON.parse(store.get(k)))
        .filter(c => c && Array.isArray(c.m)).sort((a, b) => b.t - a.t);
    },
    draw() {}, list() {}, toast() {},
    ...extra
  };
  vm.createContext(ctx);
  vm.runInContext(code + '\nthis.Sync = Sync;', ctx);
  ctx.store = store;
  return ctx;
}

test('collect keeps only syncable settings and strips connector secrets', () => {
  const e = env({
    set: {
      name: '', notes: ['Remember the milk', 'Call Asha'], tasks: [{ id: 't1', text: 'Buy milk' }], skills: [{ id: 's1', name: 'Skill' }],
      automations: [{ id: 'a1', name: 'Brief', prompt: 'Morning brief' }], daily: [{ id: 'd1', text: 'News' }],
      connectors: [{ id: 'c1', name: 'Demo', url: 'https://demo.example/mcp', headers: { Authorization: 'Bearer SECRET' }, env: { TOKEN: 'ENV-SECRET' }, tools: [{ name: 't' }] }],
      track: { routines: [{ id: 'r1', name: 'Walk' }], sleep: { '2027-01-01': 8 } },
      mail: { password: 'mail-secret' }, lock: { code: '4321' }, phone: { key: 'phone-secret' }, model: 'sagi', apiKey: 'sk-secret',
      sync: { folder: 'MySync' }
    }
  });
  e.saveChat({ id: 'chat1', title: 'Hello', t: 5, m: [{ r: 'user', c: 'hi' }] });
  e.set.dropped = { old: 123 };
  const doc = e.Sync.collect();
  assert.equal(doc.sagi, 'sagi-sync');
  assert.equal(doc.v, 1);
  assert.match(doc.device, /^dv_/);
  assert.equal(doc.settings.name, '');
  assert.deepEqual(doc.settings.notes, ['Remember the milk', 'Call Asha']);
  assert.deepEqual(doc.settings.tasks.map(t => t.id), ['t1']);
  assert.equal(doc.settings.connectors[0].headers, undefined);
  assert.equal(doc.settings.connectors[0].env, undefined);
  assert.deepEqual(doc.settings.connectors[0].tools, [{ name: 't' }]);
  assert.deepEqual(doc.settings.track, { routines: [{ id: 'r1', name: 'Walk' }], sleep: { '2027-01-01': 8 } });
  const text = JSON.stringify(doc);
  for (const secret of ['SECRET', 'ENV-SECRET', 'mail-secret', '4321', 'phone-secret', 'sk-secret', '"model"', '"lock"', '"phone"', '"mail"']) {
    assert.equal(text.includes(secret), false, secret + ' must not be in sync data');
  }
  assert.equal(doc.chats.length, 1);
  assert.equal(doc.chats[0].id, 'chat1');
  assert.deepEqual(doc.dropped, { old: 123 });
  assert.equal(doc.settings.sync, undefined, 'local folder and device settings are not part of settings');
  assert.equal(JSON.parse(e.store.get('sagi.settings')).sync.device, doc.device);
});

test('merge joins notes, lists, trackers, chats and tombstones without changing inputs', () => {
  const e = env();
  const local = {
    sagi: 'sagi-sync', v: 1, at: 100, device: 'dv_a',
    settings: {
      name: '', town: 'Hyderabad', notes: ['A'],
      tasks: [{ id: 't1', text: 'old', updatedAt: 1 }, { id: 't2', text: 'only local', updatedAt: 5 }],
      skills: [{ id: 's1', name: 'local newer', updatedAt: 3 }],
      connectors: [{ id: 'c1', name: 'local', updatedAt: 1, url: 'https://a', headers: { Authorization: 'local-secret' } }],
      track: { routines: [{ id: 'r1', name: 'Walk', updatedAt: 1, log: { '2027-01-01': true } }], sleep: { '2027-01-01': 8 }, goals: { kcal: 2000 } }
    },
    chats: [{ id: 'c1', m: [], t: 10 }, { id: 'c3', m: [], t: 50 }],
    dropped: { c3: 60 }
  };
  const remote = {
    sagi: 'sagi-sync', v: 1, at: 200, device: 'dv_b',
    settings: {
      name: 'Bhanu', town: '', notes: ['a', 'B'],
      tasks: [{ id: 't1', text: 'new', updatedAt: 2 }, { id: 't3', text: 'remote only', updatedAt: 1 }],
      skills: [{ id: 's1', name: 'old', updatedAt: 2 }],
      connectors: [{ id: 'c2', url: 'https://b', headers: { X: 'remote-secret' }, env: { K: 'v' } }],
      track: {
        routines: [{ id: 'r1', name: 'Run', updatedAt: 2, log: { '2027-01-02': true } }, { id: 'r2', name: 'Gym' }],
        sleep: { '2027-01-01': 5, '2027-01-02': 7 }, goals: { water: 3000, kcal: 1500 }
      }
    },
    chats: [{ id: 'c1', m: [], t: 20 }, { id: 'c2', m: [], t: 5 }, { id: 'c4', m: [], t: 5 }],
    dropped: { c4: 10 }
  };
  const before = JSON.stringify({ local, remote });
  const m = e.Sync.merge(local, remote);
  assert.equal(JSON.stringify({ local, remote }), before, 'merge must not change its inputs');
  assert.equal(m.at, 200);
  assert.equal(m.device, 'dv_a');
  assert.equal(m.settings.name, 'Bhanu');
  assert.equal(m.settings.town, 'Hyderabad');
  assert.deepEqual(m.settings.notes, ['A', 'B']);
  assert.deepEqual(m.settings.tasks, [
    { id: 't1', text: 'new', updatedAt: 2 },
    { id: 't2', text: 'only local', updatedAt: 5 },
    { id: 't3', text: 'remote only', updatedAt: 1 }
  ]);
  assert.equal(m.settings.skills[0].name, 'local newer');
  const conns = Object.fromEntries(m.settings.connectors.map(c => [c.id, c]));
  assert.equal(conns.c1.headers, undefined);
  assert.equal(conns.c2.headers, undefined);
  assert.equal(conns.c2.env, undefined);
  assert.equal(conns.c2.url, 'https://b');
  const r1 = m.settings.track.routines.find(r => r.id === 'r1');
  assert.equal(r1.name, 'Run');
  assert.equal(r1.log['2027-01-01'], true);
  assert.equal(r1.log['2027-01-02'], true);
  assert.ok(m.settings.track.routines.some(r => r.id === 'r2'));
  assert.deepEqual(m.settings.track.sleep, { '2027-01-01': 8, '2027-01-02': 7 });
  assert.deepEqual(m.settings.track.goals, { kcal: 2000, water: 3000 });
  assert.deepEqual(m.chats.map(c => c.id), ['c1', 'c2']);
  assert.equal(m.chats.find(c => c.id === 'c1').t, 20);
  assert.deepEqual(m.dropped, { c3: 60, c4: 10 });
  assert.throws(() => e.Sync.merge(local, { sagi: 'other' }), /not a Sagi sync file/);
  assert.throws(() => e.Sync.apply({ sagi: 'other' }), /not a Sagi sync file/);
  const again = e.Sync.merge(m, remote);
  assert.deepEqual(again.chats.map(c => c.id), ['c1', 'c2'], 'merge is stable');
  assert.deepEqual(again.settings.notes, ['A', 'B']);
});

test('a sync file is locked, unlocked, merged and hooked into Sagi', async () => {
  const a = env({ set: { notes: ['From A'], tasks: [{ id: 't1', text: 'Task from A', updatedAt: 2 }] } });
  a.saveChat({ id: 'chatA', title: 'A chat', t: 12, m: [{ r: 'user', c: 'hello' }] });
  await assert.rejects(() => a.Sync.exportText('short'), /at least 8 letters or digits/);
  const locked = await a.Sync.exportText('correct horse battery');
  const envelope = JSON.parse(locked);
  assert.equal(envelope.sagi, 'sync');
  assert.equal(envelope.v, 1);
  assert.equal(envelope.kdf, 'PBKDF2-SHA256');
  assert.equal(envelope.iter, 150000);
  assert.ok(envelope.salt && envelope.iv && envelope.data);
  assert.equal(locked.includes('From A'), false);
  assert.equal(locked.includes('Task from A'), false);
  assert.equal(locked.includes('hello'), false);

  await assert.rejects(() => a.Sync.importText('wrong passphrase', locked), /wrong, or the file is damaged/);
  await assert.rejects(() => a.Sync.importText('correct horse battery', 'not json'), /not a Sagi sync file/);
  await assert.rejects(() => a.Sync.importText('correct horse battery', '{"sagi":"other","v":1}'), /not a Sagi sync file/);
  const bad = JSON.parse(locked);
  bad.data = (bad.data[0] === 'A' ? 'B' : 'A') + bad.data.slice(1);
  await assert.rejects(() => a.Sync.importText('correct horse battery', JSON.stringify(bad)), /wrong, or the file is damaged/);

  const b = env({ set: { notes: ['Local B'], tasks: [{ id: 't2', text: 'Task B', updatedAt: 1 }] } });
  b.saveChat({ id: 'chatB', title: 'B chat', t: 5, m: [{ r: 'user', c: 'hi' }] });
  let hooks = 0;
  b.Sync.after = () => { hooks += 10; };
  b.draw = () => { hooks += 1; };
  b.Skills = { registerAll: () => { hooks += 100; } };
  const res = await b.Sync.importText('correct horse battery', locked);
  assert.deepEqual(res, { ok: true, merged: true });
  assert.ok(b.set.notes.includes('Local B') && b.set.notes.includes('From A'));
  assert.deepEqual(b.set.tasks.map(t => t.id).sort(), ['t1', 't2']);
  assert.deepEqual(b.chats().map(c => c.id).sort(), ['chatA', 'chatB']);
  assert.equal(hooks, 111);
  assert.ok(b.store.has('sagi.chat.chatA'));
  assert.equal(JSON.parse(b.store.get('sagi.settings')).notes.includes('From A'), true);
});

test('syncNow moves a locked file through the desktop helper and merges both ways', async () => {
  const shared = { remote: '', calls: [] };
  const act = { kit: { call: async (op, body) => {
    shared.calls.push([op, body]);
    if (op === 'sync_read') return { text: async () => shared.remote };
    if (op === 'sync_write') { shared.remote = body.data; return { text: async () => 'ok' }; }
    throw Error('Unexpected helper op: ' + op);
  } } };
  const a = env({ wait: true, set: { notes: ['A note'], sync: { folder: 'MySync' } } });
  a.Act = act;
  a.saveChat({ id: 'a1', title: 'A', t: 10, m: [{ r: 'user', c: 'hi' }] });
  const r1 = await a.Sync.syncNow('passphrase one');
  assert.equal(r1.ok, true);
  assert.equal(r1.pushed, true);
  assert.equal(r1.pulled, false);
  assert.equal(r1.merged, false);
  assert.equal(r1.folder, 'MySync');
  assert.deepEqual(shared.calls.map(c => c[0]), ['sync_read', 'sync_write']);
  assert.deepEqual(shared.calls[0][1], { folder: 'MySync' });
  assert.equal(shared.calls[1][1].folder, 'MySync');
  assert.equal(shared.calls[1][1].data, shared.remote);
  assert.equal(shared.remote.includes('A note'), false, 'remote never holds plain words');
  assert.equal(JSON.parse(shared.remote).sagi, 'sync');

  const b = env({ set: { notes: ['B note'], sync: { folder: 'MySync' } } });
  b.Act = act;
  b.saveChat({ id: 'b1', title: 'B', t: 20, m: [{ r: 'user', c: 'yo' }] });
  const beforeBad = shared.remote;
  await assert.rejects(() => b.Sync.syncNow('wrong passphrase'), /wrong, or the file is damaged/);
  assert.equal(shared.remote, beforeBad, 'a wrong passphrase does not change the remote file');
  const r2 = await b.Sync.syncNow('passphrase one');
  assert.equal(r2.pulled, true);
  assert.equal(r2.merged, true);
  assert.ok(b.set.notes.includes('B note') && b.set.notes.includes('A note'));
  assert.deepEqual(b.chats().map(c => c.id).sort(), ['a1', 'b1']);
  const r3 = await a.Sync.syncNow('passphrase one');
  assert.equal(r3.pulled, true);
  assert.ok(a.set.notes.includes('A note') && a.set.notes.includes('B note'));
  assert.deepEqual(a.chats().map(c => c.id).sort(), ['a1', 'b1']);
  assert.equal(a.set.sync.folder, 'MySync');

  const missing = env();
  missing.Act = { kit: { call: async () => { throw Error('Sagi\'s helper is not running. Close Sagi and open it again.'); } } };
  await assert.rejects(() => missing.Sync.syncNow('passphrase one'), /desktop helper on Mac or Linux/);
  const noKit = env();
  await assert.rejects(() => noKit.Sync.syncNow('passphrase one'), /desktop helper on Mac or Linux/);

  const calls = [];
  const badFolder = env({ set: { sync: { folder: '../evil' } } });
  badFolder.Act = { kit: { call: async (...x) => { calls.push(x); return { text: async () => '' }; } } };
  await assert.rejects(() => badFolder.Sync.syncNow('passphrase one'), /folder inside your home folder/);
  assert.equal(calls.length, 0);
  badFolder.set.sync.folder = '/etc';
  await assert.rejects(() => badFolder.Sync.syncNow('passphrase one'), /folder inside your home folder/);
  const badFile = env({ set: { sync: { folder: 'SagiSync' } } });
  const r = { remote: 'this is not encrypted' };
  badFile.Act = { kit: { call: async () => ({ text: async () => r.remote }) } };
  await assert.rejects(() => badFile.Sync.syncNow('passphrase one'), /not a Sagi sync file/);
  assert.equal(r.remote, 'this is not encrypted');
});

test('apply keeps local connector secrets and another computer can turn a task done', () => {
  const a = env({
    set: {
      connectors: [
        { id: 'c1', name: 'Docs', url: 'https://docs.example/mcp', updatedAt: 1, headers: { Authorization: 'Bearer LOCAL' }, env: { TOKEN: 'ENV' }, tools: [{ name: 't' }] },
        { id: 'c3', name: 'Local', kind: 'stdio', command: 'npx', args: ['old'], updatedAt: 1, env: { LOCAL_KEY: 'STDIO-LOCAL' } }
      ],
      tasks: [{ id: 't1', text: 'Task', done: false, updatedAt: 1 }]
    }
  });
  const collected = a.Sync.collect();
  assert.equal(collected.settings.connectors[0].headers, undefined);
  const remote = {
    sagi: 'sagi-sync', v: 1, at: 5, device: 'dv_b',
    settings: {
      connectors: [
        { id: 'c1', name: 'Docs renamed', url: 'https://docs.example/mcp', updatedAt: 2, headers: { Authorization: 'Bearer REMOTE' }, env: { TOKEN: 'REMOTE' }, tools: [] },
        { id: 'c2', name: 'New', url: 'https://new.example/mcp', updatedAt: 1, headers: { Authorization: 'Bearer NEW' } },
        { id: 'c3', name: 'Local', kind: 'stdio', command: 'other', args: ['new'], updatedAt: 2, env: { LOCAL_KEY: 'STDIO-REMOTE' } }
      ],
      tasks: [{ id: 't1', text: 'Task', done: true, updatedAt: 2 }]
    },
    chats: [], dropped: {}
  };
  const merged = a.Sync.merge(collected, remote);
  assert.equal(JSON.stringify(merged).includes('LOCAL'), false);
  assert.equal(JSON.stringify(merged).includes('REMOTE'), false);
  assert.equal(JSON.stringify(merged).includes('NEW'), false);
  a.Sync.apply(merged);
  const c1 = a.set.connectors.find(c => c.id === 'c1'), c2 = a.set.connectors.find(c => c.id === 'c2');
  assert.equal(c1.name, 'Docs renamed');
  assert.deepEqual(c1.headers, { Authorization: 'Bearer LOCAL' });
  assert.deepEqual(c1.env, { TOKEN: 'ENV' });
  assert.equal(c2.headers, undefined);
  assert.equal(c2.env, undefined);
  const c3 = a.set.connectors.find(c => c.id === 'c3');
  assert.equal(c3.command, 'other');
  assert.equal(c3.env, undefined, 'a changed local command must not keep local env values');
  assert.equal(a.set.tasks.find(t => t.id === 't1').done, true);
});

test('begin prepares a stable device id and a default folder', () => {
  const e = env({ set: { notes: [], sync: undefined } });
  e.Sync.begin();
  assert.equal(e.set.sync.folder, 'SagiSync');
  const id = e.set.sync.device;
  assert.match(id, /^dv_[a-z0-9]+$/);
  e.Sync.begin();
  assert.equal(e.set.sync.device, id);
  assert.equal(JSON.parse(e.store.get('sagi.settings')).sync.device, id);
  assert.equal(e.Sync.deviceId(), id);
});
