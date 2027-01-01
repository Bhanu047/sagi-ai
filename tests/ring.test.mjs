// Even R1 ring: reading the Even app health export (ZIP or CSV) into Sagi's trackers. No AI, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import zlib from 'node:zlib';

const code = fs.readFileSync(new URL('../www/ring.js', import.meta.url), 'utf8');

function load(over = {}) {
  const saved = { n: 0 }, tools = [];
  const fakeSet = over.set || { track: {} };
  const ctx = {
    console, Date, Math, JSON, TextDecoder, TextEncoder, Uint8Array, DataView, Blob, Response, DecompressionStream,
    set: fakeSet,
    saveSet() { saved.n++; },
    toast() {},
    Act: { T: {}, registerTool(name, def) { tools.push({ name, def }); } },
    ...over
  };
  vm.createContext(ctx);
  vm.runInContext(code + '\nglobalThis.Ring = Ring;', ctx);
  return { Ring: ctx.Ring, ctx, fakeSet, saved, tools };
}

// A small ZIP writer for tests: deflated entries, one central directory.
function zip(entries) {
  const parts = [], central = [];
  let off = 0;
  for (const [name, text] of Object.entries(entries)) {
    const data = Buffer.from(text), comp = zlib.deflateRawSync(data), nb = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nb.length, 26);
    parts.push(local, nb, comp);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(comp.length, 20); cd.writeUInt32LE(data.length, 24); cd.writeUInt16LE(nb.length, 28); cd.writeUInt32LE(off, 42);
    central.push(cd, nb);
    off += 30 + nb.length + comp.length;
  }
  const cdBuf = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(entries).length, 8); end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(cdBuf.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cdBuf, end]);
}
const plain = v => JSON.parse(JSON.stringify(v));
const sec = d => Math.floor(d.getTime() / 1000);
const D = (y, m, d, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi, 0);
const bed = D(2027, 1, 5, 23, 10), wake = D(2027, 1, 6, 7, 0);

const sample = {
  'sleep.csv': 'timestamp,start_ts,end_ts,total_time,wake_time,rem_time,light_time,deep_time,stages,source,tz,body_temp_delta\n' +
    `2027-01-06,${sec(bed)},${sec(wake)},27000,1800,5400,14400,5400,"[{""type"":0,""half_minutes"":60}]",R1,0,0\n`,
  'heart_rate.csv': 'timestamp,value,source,ty\n' +
    `${sec(D(2027, 1, 5, 10))},60,R1,avg\n${sec(D(2027, 1, 5, 10))},52,R1,min\n${sec(D(2027, 1, 5, 10))},70,R1,max\n` +
    `${sec(D(2027, 1, 5, 11))},70,R1,avg\n${sec(D(2027, 1, 5, 11))},60,R1,min\n${sec(D(2027, 1, 5, 11))},80,R1,max\n`,
  'hrv.csv': 'timestamp,value,source,ty\n' + `${sec(D(2027, 1, 5, 3))},48,R1,avg\n${sec(D(2027, 1, 5, 3))},40,R1,min\n${sec(D(2027, 1, 5, 3))},60,R1,max\n`,
  'blood_oxygen.csv': 'timestamp,value,source,ty\n' + `${sec(D(2027, 1, 5, 3))},97,R1,avg\n${sec(D(2027, 1, 5, 3))},95,R1,min\n${sec(D(2027, 1, 5, 3))},99,R1,max\n`,
  'steps.csv': 'timestamp,value,source\n' + `${sec(D(2027, 1, 5, 9))},400,R1\n${sec(D(2027, 1, 5, 9, 10))},600,R1\n`,
  'calories.csv': 'timestamp,value,resting,active,source\n' + `${sec(D(2027, 1, 5, 9))},120,30,90,R1\n${sec(D(2027, 1, 5, 9, 10))},80,20,60,R1\n`,
  'skin_temperature.csv': 'timestamp,value,source\n' + `${sec(D(2027, 1, 5, 3))},36.4,R1\n${sec(D(2027, 1, 6, 3))},0,R1\n`
};

