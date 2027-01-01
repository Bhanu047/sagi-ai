// Backup, restore, app lock and privacy tests. No browser or packages needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = f => fs.readFileSync(new URL('../www/' + f, import.meta.url), 'utf8');

function loadBackup() {
  const box = { console, $: () => ({ textContent: '' }) };
  vm.createContext(box);
  vm.runInContext(read('backup.js') + '\nglobalThis.Backup = Backup;', box);
  return box.Backup;
}

const sampleChat = { id: 'c1', title: 'Bluewave update', t: 10, m: [{ r: 'user', c: 'Hello' }, { r: 'assistant', c: 'Hi Bhanu' }] };

function sourceSettings() {
  return {
    name: 'Bhanu', town: 'Dallas, Texas', custom: 'Use simple English.', notes: ['Likes tea'],
    projects: [{ id: 'pj_work', name: 'Work', instructions: 'Be brief.', updatedAt: 10 }],
    skills: [{ id: 'weekly-review', name: 'Weekly review', description: 'Sum up the week', prompt: 'Review {{week}}', permissions: { hosts: [] }, inputs: [{ name: 'week', label: 'Week' }], updatedAt: 10 }],
    automations: [{ id: 'au_1', name: 'Morning plan', on: 'schedule', time: '08:00', days: 'work', action: 'ask', prompt: 'Plan my day', enabled: true, updatedAt: 10 }],
    connectors: [{ id: 'conn-1', name: 'Notes', kind: 'stdio', command: 'npx', args: ['notes'], headers: { Authorization: 'Bearer SECRET-HEADER' }, env: { API_KEY: 'SECRET-ENV' }, updatedAt: 10 }],
    routines: [{ id: 'rt1', name: 'Evening stretch', days: 'daily', updatedAt: 5 }],
    track: {
      routines: [{ id: 'r1', name: 'Morning walk', days: 'daily', log: { '2027-01-01': 1 }, updatedAt: 10 }],
      sleep: { '2027-01-01': { bed: '23:10', wake: '06:45', hours: 7.58, src: 'ring', updatedAt: 10 }, '2026-12-31': { bed: '23:40', wake: '06:35', hours: 6.92, src: 'ring', updatedAt: 10 } },
      ring: { '2027-01-01': { sleep: { bed: '23:10', wake: '06:45', hours: 7.58 }, steps: 6820, hr: { avg: 62, min: 51, max: 132 }, hrv: { avg: 47 }, spo2: { avg: 97.4 }, temp: 35.2, kcal: 2140, updatedAt: 10 } },
      reflect: { '2027-01-01': { mood: 4, energy: 4, note: 'Good day', t: 100 } },
      gym: { '2027-01-01': [{ id: 'g1', ex: 'Bench press', sets: 3, reps: 8, kg: 60 }] },
      meals: { '2027-01-01': [{ id: 'm1', name: 'Salad', kcal: 520, type: 'Lunch' }] },
      water: { '2027-01-01': 1250 },
      goals: { kcal: 2200, water: 2200 },
    },
    call: { h: 7, mi: 30, days: [1, 2, 3, 4, 5], off: false, last: '' },
    daily: [{ id: 'd1', text: 'Read the news', at: '08:00', days: 'all', aloud: false, off: false }],
    apps: [{ id: 'a1', company: 'Bluewave', role: 'Data Engineer', date: '2026-12-20', status: 'Applied', next: '', link: '' }],
    tasks: [{ id: 't1', text: 'Call Priya', due: 123456, done: false, fired: false, updatedAt: 5 }],
    // Things a backup must never include.
    phone: { key: 'SECRET-PHONE' }, lock: { hash: 'SECRET-LOCK' }, home: { key: 'SECRET-HOME' }, me: { voice: 'secret' },
    engine: { kind: 'openai', url: 'http://127.0.0.1:1234/v1', model: 'm', key: 'SECRET-ENGINE', chain: [{ url: 'http://127.0.0.1:20128/v1', model: 'auto', key: 'SECRET-CHAIN' }] },
  };
}

