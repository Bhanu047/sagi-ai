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

test('Even R1 ring days travel with the trackers', () => {
  const e = env();
  const base = { sagi: 'sagi-sync', v: 1, at: 1, device: 'dv_a', settings: { track: { ring: { '2027-01-01': { steps: 100 } } } }, chats: [], dropped: {} };
  const other = { sagi: 'sagi-sync', v: 1, at: 2, device: 'dv_b', settings: { track: { ring: { '2027-01-02': { steps: 200 } } } }, chats: [], dropped: {} };
  const m = e.Sync.merge(base, other);
  assert.deepEqual(Object.keys(m.settings.track.ring).sort(), ['2027-01-01', '2027-01-02']);
  assert.equal(m.settings.track.ring['2027-01-02'].steps, 200);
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
  assert.equal(envelope.iter, 600000);
  assert.ok(envelope.salt && envelope.iv && envelope.data);
  assert.equal(locked.includes('From A'), false);
  assert.equal(locked.includes('Task from A'), false);
  assert.equal(locked.includes('hello'), false);

  const oldLocked = await a.Sync.encrypt(a.Sync.collect(), 'correct horse battery', 150000);
  assert.equal(JSON.parse(oldLocked).iter, 150000);
  const oldDoc = await a.Sync.decrypt(oldLocked, 'correct horse battery');
  assert.equal(oldDoc.sagi, 'sagi-sync');
  const oldEnv = env({ set: { notes: ['Old local'] } });
  await oldEnv.Sync.importText('correct horse battery', oldLocked);
  assert.ok(oldEnv.set.notes.includes('Old local') && oldEnv.set.notes.includes('From A'));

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

test('projects are synced and newer instructions win', () => {
  const e = env({
    set: {
      projects: [
        { id: 'p1', name: 'Old', instructions: 'old', updatedAt: 1 },
        { id: 'p2', name: 'Home', instructions: 'home', updatedAt: 5 }
      ]
    }
  });
  const doc = e.Sync.collect();
  assert.deepEqual(doc.settings.projects.map(p => p.id), ['p1', 'p2']);
  assert.equal(e.Sync.WHITELIST.includes('projects'), true);
  const merged = e.Sync.merge(
    { sagi: 'sagi-sync', v: 1, settings: { projects: [{ id: 'p1', name: 'Old', instructions: 'old', updatedAt: 1 }] }, chats: [], dropped: {} },
    { sagi: 'sagi-sync', v: 1, settings: { projects: [{ id: 'p1', name: 'New', instructions: 'new', updatedAt: 9 }] }, chats: [], dropped: {} }
  );
  assert.equal(merged.settings.projects[0].name, 'New');
  assert.equal(merged.settings.projects[0].instructions, 'new');
});

test('custom instructions sync, and engine addresses and keys never sync', () => {
  const e = env({
    set: {
      custom: 'Always answer in simple English.', name: 'Bhanu', notes: ['Local note'],
      engine: { kind: 'openai', url: 'https://ai.example/v1', model: 'm', key: 'engine-secret', chain: [{ url: 'https://two.example/v1', model: 'm2', key: 'chain-secret' }] }
    }
  });
  const doc = e.Sync.collect();
  assert.equal(doc.settings.custom, 'Always answer in simple English.');
  const text = JSON.stringify(doc);
  assert.equal(text.includes('engine-secret'), false);
  assert.equal(text.includes('ai.example'), false);
  assert.equal(text.includes('chain-secret'), false);
  assert.equal(text.includes('two.example'), false);
  assert.equal(text.includes('"engine"'), false);
  const remote = { sagi: 'sagi-sync', v: 1, at: 200, device: 'dv_b', settings: { custom: 'Remote rules', notes: ['R'] }, chats: [], dropped: {} };
  const m = e.Sync.merge(doc, remote);
  assert.equal(m.settings.custom, 'Always answer in simple English.');
  assert.deepEqual(m.settings.notes, ['Local note', 'R']);
  const blank = e.Sync.merge({ sagi: 'sagi-sync', v: 1, at: 300, device: 'dv_b', settings: { custom: '', notes: [] }, chats: [], dropped: {} }, { sagi: 'sagi-sync', v: 1, at: 200, device: 'dv_c', settings: { custom: 'From phone', notes: [] }, chats: [], dropped: {} });
  assert.equal(blank.settings.custom, 'From phone');
});

test('a newer tracker or ring day replaces the older one; an older day does not', () => {
  const e = env();
  const doc = (device, track) => ({ sagi: 'sagi-sync', v: 1, at: 10, device, settings: { track }, chats: [], dropped: {} });
  const local = doc('dv_a', {
    sleep: { '2027-01-01': { bed: '22:00', wake: '06:00', hours: 8, updatedAt: 100 }, '2027-01-02': { bed: '23:00', wake: '07:00', hours: 8, updatedAt: 300 } },
    ring: { '2027-01-01': { steps: 1000, updatedAt: 100 }, '2027-01-02': { steps: 2000, updatedAt: 300 } },
    gym: { '2027-01-01': [{ id: 'g1', ex: 'Squat' }] }, meals: { '2027-01-01': [{ id: 'm1', kcal: 400 }] }, water: { '2027-01-01': 500 },
    reflect: { '2027-01-01': { mood: 2, note: 'tired', updatedAt: 100 } },
    updated: { gym: { '2027-01-01': 100 }, meals: { '2027-01-01': 100 }, water: { '2027-01-01': 100 } }
  });
  const remote = doc('dv_b', {
    sleep: { '2027-01-01': { bed: '23:30', wake: '06:30', hours: 7, updatedAt: 200 }, '2027-01-02': { bed: '21:00', wake: '05:00', hours: 8, updatedAt: 200 } },
    ring: { '2027-01-01': { steps: 1500, updatedAt: 200 }, '2027-01-02': { steps: 900, updatedAt: 200 } },
    gym: { '2027-01-01': [{ id: 'g1', ex: 'Squat' }, { id: 'g2', ex: 'Row' }] }, meals: { '2027-01-01': [{ id: 'm1', kcal: 450 }] }, water: { '2027-01-01': 900 },
    reflect: { '2027-01-01': { mood: 4, note: 'good', updatedAt: 200 } },
    updated: { gym: { '2027-01-01': 200 }, meals: { '2027-01-01': 200 }, water: { '2027-01-01': 200 } }
  });
  const before = JSON.stringify({ local, remote });
  const m = e.Sync.merge(local, remote);
  assert.equal(JSON.stringify({ local, remote }), before, 'merge must not change its inputs');
  assert.equal(m.settings.track.sleep['2027-01-01'].hours, 7, 'remote sleep day is newer');
  assert.equal(m.settings.track.sleep['2027-01-02'].hours, 8, 'local sleep day is newer');
  assert.equal(m.settings.track.sleep['2027-01-02'].bed, '23:00');
  assert.equal(m.settings.track.ring['2027-01-01'].steps, 1500, 'remote ring day is newer');
  assert.equal(m.settings.track.ring['2027-01-02'].steps, 2000, 'local ring day is newer');
  assert.equal(m.settings.track.gym['2027-01-01'].length, 2);
  assert.equal(m.settings.track.meals['2027-01-01'][0].kcal, 450);
  assert.equal(m.settings.track.water['2027-01-01'], 900);
  assert.equal(m.settings.track.reflect['2027-01-01'].mood, 4);
  assert.equal(m.settings.track.reflect['2027-01-01'].note, 'good');
  assert.equal(m.settings.track.reflect['2027-01-01'].updatedAt, 200);
  assert.equal(m.settings.track.water['2027-01-01'], 900);

  const older = doc('dv_b', {
    sleep: { '2027-01-01': { bed: '20:00', wake: '04:00', hours: 3, updatedAt: 50 } },
    ring: { '2027-01-01': { steps: 1, updatedAt: 50 } },
    water: { '2027-01-01': 100 },
    updated: { water: { '2027-01-01': 50 } }
  });
  const m2 = e.Sync.merge(local, older);
  assert.equal(m2.settings.track.sleep['2027-01-01'].hours, 8);
  assert.equal(m2.settings.track.ring['2027-01-01'].steps, 1000);
  assert.equal(m2.settings.track.water['2027-01-01'], 500);

  // Days without timestamps keep the old behaviour: an existing local day is kept.
  const plain = e.Sync.merge(
    doc('dv_a', { sleep: { '2027-01-01': 8 } }),
    doc('dv_b', { sleep: { '2027-01-01': 5 } })
  );
  assert.equal(plain.settings.track.sleep['2027-01-01'], 8);
});

test('name, town and custom instructions follow the side that changed from the last sync', () => {
  const e = env();
  const base = { name: 'Bhanu', town: 'Dallas', custom: 'Base rules' };
  const doc = settings => ({ sagi: 'sagi-sync', v: 1, at: 1, device: 'dv_a', settings, chats: [], dropped: {} });
  let m = e.Sync.merge(doc({ name: 'Bhanu', town: 'Dallas', custom: 'Base rules' }), doc({ name: 'Bhanu', town: 'Austin', custom: 'Base rules' }), base);
  assert.equal(m.settings.town, 'Austin', 'only the remote side changed');
  m = e.Sync.merge(doc({ name: 'Bhanu', town: 'Dallas', custom: 'Local rules' }), doc({ name: 'Bhanu', town: 'Dallas', custom: 'Base rules' }), base);
  assert.equal(m.settings.custom, 'Local rules', 'only the local side changed');
  m = e.Sync.merge(doc({ name: '', town: 'Dallas', custom: 'Base rules' }), doc({ name: 'Bhanu', town: 'Dallas', custom: 'Base rules' }), base);
  assert.equal(m.settings.name, '', 'a local clear is a change and is kept');
  m = e.Sync.merge(doc({ name: 'Bhanu', town: 'Austin', custom: 'Base rules' }), doc({ name: 'Bhanu', town: 'Paris', custom: 'Base rules' }), base);
  assert.equal(m.settings.town, 'Austin', 'both changed: the edit on this computer stays');
  m = e.Sync.merge(doc({ custom: 'Local' }), doc({ custom: 'Remote' }));
  assert.equal(m.settings.custom, 'Local', 'without a base, a non-empty local value stays');
  m = e.Sync.merge(doc({ custom: '' }), doc({ custom: 'Remote' }));
  assert.equal(m.settings.custom, 'Remote', 'without a base, an empty local value takes the remote one');
});

test('apply remembers the last synced values, so one-sided edits sync on the next import', async () => {
  const a = env({ set: { name: 'Bhanu', town: 'Dallas', custom: 'Base rules', notes: [], sync: {} } });
  const doc = town => ({ sagi: 'sagi-sync', v: 1, at: 2, device: 'dv_b', settings: { name: 'Bhanu', town, custom: 'Base rules' }, chats: [], dropped: {} });
  await a.Sync.importText('passphrase one', await a.Sync.encrypt(doc('Dallas'), 'passphrase one'));
  assert.deepEqual(a.set.sync.scalars, { name: 'Bhanu', town: 'Dallas', custom: 'Base rules' });
  await a.Sync.importText('passphrase one', await a.Sync.encrypt(doc('Austin'), 'passphrase one'));
  assert.equal(a.set.town, 'Austin');
  assert.equal(a.set.sync.scalars.town, 'Austin');
  await a.Sync.importText('passphrase one', await a.Sync.encrypt(doc('Paris'), 'passphrase one'));
  assert.equal(a.set.town, 'Paris', 'remote edit applies after the base is recorded');
  a.set.custom = 'My new rules';
  await a.Sync.importText('passphrase one', await a.Sync.encrypt(doc('Paris'), 'passphrase one'));
  assert.equal(a.set.custom, 'My new rules', 'a local edit is not overwritten by the unchanged remote value');
});

test('syncNow sends the file revision and retries once when another computer wrote first', async () => {
  const pass = 'passphrase one';
  const lockDoc = async notes => {
    const x = env({ set: { notes } });
    return x.Sync.encrypt(x.Sync.collect(), pass);
  };
  const other = await lockDoc(['Other computer']);
  const shared = { remote: '', rev: '', conflict: true, calls: [] };
  const act = { kit: { call: async (op, body) => {
    if (op === 'sync_read') { shared.calls.push(['read', body.folder]); return { text: async () => JSON.stringify({ data: shared.remote, rev: shared.rev }) }; }
    if (op === 'sync_write') {
      shared.calls.push(['write', body.ifRev]);
      if (shared.conflict) { shared.conflict = false; shared.remote = other; shared.rev = 'rev-2'; throw Error('sync changed on another computer. Sync again.'); }
      if (body.ifRev !== shared.rev) throw Error('sync changed on another computer. Sync again.');
      shared.remote = body.data; shared.rev = 'rev-3';
      return { text: async () => 'ok' };
    }
    throw Error('unexpected helper op: ' + op);
  } } };
  const a = env({ set: { notes: ['Local note'], sync: { folder: 'MySync' } } });
  a.Act = act;
  const r = await a.Sync.syncNow(pass);
  assert.equal(r.ok, true);
  assert.equal(r.pulled, true);
  assert.ok(a.set.notes.includes('Local note') && a.set.notes.includes('Other computer'));
  assert.deepEqual(shared.calls, [['read', 'MySync'], ['write', ''], ['read', 'MySync'], ['write', 'rev-2']]);
  const saved = await env().Sync.decrypt(shared.remote, pass);
  assert.ok(saved.settings.notes.includes('Local note') && saved.settings.notes.includes('Other computer'));

  const shared2 = { remote: await lockDoc(['From remote']), rev: 'rev-1', calls: [] };
  const b = env({ set: { notes: ['B note'], sync: { folder: 'MySync' } } });
  b.Act = { kit: { call: async (op, body) => {
    if (op === 'sync_read') return { text: async () => JSON.stringify({ data: shared2.remote, rev: shared2.rev }) };
    if (op === 'sync_write') {
      shared2.calls.push(body.ifRev);
      assert.equal(body.ifRev, shared2.rev);
      shared2.remote = body.data; shared2.rev = 'rev-2';
      return { text: async () => 'ok' };
    }
    throw Error('unexpected helper op: ' + op);
  } } };
  const r2 = await b.Sync.syncNow(pass);
  assert.equal(r2.pulled, true);
  assert.deepEqual(shared2.calls, ['rev-1']);
  const doc = await b.Sync.decrypt(shared2.remote, pass);
  assert.ok(doc.settings.notes.includes('B note') && doc.settings.notes.includes('From remote'));

  const c = env({ set: { notes: ['C'], sync: { folder: 'MySync' } } });
  let writes = 0;
  c.Act = { kit: { call: async op => {
    if (op === 'sync_read') return { text: async () => JSON.stringify({ data: '', rev: '' }) };
    writes++; throw Error('sync changed on another computer.');
  } } };
  await assert.rejects(() => c.Sync.syncNow(pass), /sync changed/);
  assert.equal(writes, 2, 'syncNow retries only once');
});

test('a newer tracker delete stamp removes the day on the other computer', () => {
  const a = env(), b = env();
  const local = { sagi: 'sagi-sync', v: 1, at: 1, device: 'dv_a', settings: { track: { sleep: { '2027-01-01': { hours: 8, updatedAt: 100 } }, updated: { sleep: { '2027-01-01': 100 } } } }, chats: [], dropped: {} };
  const remote = { sagi: 'sagi-sync', v: 1, at: 2, device: 'dv_b', settings: { track: { updated: { sleep: { '2027-01-01': 200 } } } }, chats: [], dropped: {} };
  const m = a.Sync.merge(local, remote);
  assert.equal('2027-01-01' in m.settings.track.sleep, false);
  // A newer local delete is not undone by an older remote day.
  const m2 = b.Sync.merge(remote, local);
  assert.equal('2027-01-01' in m2.settings.track.sleep, false);
});