test('the Even export CSVs become one clean record for each day', () => {
  const { Ring } = load();
  const r = Ring.parse(sample);
  assert.equal(r.files, 7);
  assert.equal(r.from, '2027-01-05');
  assert.equal(r.to, '2027-01-06');

  const night = r.days['2027-01-06'].sleep;
  assert.equal(night.bed, '23:10');
  assert.equal(night.wake, '07:00');
  assert.equal(night.hours, 7.5);
  assert.equal(night.rem, 1.5);
  assert.equal(night.light, 4);
  assert.equal(night.deep, 1.5);
  assert.equal(night.awake, 0.5);

  const day = r.days['2027-01-05'];
  assert.deepEqual(plain(day.hr), { avg: 65, min: 52, max: 80 });
  assert.deepEqual(plain(day.hrv), { avg: 48, min: 40, max: 60 });
  assert.deepEqual(plain(day.spo2), { avg: 97, min: 95, max: 99 });
  assert.equal(day.temp, 36.4);
  assert.equal(r.days['2027-01-06'].temp, undefined, 'a zero temperature reading is not saved');
  assert.equal(day.steps, 1000);
  assert.equal(day.kcal, 200);
  assert.equal(day.resting, 50);
  assert.equal(day.active, 150);

  // Date strings with a space, epoch milliseconds, and a header with a byte order mark.
  assert.equal(Ring.when('2027-01-05 10:30'), D(2027, 1, 5, 10, 30).getTime());
  assert.equal(Ring.when(String(D(2027, 1, 5, 10, 30).getTime())), D(2027, 1, 5, 10, 30).getTime());
  assert.equal(Ring.when(''), null);
  const rows = Ring.csv('\uFEFFtimestamp,value\n2027-01-05,5\n');
  assert.deepEqual(plain(rows), [{ timestamp: '2027-01-05', value: '5' }]);
});

test('when a day has two sleep rows, the longest sleep is kept', () => {
  const { Ring } = load();
  const nap = D(2027, 1, 6, 14, 0), napEnd = D(2027, 1, 6, 14, 30);
  const r = Ring.parse({
    'sleep.csv': 'start_ts,end_ts,total_time\n' +
      `${sec(bed)},${sec(wake)},27000\n` +
      `${sec(nap)},${sec(napEnd)},1800\n`
  });
  assert.equal(r.days['2027-01-06'].sleep.hours, 7.5);
  assert.equal(r.days['2027-01-06'].sleep.bed, '23:10');
  assert.equal(r.days['2027-01-06'].sleep.wake, '07:00');
});

test('a ZIP import fills the ring store and the Sleep tracker, but keeps a manual sleep entry', async () => {
  const manual = { bed: '22:00', wake: '06:00', hours: 8 };
  const { Ring, fakeSet, saved, tools } = load({ set: { track: { sleep: { '2027-01-06': manual } } } });
  assert.equal(tools.length, 1);
  assert.equal(tools[0].name, 'ring_health');

  const buf = zip(sample);
  const r = await Ring.importBuf(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), 'Even_health_data_20270106.zip');
  assert.equal(r.days, 2);
  assert.equal(r.files, 7);
  assert.equal(fakeSet.track.ring['2027-01-05'].steps, 1000);
  assert.equal(fakeSet.track.ring['2027-01-06'].sleep.hours, 7.5);
  assert.equal(typeof fakeSet.track.ring['2027-01-05'].updatedAt, 'number', 'a ring day has a time for Sync');
  assert.equal(typeof fakeSet.track.ring['2027-01-06'].updatedAt, 'number');
  assert.deepEqual(plain(fakeSet.track.sleep['2027-01-06']), manual, 'a manual sleep log is not overwritten');
  assert.equal(fakeSet.ring.file, 'Even_health_data_20270106.zip');
  assert.ok(saved.n > 0);

  // With no manual entry, ring sleep goes into the Sleep tracker. A new export updates the same day.
  const other = load();
  const r2 = await other.Ring.importBuf(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), 'Even_health_data_20270106.zip');
  assert.equal(r2.days, 2);
  assert.equal(other.fakeSet.track.sleep['2027-01-06'].src, 'ring');
  assert.equal(other.fakeSet.track.sleep['2027-01-06'].hours, 7.5);
  assert.equal(typeof other.fakeSet.track.sleep['2027-01-06'].updatedAt, 'number', 'ring sleep has a time for Sync');
  assert.equal(typeof other.fakeSet.track.updated.ring['2027-01-06'], 'number');
  const again = other.Ring.parse({ 'steps.csv': 'timestamp,value\n' + sec(D(2027, 1, 5, 9)) + ',1500\n' });
  other.Ring.keep(again);
  assert.equal(other.fakeSet.track.ring['2027-01-05'].steps, 1500);
  assert.equal(other.fakeSet.track.sleep['2027-01-06'].hours, 7.5);
  await assert.rejects(() => other.Ring.unzip(new Uint8Array([1, 2, 3]).buffer), /not a ZIP/);
});