test('a backup leaves out connector secrets and engine keys', () => {
  const Backup = loadBackup();
  const data = Backup.exportData(sourceSettings(), [sampleChat]);
  assert.equal(data.sagi, 1);
  const c = data.settings.connectors[0];
  assert.ok(!('headers' in c) && !('env' in c));
  assert.ok(!('key' in data.settings.engine) && !('key' in data.settings.engine.chain[0]));
  assert.equal(data.settings.phone, undefined); assert.equal(data.settings.lock, undefined);
  assert.equal(data.settings.me, undefined); assert.equal(data.settings.home, undefined);
  const text = JSON.stringify(data);
  for (const secret of ['SECRET-HEADER', 'SECRET-ENV', 'SECRET-ENGINE', 'SECRET-CHAIN', 'SECRET-PHONE', 'SECRET-LOCK']) assert.ok(!text.includes(secret), secret);
  // The automatic back up uses the same safe export.
  assert.match(read('app.js'), /function backupText\(\)\{return Backup\.exportText\(\)\}/);
});

test('a restore brings back chats, trackers, ring days, projects, routines, skills, automations and settings, without secrets', async () => {
  const Backup = loadBackup();
  const raw = JSON.parse(JSON.stringify(Backup.exportData(sourceSettings(), [sampleChat])));
  // Even a tampered file that carries secrets must not import them.
  const tampered = JSON.parse(JSON.stringify(raw));
  tampered.settings.connectors[0].headers = { Authorization: 'Bearer BAD' };
  tampered.settings.connectors[0].env = { API_KEY: 'BAD' };
  tampered.settings.lock = { hash: 'BAD' };
  // Local data that must stay: this computer is newer for one sleep day and has its own note.
  const target = { name: '', town: '', notes: ['Local note'], track: { sleep: { '2027-01-01': { bed: '23:00', wake: '05:00', hours: 6, updatedAt: 20 } } }, tasks: [], connectors: [] };
  const saved = [], sets = [];
  const io = {
    set: target,
    saveChat(c) { saved.push(c); return true; },
    saveSet() { sets.push(JSON.parse(JSON.stringify(target))); return true; },
  };
  const r = await Backup.restore(tampered, io);
  assert.equal(r.ok, true, r.error); assert.equal(saved.length, 1); assert.equal(saved[0].title, 'Bluewave update');
  assert.equal(target.name, 'Bhanu'); assert.equal(target.town, 'Dallas, Texas'); assert.equal(target.custom, 'Use simple English.');
  assert.deepEqual([...target.notes], ['Local note', 'Likes tea']);
  assert.equal(target.projects[0].name, 'Work'); assert.equal(target.projects[0].instructions, 'Be brief.');
  assert.equal(target.skills[0].id, 'weekly-review'); assert.equal(target.automations[0].name, 'Morning plan');
  assert.equal(target.track.routines[0].name, 'Morning walk'); assert.deepEqual(Object.keys(target.track.routines[0].log), ['2027-01-01']);
  assert.equal(target.routines[0].name, 'Evening stretch');
  // A newer local day stays; a new remote day comes in; the untouched local day is kept.
  assert.equal(target.track.sleep['2027-01-01'].hours, 6);
  assert.equal(target.track.sleep['2026-12-31'].hours, 6.92);
  assert.equal(target.track.ring['2027-01-01'].steps, 6820); assert.equal(target.track.ring['2027-01-01'].hr.hrv, undefined); assert.equal(target.track.ring['2027-01-01'].hrv.avg, 47);
  assert.equal(target.track.reflect['2027-01-01'].note, 'Good day');
  assert.equal(target.track.meals['2027-01-01'][0].kcal, 520); assert.equal(target.track.water['2027-01-01'], 1250);
  assert.equal(target.track.goals.kcal, 2200);
  assert.equal(target.call.h, 7); assert.equal(target.call.mi, 30); assert.deepEqual([...target.call.days], [1, 2, 3, 4, 5]);
  assert.equal(target.daily[0].text, 'Read the news'); assert.equal(target.apps[0].company, 'Bluewave'); assert.equal(target.tasks[0].text, 'Call Priya');
  // Connectors come back for use, but the secrets never do.
  assert.equal(target.connectors.length, 1);
  assert.ok(!('headers' in target.connectors[0]) && !('env' in target.connectors[0]));
  assert.equal(target.lock, undefined);
  const all = JSON.stringify(sets[0]);
  for (const bad of ['BAD', 'SECRET']) assert.ok(!all.includes(bad), bad);
  assert.ok(sets.length === 1);
  // Second restore does not duplicate things.
  const r2 = await Backup.restore(raw, io);
  assert.equal(r2.ok, true);
  assert.equal(target.projects.length, 1); assert.equal(target.skills.length, 1); assert.equal(target.track.ring['2027-01-01'].steps, 6820);
  assert.equal(target.notes.filter(n => n === 'Likes tea').length, 1);
});

