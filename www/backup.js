'use strict';
// Automatic backups and the shared backup/restore logic: once a day, and when Sagi starts. The last 7 stay in Sagi's own folder.
// A backup never holds connector secrets or engine keys. A restore validates first and reports a failed save.
const Backup = (() => {
  const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const num = v => { const n = +v; return Number.isFinite(n) ? n : 0; };
  const keyOk = v => typeof v === 'string' && /^[\w-]{1,80}$/.test(v);
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  const MAPS = ['sleep', 'reflect', 'gym', 'meals', 'water', 'ring'];
  let busy = false;
  const day = () => new Date().toLocaleDateString('en-CA');
  const note = t => { const e = $('bkNote'); if (e) e.textContent = t; };
  const when = ms => new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

  function cleanConnector(c) {
    if (!isObj(c)) return null;
    const o = clone(c);
    delete o.headers; delete o.env;
    return o;
  }

  // Everything in the download and in automatic backups. Secrets stay out.
  function exportData(settings, list) {
    const s = isObj(settings) ? settings : (typeof set !== 'undefined' ? set : {});
    const out = isObj(clone(s)) ? clone(s) : {};
    delete out.me; delete out.home; delete out.phone; delete out.lock; delete out.loc;
    if (isObj(s.engine)) {
      const eng = { ...s.engine }; delete eng.key;
      if (Array.isArray(s.engine.chain)) eng.chain = s.engine.chain.map(c => { if (!isObj(c)) return c; const o = { ...c }; delete o.key; return o; });
      out.engine = eng;
    }
    if (Array.isArray(s.connectors)) out.connectors = s.connectors.map(cleanConnector).filter(Boolean);
    const arr = Array.isArray(list) ? list : (typeof chats === 'function' ? chats() : []);
    return { sagi: 1, settings: out, chats: clone(arr) || [] };
  }
  function exportText(list) { return JSON.stringify(exportData(typeof set !== 'undefined' ? set : {}, list)); }

  // Reads the shape of a backup file and keeps only well-formed chats.
  function validate(d) {
    if (!isObj(d) || d.sagi !== 1 || !Array.isArray(d.chats)) throw Error('That file is not a Sagi backup');
    if (d.settings !== undefined && !isObj(d.settings)) throw Error('That file is not a Sagi backup');
    const chats = d.chats.filter(c => isObj(c) && typeof c.id === 'string' && /^\w+$/.test(c.id) && typeof c.title === 'string' && Array.isArray(c.m) && c.m.every(m => isObj(m) && typeof m.c === 'string'));
    return { settings: d.settings || {}, chats };
  }

  function mergeById(cur, raw, clean) {
    const out = (Array.isArray(cur) ? cur : []).filter(isObj).map(clone);
    const at = new Map(); out.forEach((x, i) => { if (x.id != null) at.set(String(x.id), i); });
    for (const r of Array.isArray(raw) ? raw : []) {
      const v = clean(r);
      if (!v) continue;
      if (v.id == null) { if (!out.some(x => JSON.stringify(x) === JSON.stringify(v))) out.push(v); continue; }
      const k = String(v.id), i = at.get(k);
      if (i === undefined) { at.set(k, out.length); out.push(v); }
      else if (num(v.updatedAt) > num(out[i].updatedAt)) out[i] = v;
    }
    return out;
  }
  function cleanProject(r) {
    if (!isObj(r) || !keyOk(r.id) || typeof r.name !== 'string' || !r.name.trim()) return null;
    return { id: r.id, name: r.name.replace(/\s+/g, ' ').trim().slice(0, 60), instructions: String(r.instructions ?? '').replace(/\r\n/g, '\n').trim().slice(0, 4000), updatedAt: num(r.updatedAt) };
  }
  function cleanSkill(r) {
    if (!isObj(r) || !keyOk(r.id) || typeof r.name !== 'string' || !r.name.trim()) return null;
    const o = clone(r); o.name = o.name.trim().slice(0, 60); o.updatedAt = num(o.updatedAt);
    if (o.description != null) o.description = String(o.description).slice(0, 300);
    return o;
  }
  function cleanAutomation(r) {
    if (!isObj(r) || !keyOk(r.id) || typeof r.name !== 'string' || !r.name.trim()) return null;
    const o = clone(r); o.name = o.name.trim().slice(0, 60); o.enabled = o.enabled !== false; o.updatedAt = num(o.updatedAt);
    return o;
  }
  function cleanConnectorRow(r) {
    const c = cleanConnector(r);
    if (!c || !keyOk(c.id)) return null;
    c.updatedAt = num(c.updatedAt);
    return c;
  }
  function cleanTask(r) {
    if (!isObj(r) || r.bill || !keyOk(r.id) || typeof r.text !== 'string' || !r.text.trim()) return null;
    const p = typeof Phone !== 'undefined' && Phone && typeof Phone.rep === 'function' ? Phone.rep(r.rep) : null;
    const due = p && typeof More !== 'undefined' && More && typeof More.again === 'function' ? More.again(p) : (+r.due || 0);
    return { id: r.id, text: r.text, due, done: !!r.done, fired: !!r.fired, ...(p ? { rep: p } : {}), ...(num(r.updatedAt) ? { updatedAt: num(r.updatedAt) } : {}) };
  }
  function cleanApp(r) {
    if (!isObj(r) || typeof r.company !== 'string' || !keyOk(r.id)) return null;
    const st = typeof Apply !== 'undefined' && Apply && typeof Apply.status === 'function' ? Apply.status(r.status) : (typeof r.status === 'string' ? r.status : '');
    return { id: r.id, company: r.company, role: String(r.role || ''), date: /^\d{4}-\d\d-\d\d$/.test(r.date) ? r.date : '2026-01-01', status: st || 'Applied', next: /^\d{4}-\d\d-\d\d$/.test(r.next) ? r.next : '', link: /^https?:/.test(r.link) ? r.link : '' };
  }
  function cleanDaily(r) {
    if (!isObj(r) || typeof r.text !== 'string' || !/^\d\d:\d\d$/.test(r.at) || !/^(?:all|work|[0-6])$/.test(r.days) || !keyOk(r.id)) return null;
    const last = typeof Daily !== 'undefined' && Daily && typeof Daily.key === 'function' ? Daily.key(new Date()) : '';
    return { id: r.id, text: r.text.slice(0, 500), at: r.at, days: r.days, aloud: !!r.aloud, off: !!r.off, last };
  }
  function mergeRoutines(a, b) {
    const out = (Array.isArray(a) ? a : []).filter(isObj).map(clone), at = new Map();
    out.forEach((x, i) => { if (x.id != null) at.set(String(x.id), i); });
    for (const it of Array.isArray(b) ? b : []) {
      if (!isObj(it)) continue;
      if (it.id == null) { if (!out.some(x => JSON.stringify(x) === JSON.stringify(it))) out.push(clone(it)); continue; }
      const k = String(it.id), i = at.get(k);
      if (i === undefined) { at.set(k, out.length); out.push(clone(it)); continue; }
      const cur = out[i], newer = num(it.updatedAt) > num(cur.updatedAt) ? it : cur, older = newer === it ? cur : it;
      const m = { ...clone(older), ...clone(newer) };
      if (isObj(cur.log) || isObj(it.log)) m.log = { ...(isObj(older.log) ? older.log : {}), ...(isObj(newer.log) ? newer.log : {}) };
      out[i] = m;
    }
    return out;
  }
  function cleanTrack(raw) {
    if (!isObj(raw)) return null;
    const t = {};
    if (Array.isArray(raw.routines)) t.routines = mergeRoutines([], raw.routines);
    for (const k of MAPS) {
      if (!isObj(raw[k])) continue;
      t[k] = {};
      for (const [d, v] of Object.entries(raw[k])) if (DAY.test(d) && (isObj(v) || Array.isArray(v) || typeof v === 'number') && (typeof v !== 'number' || Number.isFinite(v))) t[k][d] = clone(v);
    }
    if (isObj(raw.goals)) {
      t.goals = {};
      if (+raw.goals.kcal >= 800 && +raw.goals.kcal <= 8000) t.goals.kcal = Math.round(+raw.goals.kcal);
      if (+raw.goals.water >= 500 && +raw.goals.water <= 6000) t.goals.water = Math.round(+raw.goals.water);
    }
    for (const k of Object.keys(raw)) if (!(k in t) && k !== 'goals') t[k] = clone(raw[k]);
    return t;
  }
  function mergeTrack(cur, raw) {
    const A = isObj(clone(cur)) ? clone(cur) : {}, B = cleanTrack(raw);
    if (!B) return A;
    if (Array.isArray(A.routines) || Array.isArray(B.routines)) A.routines = mergeRoutines(A.routines, B.routines);
    for (const k of MAPS) {
      if (!isObj(B[k])) continue;
      if (!isObj(A[k])) A[k] = {};
      for (const [d, v] of Object.entries(B[k])) {
        if (!(d in A[k])) { A[k][d] = clone(v); continue; }
        const have = A[k][d], newT = num(v.updatedAt || v.t), curT = num(have && (have.updatedAt || have.t));
        if (newT && newT > curT) A[k][d] = clone(v);
      }
    }
    if (isObj(B.goals)) { if (!isObj(A.goals)) A.goals = {}; for (const [k, v] of Object.entries(B.goals)) if (A.goals[k] === undefined) A.goals[k] = clone(v); }
    for (const k of Object.keys(B)) if (!(k in A)) A[k] = clone(B[k]);
    return A;
  }
  function cleanCall(r) {
    if (!isObj(r) || !Number.isInteger(r.h) || r.h < 0 || r.h > 23 || !Number.isInteger(r.mi) || r.mi < 0 || r.mi > 59) return null;
    const days = Array.isArray(r.days) ? [...new Set(r.days.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))] : [];
    if (!days.length) return null;
    return { h: r.h, mi: r.mi, days, off: !!r.off, last: typeof r.last === 'string' ? r.last.slice(0, 20) : '' };
  }

  // Everything a backup file can bring back, merged with what is on this computer. Never trades one for the other.
  function mergeSettings(cur, raw) {
    const base = isObj(cur) ? clone(cur) : {}, s = isObj(raw) ? raw : {}, out = base;
    for (const k of ['name', 'town', 'custom']) if (!base[k] && typeof s[k] === 'string' && s[k].trim()) out[k] = s[k].slice(0, k === 'name' ? 60 : k === 'town' ? 80 : 2000).trim();
    if (out.town !== base.town) delete out.loc;
    if (Array.isArray(s.notes)) {
      const seen = new Set((Array.isArray(base.notes) ? base.notes : []).filter(n => typeof n === 'string')), notes = (Array.isArray(base.notes) ? base.notes : []).filter(n => typeof n === 'string');
      for (const n of s.notes) if (typeof n === 'string' && !seen.has(n)) { seen.add(n); notes.push(n); }
      out.notes = notes;
    }
    if (Array.isArray(s.projects)) out.projects = mergeById(base.projects, s.projects, cleanProject);
    if (Array.isArray(s.skills)) out.skills = mergeById(base.skills, s.skills, cleanSkill);
    if (Array.isArray(s.automations)) out.automations = mergeById(base.automations, s.automations, cleanAutomation);
    if (Array.isArray(s.connectors)) {
      // Backup files never hold connector secrets. Keep the local secrets when the connector still points to the same place.
      const old = new Map((Array.isArray(base.connectors) ? base.connectors : []).filter(c => isObj(c) && c.id != null).map(c => [String(c.id), c]));
      out.connectors = mergeById(base.connectors, s.connectors, cleanConnectorRow).map(c => {
        const prev = old.get(String(c.id));
        const sameArgs = JSON.stringify(prev && prev.args || []) === JSON.stringify(c.args || []);
        if (prev && prev.kind === c.kind && prev.url === c.url && prev.command === c.command && sameArgs) {
          if (isObj(prev.headers)) c.headers = clone(prev.headers);
          if (isObj(prev.env)) c.env = clone(prev.env);
        }
        return c;
      });
    }
    if (Array.isArray(s.tasks)) out.tasks = mergeById(base.tasks, s.tasks, cleanTask);
    if (Array.isArray(s.apps)) out.apps = mergeById(base.apps, s.apps, cleanApp);
    if (Array.isArray(s.daily)) out.daily = mergeById(base.daily, s.daily, cleanDaily);
    if (Array.isArray(s.routines)) out.routines = mergeRoutines(base.routines, s.routines);
    if (isObj(s.track) || Array.isArray(base.track)) out.track = mergeTrack(base.track, s.track);
    if (!out.call) { const c = cleanCall(s.call); if (c) out.call = c; }
    return out;
  }

  // Restores a backup: validate, save chats with checks, merge all settings, save with checks. Rolls back settings on a failed save.
  async function restore(d, io = {}) {
    let parsed;
    try { parsed = validate(d); } catch (e) { return { ok: false, error: e.message || 'That file is not a Sagi backup' }; }
    const cur = io.set || (typeof set !== 'undefined' ? set : null);
    if (!isObj(cur)) return { ok: false, error: 'Sagi could not read its settings.' };
    const saveC = io.saveChat || (typeof saveChat === 'function' ? saveChat : null);
    const saveS = io.saveSet || (typeof saveSet === 'function' ? saveSet : null);
    if (!saveC || !saveS) return { ok: false, error: 'The backup was not restored. Sagi could not save it on this computer.' };
    const readOld = id => {
      try {
        if (typeof io.readChat === 'function') return io.readChat(String(id));
        if (typeof get === 'function') return get('chat.' + id);
        if (typeof localStorage !== 'undefined') { const raw = localStorage.getItem('sagi.chat.' + id); return raw ? JSON.parse(raw) : null; }
      } catch { }
      return null;
    };
    const dropNew = id => {
      try {
        if (typeof io.removeChat === 'function') { io.removeChat(String(id)); return; }
        if (typeof localStorage !== 'undefined') localStorage.removeItem('sagi.chat.' + id);
      } catch { }
    };
    const savedList = [];
    const undoChats = () => {
      for (let i = savedList.length - 1; i >= 0; i--) {
        const { chat, old } = savedList[i];
        try { if (old != null) saveC(clone(old)); else dropNew(chat.id); } catch { }
      }
    };
    for (const c of parsed.chats) {
      const old = readOld(c.id);
      let ok = false;
      try { ok = saveC(clone(c)) !== false; } catch { ok = false; }
      if (!ok) {
        undoChats();
        return { ok: false, error: 'The backup was not fully restored. This computer could not save the chats.' };
      }
      savedList.push({ chat: c, old });
    }
    const before = clone(cur);
    const merged = mergeSettings(cur, parsed.settings);
    for (const k of Object.keys(cur)) delete cur[k];
    Object.assign(cur, merged);
    const restoreCur = () => { for (const k of Object.keys(cur)) delete cur[k]; Object.assign(cur, before); };
    try { if (typeof Bills !== 'undefined' && Bills && typeof Bills.restore === 'function') Bills.restore(parsed.settings, true); }
    catch { restoreCur(); undoChats(); return { ok: false, error: 'The backup was not restored. Sagi could not restore bills and spending.' }; }
    let ok = false;
    try { ok = saveS() !== false; } catch { ok = false; }
    if (!ok) {
      restoreCur(); undoChats();
      return { ok: false, error: 'The backup was not restored. This computer could not save the settings.' };
    }
    try { if (typeof Bills !== 'undefined' && Bills && typeof Bills.warn === 'function') Bills.warn(); } catch { }
    return { ok: true, chats: savedList.length };
  }

  const payload = () => (typeof backupText === 'function' ? backupText() : exportText());
  async function run(force) {
    if (busy || set.autoBackup === false) return;
    if (!force && set.bkDay === day()) return;
    busy = true;
    try {
      const r = await Act.kit.call('backup', { data: payload() });
      if (!r.ok) throw Error(await r.text() || 'no answer');
      const j = await r.json();
      set.bkDay = day(); set.bkAt = j.time || Date.now(); saveSet();
      note('Last automatic backup: ' + when(set.bkAt) + '.');
    } catch (e) { note('Automatic backup did not run. ' + (e.message || '')); }
    finally { busy = false; }
  }
  async function restoreLatest() {
    try {
      const r = await Act.kit.call('backuplist', {});
      if (!r.ok) throw Error(await r.text() || 'no answer');
      const list = await r.json();
      if (!Array.isArray(list) || !list.length) return toast('There is no automatic backup yet.');
      const got = await Act.kit.call('backupread', { name: list[0].name });
      if (!got.ok) throw Error(await got.text() || 'no answer');
      const d = await got.json();
      await restoreFromFile({ target: { files: [new File([JSON.stringify(d)], 'backup.json', { type: 'application/json' })], value: '' } });
    } catch (e) { toast(e.message || 'Could not restore the automatic backup'); }
  }
  function begin() {
    const c = $('autoBk'); if (!c) return;
    c.checked = set.autoBackup !== false;
    c.onchange = () => { set.autoBackup = c.checked; saveSet(); if (c.checked) run(true); else note('Automatic backup is off.'); };
    $('loadBk').onclick = restoreLatest;
    if (set.bkAt) note('Last automatic backup: ' + when(set.bkAt) + '.');
    run(false); setInterval(() => run(false), 36e5);
  }
  return { begin, run, restoreLatest, exportData, exportText, validate, mergeSettings, restore, cleanConnector };
})();