test('Sagi gets a short ring summary for chat, and the ring_health tool reads the saved days', async () => {
  const { Ring, tools } = load();
  const buf = zip(sample);
  await Ring.importBuf(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), 'Even_health_data_20270106.zip');
  const brief = Ring.brief();
  assert.match(brief, /Even R1 ring data/);
  assert.match(brief, /Sleep 7h 30m/);
  assert.match(brief, /Steps 1,000/);
  assert.match(brief, /Heart 65 bpm/);
  assert.match(brief, /HRV 48 ms/);
  assert.match(brief, /Oxygen 97%/);
  assert.match(brief, /Skin 36\.4 °C/);
  assert.equal(Ring.summary(1).split('\n').length, 1);
  const tool = tools.find(t => t.name === 'ring_health').def;
  assert.equal(tool.hidden, undefined);
  const plan = await tool.plan({ days: 7 });
  assert.equal(plan.quiet, true);
  const text = await plan.run();
  assert.match(text, /Jan 6, 2027: Sleep 7h 30m/);
  assert.match(text, /Jan 5, 2027: Steps 1,000/);
  // With no saved ring data, the tool explains how to import one.
  const empty = load();
  await assert.rejects(() => empty.tools[0].def.plan({}), /No Even R1 ring data/);
});

test('auto import finds a new Even ZIP in the folder, reads it, and skips a file it already read', async () => {
  const buf = zip(sample);
  const bytes = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const calls = { find: 0, read: 0 };
  let items = [{ path: '/home/u/Downloads/Even_health_data_20270106.zip', kind: 'file', size: 1234, time: 500 }];
  const kit = {
    json: async (op) => { calls.find++; assert.equal(op, 'find'); return { items }; },
    call: async (op, body) => { calls.read++; assert.equal(op, 'read'); assert.match(body.path, /Even_health_data/); return { arrayBuffer: async () => bytes }; }
  };
  const { Ring, ctx, fakeSet } = load({ Act: { T: {}, registerTool() {}, kit } });
  assert.ok(ctx.Act.kit === kit);

  const first = await Ring.check(false);
  assert.equal(first.ok, true);
  assert.equal(first.days, 2);
  assert.equal(calls.read, 1);
  assert.equal(fakeSet.track.ring['2027-01-05'].steps, 1000);
  assert.match(fakeSet.ring.last, /Even_health_data_20270106\.zip\|500\|1234/);

  const second = await Ring.check(false);
  assert.equal(second.same, true);
  assert.equal(calls.read, 1, 'the same export is not read again');

  items = [{ path: '/home/u/Downloads/Even_health_data_20270107.zip', kind: 'file', size: 1300, time: 900 }];
  const third = await Ring.check(false);
  assert.equal(third.ok, true);
  assert.equal(calls.read, 2);

  items = [];
  const none = await Ring.check(true);
  assert.equal(none.none, true);

  delete ctx.Act.kit;
  const noHelper = await Ring.check(true);
  assert.equal(noHelper.nohelper, true);

  // Only Even health ZIPs are picked; other ZIPs in the folder are ignored.
  const other = load({ Act: { T: {}, registerTool() {}, kit: { json: async () => ({ items: [{ path: '/home/u/Downloads/photos.zip', kind: 'file', size: 9, time: 9 }] }), call: async () => { throw Error('must not read'); } } } });
  assert.equal((await other.Ring.check(false)).none, true);
});
