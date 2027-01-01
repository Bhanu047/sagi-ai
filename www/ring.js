'use strict';
// Even R1 ring health data. The Even Hub SDK does not give ring health data to apps,
// so Sagi reads the Even Realities app's own export: Health -> settings -> Export Health data.
// The export is a ZIP with CSV files. Sagi keeps the numbers on this computer, inside set.track.ring.
const Ring = (() => {
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  const NO_ZIP = 'That is not a ZIP file. Choose the Even_health_data ZIP from the Even app.';
  const TOO_BIG = 'That Even export is too big for Sagi.';
  const $id = id => typeof document !== 'undefined' ? document.getElementById(id) : null;
  const pad = n => String(n).padStart(2, '0');
  const dk = d => { const x = d instanceof Date ? d : new Date(d); return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); };
  const num = v => { const x = +v; return Number.isFinite(x) ? x : null; };
  const nameOf = p => String(p || '').split(/[\\/]/).pop();
  const save = () => { if (typeof saveSet === 'function') saveSet(); else if (typeof put === 'function') put('settings', set); };
  const T = () => {
    if (!set.track || typeof set.track !== 'object') set.track = {};
    if (!set.track.ring || typeof set.track.ring !== 'object') set.track.ring = {};
    return set.track;
  };
  function prefs() {
    const p = set.ring && typeof set.ring === 'object' ? set.ring : (set.ring = {});
    if (typeof p.on !== 'boolean') p.on = true;
    if (typeof p.folder !== 'string' || !p.folder.trim()) p.folder = 'Downloads';
    if (typeof p.last !== 'string') p.last = '';
    if (typeof p.file !== 'string') p.file = '';
    if (typeof p.at !== 'number') p.at = 0;
    return p;
  }

  // ---- reading the files
  // CSV text with a header row -> objects. Handles quotes and a byte order mark.
  function csv(text) {
    const rows = []; let row = [], cell = '', q = false;
    const s = String(text || '').replace(/^\uFEFF/, '');
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some(x => x.trim() !== '')) rows.push(row); row = []; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); if (row.some(x => x.trim() !== '')) rows.push(row); }
    const head = (rows.shift() || []).map(h => h.trim().toLowerCase());
    return rows.map(r => { const o = {}; for (let i = 0; i < head.length; i++) o[head[i]] = (r[i] ?? '').trim(); return o; });
  }
  // A time from the export: epoch seconds, epoch milliseconds, or a date string.
  function when(v) {
    if (v == null || v === '') return null;
    const s = String(v).trim();
    if (/^\d+(?:\.\d+)?$/.test(s)) { const n = +s; return n > 0 ? (n < 1e11 ? n * 1000 : n) : null; }
    const m = s.match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?)?$/);
    if (m) { const p = m[1].split('-').map(Number); return new Date(p[0], p[1] - 1, p[2], +(m[2] || 0), +(m[3] || 0), +(m[4] || 0)).getTime(); }
    const t = Date.parse(s);
    return Number.isNaN(t) ? null : t;
  }
  const col = (r, ...names) => { for (const n of names) if (r[n] !== undefined && r[n] !== '') return r[n]; return ''; };
  const file = (map, ...names) => {
    for (const n of names) {
      const k = Object.keys(map).find(k => nameOf(k).toLowerCase() === n);
      if (k) return map[k];
    }
    return null;
  };

  // Turn the CSV files into one record for each day. Keys are local dates: YYYY-MM-DD.
  function parse(files) {
    const days = {}, touch = k => days[k] ||= {};
    let read = 0;
    const get = (k, ...names) => { const t = file(files, k, ...names); if (t != null) read++; return t; };

    // Sleep: start_ts and end_ts are epoch seconds. The day is the wake day. Keep the longest sleep of a day.
    let t = get('sleep.csv');
    if (t != null) {
      for (const r of csv(t)) {
        const start = when(col(r, 'start_ts', 'start', 'start_time')), end = when(col(r, 'end_ts', 'end', 'end_time'));
        if (!start || !end || end <= start) continue;
        const sec = num(col(r, 'total_time', 'total', 'total_seconds'));
        const total = (sec && sec > 0 ? sec : (end - start) / 1000) / 3600;
        if (!(total > 0) || total > 24) continue;
        const local = ms => { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
        const sl = { bed: local(start), wake: local(end), hours: Math.round(total * 100) / 100 };
        for (const [f, key] of [['rem_time', 'rem'], ['light_time', 'light'], ['deep_time', 'deep'], ['wake_time', 'awake']]) {
          const s = num(col(r, f)); if (s && s > 0) sl[key] = Math.round(s / 36) / 100;
        }
        const k = dk(end), cur = days[k] && days[k].sleep;
        if (!cur || sl.hours > cur.hours) touch(k).sleep = sl;
      }
    }

    // Heart rate, HRV and blood oxygen: rows with ty = avg, min or max.
    const vitals = (key, names, round, max) => {
      const text = get(...names); if (text == null) return;
      const acc = {};
      for (const r of csv(text)) {
        const ts = when(col(r, 'timestamp', 'time', 'date', 'ts')), v = num(col(r, 'value', 'val'));
        if (!ts || v == null || v <= 0 || (max && v > max)) continue;
        const k = dk(ts), ty = String(col(r, 'ty', 'type') || '').toLowerCase();
        const x = acc[k] ||= { sum: 0, n: 0, min: Infinity, max: 0 };
        if (!ty || ty === 'avg') { x.sum += v; x.n++; }
        if (!ty || ty === 'min') x.min = Math.min(x.min, v);
        if (!ty || ty === 'max') x.max = Math.max(x.max, v);
      }
      for (const [k, x] of Object.entries(acc)) {
        const o = {};
        if (x.n) o.avg = round(x.sum / x.n);
        if (Number.isFinite(x.min)) o.min = round(x.min);
        if (x.max) o.max = round(x.max);
        if (Object.keys(o).length) touch(k)[key] = o;
      }
    };
    vitals('hr', ['heart_rate.csv', 'heartrate.csv', 'heart.csv', 'heart_rate'], v => Math.round(v), 300);
    vitals('hrv', ['hrv.csv', 'heart_rate_variability.csv', 'hrv'], v => Math.round(v), 500);
    vitals('spo2', ['blood_oxygen.csv', 'bloodoxygen.csv', 'spo2.csv', 'oxygen.csv', 'blood_oxygen'], v => Math.round(v), 100);

    // Skin temperature: daily and sparse. Zero means no reading.
    t = get('skin_temperature.csv', 'skin_temp.csv', 'temperature.csv');
    if (t != null) {
      for (const r of csv(t)) {
        const ts = when(col(r, 'timestamp', 'time', 'date', 'ts'));
        let v = num(col(r, 'value', 'val'));
        if (!ts || v == null || v <= 0) continue;
        if (v > 100) v /= 10;
        if (v < 20 || v > 45) continue;
        touch(dk(ts)).temp = Math.round(v * 10) / 10;
      }
    }

    // Steps: 10 minute buckets, add up to the day.
    t = get('steps.csv');
    if (t != null) {
      const sum = {};
      for (const r of csv(t)) {
        const ts = when(col(r, 'timestamp', 'time', 'date', 'ts')), v = num(col(r, 'value', 'val', 'steps'));
        if (!ts || v == null || v <= 0) continue;
        const k = dk(ts); sum[k] = (sum[k] || 0) + v;
      }
      for (const [k, v] of Object.entries(sum)) if (v >= 1) touch(k).steps = Math.round(v);
    }

    // Calories: 10 minute buckets with resting and active parts.
    t = get('calories.csv', 'calorie.csv');
    if (t != null) {
      const sum = {};
      for (const r of csv(t)) {
        const ts = when(col(r, 'timestamp', 'time', 'date', 'ts'));
        let v = num(col(r, 'value', 'val')), rest = num(col(r, 'resting')), act = num(col(r, 'active'));
        if (!ts) continue;
        if ((v == null || v <= 0) && ((rest || 0) > 0 || (act || 0) > 0)) v = (rest || 0) + (act || 0);
        if (v == null || v <= 0) continue;
        const k = dk(ts), x = sum[k] ||= { total: 0, rest: 0, act: 0 };
        x.total += v; if (rest && rest > 0) x.rest += rest; if (act && act > 0) x.act += act;
      }
      for (const [k, x] of Object.entries(sum)) {
        const e = touch(k);
        e.kcal = Math.round(x.total);
        if (x.rest > 0) e.resting = Math.round(x.rest);
        if (x.act > 0) e.active = Math.round(x.act);
      }
    }

    const dates = Object.keys(days).sort();
    return { days, files: read, from: dates[0] || '', to: dates[dates.length - 1] || '' };
  }

  // ---- ZIP files: only the CSV files inside are read.
  async function unzip(buf) {
    if (!buf) throw Error(NO_ZIP);
    const ab = typeof buf.byteLength === 'number' && buf.buffer === undefined ? buf : buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const u = new Uint8Array(ab), d = new DataView(ab), dec = new TextDecoder();
    let e = u.length - 22;
    while (e >= 0 && d.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw Error(NO_ZIP);
    const count = d.getUint16(e + 10, true), out = {};
    let p = d.getUint32(e + 16, true), total = 0;
    for (let i = 0; i < count && p + 46 <= u.length; i++) {
      if (d.getUint32(p, true) !== 0x02014b50) break;
      const method = d.getUint16(p + 10, true), csize = d.getUint32(p + 20, true);
      const nl = d.getUint16(p + 28, true), el = d.getUint16(p + 30, true), cl = d.getUint16(p + 32, true), off = d.getUint32(p + 42, true);
      const name = dec.decode(u.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + el + cl;
      if (!/\.csv$/i.test(name) || /(^|\/)__MACOSX\//.test(name)) continue;
      if (method !== 0 && method !== 8) continue;
      if (csize > 45e6) throw Error(TOO_BIG);
      if (off + 30 > u.length) continue;
      const lnl = d.getUint16(off + 26, true), lel = d.getUint16(off + 28, true), start = off + 30 + lnl + lel;
      const raw = u.subarray(start, Math.min(u.length, start + csize));
      let text;
      if (method === 0) text = dec.decode(raw);
      else {
        if (typeof DecompressionStream === 'undefined') throw Error('This browser cannot open the ZIP file. Open it and choose the CSV files instead.');
        text = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
      }
      total += text.length;
      if (total > 60e6) throw Error(TOO_BIG);
      out[name] = text;
    }
    return out;
  }

  // ---- keeping the numbers in Sagi
  // Merge a parsed export into set.track.ring. Ring sleep also fills the Sleep tracker, unless the owner wrote a manual entry.
  function keep(parsed) {
    const t = T(), days = parsed && parsed.days ? parsed.days : parsed || {}, now = Date.now();
    if (!t.sleep || typeof t.sleep !== 'object') t.sleep = {};
    if (!t.updated || typeof t.updated !== 'object') t.updated = {};
    const stamp = t.updated.ring || (t.updated.ring = {});
    let n = 0;
    for (const [k, v] of Object.entries(days)) {
      if (!DAY.test(k) || !v || typeof v !== 'object') continue;
      const prev = t.ring[k] && typeof t.ring[k] === 'object' ? t.ring[k] : {};
      const at = Math.max(+prev.updatedAt || 0, +v.updatedAt || 0, now);
      t.ring[k] = { ...prev, ...v, updatedAt: at };
      stamp[k] = Math.max(+stamp[k] || 0, at);
      n++;
      if (v.sleep && v.sleep.bed && v.sleep.wake && v.sleep.hours > 0) {
        const s = t.sleep[k];
        if (!s || s.src === 'ring' || !(s.hours > 0)) t.sleep[k] = { ...v.sleep, src: 'ring', updatedAt: at };
      }
    }
    const keys = Object.keys(t.ring).sort();
    for (const k of keys.slice(0, Math.max(0, keys.length - 400))) delete t.ring[k];
    return n;
  }

  function finish(files, name, last) {
    const parsed = parse(files);
    if (!parsed.files) throw Error('That export has no Even health CSV files. Choose the Even_health_data ZIP, or its CSV files.');
    const n = keep(parsed);
    if (!n) throw Error('No ring readings were found in that export.');
    const p = prefs(); p.at = Date.now(); p.file = String(name || '').slice(0, 120); if (last) p.last = last;
    save();
    return { days: n, files: parsed.files, from: parsed.from, to: parsed.to };
  }
  async function importBuf(buf, name) { return finish(await unzip(buf), name); }
  async function importFiles(list) {
    const files = {};
    let name = '';
    for (const f of list) {
      const n = f.name || '';
      if (/\.zip$/i.test(n)) { if (!name) name = n; Object.assign(files, await unzip(await f.arrayBuffer())); }
      else if (/\.csv$/i.test(n)) files[n] = await f.text();
    }
    return finish(files, name || (list[0] && list[0].name) || '');
  }

  // ---- looking for a new export by itself, with Sagi's desktop helper
  let busy = false;
  function note(text, bad) { const e = $id('ringNote'); if (e) { e.textContent = text; e.className = bad ? 'err' : 'hint'; } }
  function refresh() {
    draw();
    if (typeof Track !== 'undefined' && Track && Track.draw) { try { Track.draw(); } catch { } }
  }
  async function check(manual) {
    const p = prefs();
    if (!p.on && !manual) return { ok: false, off: true };
    let kit = null;
    try { kit = typeof Act !== 'undefined' && Act && Act.kit ? Act.kit : null; } catch { kit = null; }
    if (!kit || typeof kit.json !== 'function' || typeof kit.call !== 'function') {
      if (manual) note('Auto import needs Sagi\'s desktop helper. You can still press Import and pick the ZIP.', true);
      return { ok: false, nohelper: true };
    }
    if (busy) return { ok: false, busy: true };
    busy = true;
    try {
      if (manual) note('Looking for an Even export in ' + p.folder + '...');
      const r = await kit.json('find', { words: 'even health data', folder: p.folder });
      const items = Array.isArray(r && r.items) ? r.items : [];
      const files = items.filter(i => i && i.kind === 'file' && /even.*health.*\.zip$/i.test(nameOf(i.path)))
        .sort((a, b) => (+b.time || 0) - (+a.time || 0));
      if (!files.length) {
        if (manual) note('No Even_health_data ZIP found in ' + p.folder + '. Export it in the Even app, or press Import and pick it.', true);
        return { ok: false, none: true };
      }
      const f = files[0], name = nameOf(f.path), tag = f.path + '|' + (+f.time || 0) + '|' + (+f.size || 0);
      if (!manual && tag === p.last) return { ok: true, same: true };
      const done = finish(await unzip(await (await kit.call('read', { path: f.path })).arrayBuffer()), name, tag);
      note('Imported ' + done.days + (done.days === 1 ? ' day' : ' days') + ' from ' + name + '.');
      refresh();
      return { ok: true, ...done, file: f.path };
    } catch (e) {
      if (e && e.name === 'AbortError') throw e;
      const msg = String(e && e.message || e || 'Sagi could not read the export.');
      note(msg, true);
      return { ok: false, error: msg };
    } finally { busy = false; }
  }

  // ---- words for Sagi and for the screen
  const hm = h => { const m = Math.round((+h || 0) * 60); return Math.floor(m / 60) + 'h ' + pad(m % 60) + 'm'; };
  function line(e) {
    if (!e || typeof e !== 'object') return '';
    const out = [];
    if (e.sleep && e.sleep.hours > 0) out.push('Sleep ' + hm(e.sleep.hours) + (e.sleep.bed && e.sleep.wake ? ' (' + e.sleep.bed + ' to ' + e.sleep.wake + ')' : ''));
    if (e.steps != null) out.push('Steps ' + Number(e.steps).toLocaleString('en-US'));
    if (e.hr && e.hr.avg != null) out.push('Heart ' + e.hr.avg + ' bpm' + (e.hr.min != null && e.hr.max ? ' (' + e.hr.min + ' to ' + e.hr.max + ')' : ''));
    if (e.hrv && e.hrv.avg != null) out.push('HRV ' + e.hrv.avg + ' ms');
    if (e.spo2 && e.spo2.avg != null) out.push('Oxygen ' + e.spo2.avg + '%');
    if (e.temp != null) out.push('Skin ' + e.temp + ' °C');
    if (e.kcal != null) out.push(Number(e.kcal).toLocaleString('en-US') + ' kcal');
    return out.join(' · ');
  }
  const dayName = (k, full) => { const p = k.split('-').map(Number), d = new Date(p[0], p[1] - 1, p[2]); return d.toLocaleDateString('en-US', full ? { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' } : { weekday: 'short', month: 'short', day: 'numeric' }); };
  function summary(n = 7) {
    const t = typeof set !== 'undefined' && set && set.track ? set.track : null;
    if (!t || !t.ring) return '';
    const keys = Object.keys(t.ring).filter(k => DAY.test(k)).sort().slice(-Math.max(1, Math.min(60, n | 0 || 7))).reverse();
    if (!keys.length) return '';
    return keys.map(k => dayName(k, true) + ': ' + (line(t.ring[k]) || 'No numbers')).join('\n');
  }
  function brief() {
    const s = summary(7);
    if (!s) return '';
    return 'Even R1 ring data saved from the owner\'s own Even Realities app export. Use it when the owner asks about sleep, heart rate, heart rate variability, blood oxygen, skin temperature, steps or calories. Say that the numbers come from their Even ring. Newest first:\n' + s;
  }

  function draw() {
    const list = $id('ringList'); if (!list) return;
    const p = prefs(), t = T(), keys = Object.keys(t.ring).filter(k => DAY.test(k)).sort().reverse();
    const auto = $id('ringAuto'), folder = $id('ringFolder');
    if (auto) auto.checked = p.on;
    if (folder && document.activeElement !== folder) folder.value = p.folder;
    list.textContent = '';
    const sum = $id('ringSum');
    if (sum) sum.textContent = keys.length ? keys.length + (keys.length === 1 ? ' day saved' : ' days saved') + (p.file ? ' · last from ' + p.file : '') + (p.at ? ' · ' + new Date(p.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '') : '';
    for (const k of keys.slice(0, 10)) {
      const li = document.createElement('li');
      const a = document.createElement('span'); a.className = 'grow'; a.textContent = line(t.ring[k]) || 'No numbers';
      const b = document.createElement('span'); b.className = 'tag'; b.textContent = dayName(k);
      li.append(a, b); list.append(li);
    }
    if (!keys.length) {
      const li = document.createElement('li'); li.className = 'empty';
      li.textContent = 'No ring data yet. Export health data in the Even Realities app, then import the ZIP here.';
      list.append(li);
    }
  }

  function begin() {
    const pick = $id('ringPick'), imp = $id('ringImport'), now = $id('ringNow'), auto = $id('ringAuto'), folder = $id('ringFolder');
    if (imp && pick) imp.onclick = () => pick.click();
    if (pick) pick.onchange = async e => {
      const list = [...e.target.files]; e.target.value = ''; if (!list.length) return;
      note('Reading the Even export...');
      try {
        const r = await importFiles(list);
        note('Imported ' + r.days + (r.days === 1 ? ' day' : ' days') + '.');
        toast('Even ring data imported');
      } catch (x) { note(x && x.message || 'Sagi could not read that export.', true); }
      refresh();
    };
    if (now) now.onclick = () => check(true);
    if (auto) auto.onchange = () => { prefs().on = auto.checked; save(); if (auto.checked) check(false); };
    if (folder) folder.onchange = () => { prefs().folder = folder.value.trim().slice(0, 60) || 'Downloads'; save(); draw(); };
    draw();
    // Auto import checks soon after start, then every 10 minutes while Sagi is open. check() does nothing when it is off.
    setTimeout(() => { check(false).catch(() => { }); }, 9000);
    setInterval(() => { if (typeof document === 'undefined' || !document.hidden) check(false).catch(() => { }); }, 600000);
  }

  const api = { csv, when, parse, unzip, keep, importBuf, importFiles, check, summary, brief, draw, begin };
  // A read tool for questions like "how did I sleep this week?".
  if (typeof Act !== 'undefined' && Act && typeof Act.registerTool === 'function') {
    try {
      Act.registerTool('ring_health', {
        about: 'Read the owner\'s Even R1 ring health data saved in Sagi: sleep, heart rate, HRV, blood oxygen, skin temperature, steps and calories. Use it for questions about their sleep or health numbers.',
        args: { days: { type: 'integer', description: 'How many days back to read. 7 if not given. At most 60.' } },
        async plan(a) {
          const text = summary(a && a.days);
          if (!text) throw Error('No Even R1 ring data is saved yet. Tell the owner to open Even R1 in the sidebar, export health data in the Even Realities app, and import the ZIP.');
          return { quiet: true, doing: 'Reading your Even ring data...', done: 'Read your Even ring data', run: async () => text };
        }
      });
    } catch { }
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', begin); else begin();
  }
  return api;
})();