test('a failed save never says the backup was restored, and settings roll back', async () => {
  const Backup = loadBackup();
  const raw = JSON.parse(JSON.stringify(Backup.exportData(sourceSettings(), [sampleChat])));
  const a = { name: 'Keep me', notes: [], tasks: [] };
  let sets = 0;
  const badChat = await Backup.restore(raw, { set: a, saveChat: () => false, saveSet: () => { sets++; return true; } });
  assert.equal(badChat.ok, false); assert.match(badChat.error, /could not save the chats/i);
  assert.equal(a.name, 'Keep me'); assert.equal(sets, 0);

  const b = { name: '', notes: ['Mine'], tasks: [] };
  const before = JSON.parse(JSON.stringify(b));
  const badSet = await Backup.restore(raw, { set: b, saveChat: () => true, saveSet: () => false });
  assert.equal(badSet.ok, false); assert.match(badSet.error, /could not save the settings/i);
  assert.equal(JSON.stringify(b), JSON.stringify(before));
  assert.equal(await Backup.restore({ sagi: 2, chats: [] }, { set: b, saveChat: () => true, saveSet: () => true }).then(r => r.error), 'That file is not a Sagi backup');
});

test('old backup files still restore, and bad chat rows are skipped', async () => {
  const Backup = loadBackup();
  const old = { sagi: 1, settings: { name: 'Bhanu', notes: ['Old note'], tasks: [{ id: 't1', text: 'Call Mom', due: 0, done: false }] }, chats: [{ id: 'bad id', title: 'Bad', m: [] }, sampleChat] };
  const target = { name: '', notes: [], tasks: [] };
  const saved = [];
  const r = await Backup.restore(old, { set: target, saveChat: c => { saved.push(c); return true; }, saveSet: () => true });
  assert.equal(r.ok, true); assert.equal(saved.length, 1); assert.equal(saved[0].id, 'c1');
  assert.equal(target.name, 'Bhanu'); assert.deepEqual([...target.notes], ['Old note']); assert.equal(target.tasks[0].text, 'Call Mom');
  assert.ok(!('track' in target));
  assert.match(read('app.js'), /Backup\.restore\(d\)/);
});

test('app lock keeps background calls quiet and background chats out of storage', async () => {
  for (const f of ['morning.js', 'daily.js', 'alert.js']) assert.match(read(f), /Lock\.on/, f);
  const app = read('app.js');
  assert.match(app, /const lockOn=/);
  assert.ok(app.includes('if(!(bg&&lockOn()))saveChat(chat)'));
  assert.ok(app.includes('if(!j.gone&&!(bg&&lockOn()))saveChat(chat)'));
  // With the lock on, an alert tick does nothing at all: no notify, no toast, no voice.
  const calls = [];
  const box = {
    console, set: {}, Lock: { on: () => true }, More: { notify: () => calls.push('notify') }, toast: () => calls.push('toast'), say: () => calls.push('say'),
    Life: { on: false, today: async () => [] }, Act: { readable: () => [] }, saveSet: () => true,
  };
  vm.createContext(box);
  vm.runInContext(read('alert.js') + '\nglobalThis.Alert = Alert;', box);
  await box.Alert.tick();
  assert.deepEqual(calls, []);
  assert.equal(typeof box.Alert.tick, 'function');
});

test('the system prompt no longer contains the author personal facts', () => {
  const app = read('app.js');
  for (const s of ['Facts about Bhanu Vejendla', 'Senior Data Engineer', 'Dakota State University', 'Kingdom846', 'Retail Warehouse']) assert.ok(!app.includes(s), s);
  assert.match(app, /created by Bhanu Vejendla/);
  assert.ok(!/read https:\/\/bhanuvejendla\.com with read_website/.test(app));
});

test('the phone page has one live status region and a proper chats dialog', () => {
  const html = read('phone.html');
  assert.ok(!/<div id="m"[^>]*aria-live/.test(html));
  assert.match(html, /<div id="say" role="status" aria-live="polite"><\/div>/);
  assert.match(html, /<div id="o" hidden role="dialog" aria-modal="true" aria-label="Chats">/);
  assert.match(html, /Escape/);
});

test('a restore keeps local connector secrets when the connector still points to the same place', async () => {
  const Backup = loadBackup();
  const raw = JSON.parse(JSON.stringify(Backup.exportData(sourceSettings(), [sampleChat])));
  const own = { id: 'conn-1', name: 'Notes', kind: 'stdio', command: 'npx', args: ['notes'], headers: { Authorization: 'Bearer LOCAL' }, env: { API_KEY: 'LOCAL-ENV' }, updatedAt: 5 };
  const target = { name: '', notes: [], tasks: [], connectors: [own] };
  const r = await Backup.restore(raw, { set: target, saveChat: () => true, saveSet: () => true });
  assert.equal(r.ok, true, r.error);
  assert.equal(target.connectors.length, 1);
  assert.equal(target.connectors[0].updatedAt, 10);
  assert.equal(target.connectors[0].headers.Authorization, 'Bearer LOCAL');
  assert.equal(target.connectors[0].env.API_KEY, 'LOCAL-ENV');
  // A connector that now points to another place must not take the old secrets.
  const changed = { name: '', notes: [], tasks: [], connectors: [{ ...own, command: 'other-server' }] };
  const r2 = await Backup.restore(raw, { set: changed, saveChat: () => true, saveSet: () => true });
  assert.equal(r2.ok, true);
  assert.equal(changed.connectors[0].headers, undefined);
});

test('a failed settings save puts the chats back', async () => {
  const Backup = loadBackup();
  const raw = JSON.parse(JSON.stringify(Backup.exportData(sourceSettings(), [sampleChat])));
  const chats = new Map([['c1', { id: 'c1', title: 'Old chat', t: 1, m: [] }]]);
  const a = { name: '', notes: [], tasks: [] };
  const io = {
    set: a, readChat: id => chats.get(id),
    saveChat: c => { chats.set(c.id, JSON.parse(JSON.stringify(c))); return true; },
    removeChat: id => chats.delete(id), saveSet: () => false
  };
  const r = await Backup.restore(raw, io);
  assert.equal(r.ok, false); assert.match(r.error, /could not save the settings/i);
  assert.equal(chats.get('c1').title, 'Old chat');
});

test('an alert tick does not mark meetings as told when the app locks while it waits', async () => {
  let locked = false, saved = 0; const calls = [];
  const box = {
    console, set: {}, Lock: { on: () => locked }, More: { notify: t => calls.push('notify') }, toast: () => calls.push('toast'), say: () => calls.push('say'), saveSet: () => { saved++; return true; },
    Life: { on: true, today: async () => { locked = true; return [{ start: Date.now() + 300000, title: 'Standup' }]; } }, Act: { readable: () => [] }
  };
  vm.createContext(box);
  vm.runInContext(read('alert.js') + '\nglobalThis.Alert = Alert;', box);
  await box.Alert.tick();
  assert.equal(saved, 0);
  assert.deepEqual([...box.set.alert.told], []);
  assert.deepEqual(calls, []);
});
