'use strict';
// Sagi Sync: private sync between your own computers.
// The file is locked on this computer with your passphrase before it leaves. Sagi never stores the passphrase.
// A sync folder inside iCloud Drive, Google Drive or Dropbox moves the locked file; export and import work anywhere.
const Sync = (() => {
  const MARK = 'sagi-sync', ENVELOPE = 'sync', V = 1, FOLDER = 'SagiSync', FILE = 'sagi-sync.enc';
  const ITER = 600000;
  const FIELDS = ['name', 'town', 'custom', 'notes', 'projects', 'tasks', 'skills', 'automations', 'connectors', 'track', 'daily', 'bills', 'apps', 'routines'];
  const LISTS = ['projects', 'tasks', 'daily', 'skills', 'automations', 'bills', 'apps', 'connectors'];
  const MAPS = ['sleep', 'reflect', 'gym', 'meals', 'water', 'ring'];
  const HELPER_MSG = 'Sync needs Sagi\'s desktop helper on Mac or Linux. You can still export and import the encrypted file on any computer.';

  const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  const settings = () => { try { return typeof set !== 'undefined' ? set : null; } catch { return null; } };
  const save = () => { try { if (typeof saveSet === 'function') return saveSet() !== false; if (typeof put === 'function' && settings()) return put('settings', settings()) !== false; } catch { } return true; };
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

  // ---- what is safe to sync. Never secrets, email passwords, lock codes, phone pairing or this computer's settings.
  function cleanConnector(c) {
    if (!isObj(c)) return c;
    const o = clone(c);
    delete o.headers; delete o.env;
    return o;
  }
  function cleanList(key, list) {
    if (!Array.isArray(list)) return [];
    const out = list.filter(isObj).map(clone);
    return key === 'connectors' ? out.map(cleanConnector) : out;
  }
  function localChats() {
    let list = [];
    try {
      if (typeof chats === 'function') list = chats() || [];
      else if (typeof localStorage !== 'undefined' && typeof get === 'function') {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('sagi.chat.')) { const c = get(k.slice(5)); if (c && Array.isArray(c.m)) list.push(c); }
        }
      }
    } catch { list = []; }
    return list.filter(c => isObj(c) && c.id != null && Array.isArray(c.m)).map(clone);
  }
  function collect() {
    const s = settings() || {}, out = {};
    for (const k of FIELDS) {
      if (s[k] === undefined) continue;
      if (k === 'notes') out.notes = Array.isArray(s.notes) ? s.notes.filter(n => typeof n === 'string') : [];
      else if (LISTS.includes(k)) out[k] = cleanList(k, s[k]);
      else if (k === 'routines') out.routines = Array.isArray(s.routines) ? clone(s.routines) : [];
      else if (k === 'track') out.track = isObj(s.track) ? clone(s.track) : {};
      else if (k === 'name' || k === 'town' || k === 'custom') out[k] = typeof s[k] === 'string' ? s[k] : '';
      else out[k] = clone(s[k]);
    }
    return {
      sagi: MARK, v: V, at: Date.now(), device: deviceId(),
      settings: out, chats: localChats(), dropped: isObj(s.dropped) ? clone(s.dropped) : {}
    };
  }
  function counts(doc) {
    const s = doc && doc.settings || {}, n = k => Array.isArray(s[k]) ? s[k].length : 0;
    return { notes: Array.isArray(s.notes) ? s.notes.length : 0, chats: Array.isArray(doc?.chats) ? doc.chats.length : 0, tasks: n('tasks'), skills: n('skills'), automations: n('automations') };
  }

  // ---- merge: keep the newer thing when there is a choice; never throw away data that only one computer has
  function mergeList(a, b) {
    const out = [], at = new Map();
    for (const it of Array.isArray(a) ? a : []) {
      if (!isObj(it)) continue;
      if (it.id != null) at.set(String(it.id), out.length);
      out.push(clone(it));
    }
    for (const it of Array.isArray(b) ? b : []) {
      if (!isObj(it)) continue;
      if (it.id == null) {
        const text = JSON.stringify(it);
        if (!out.some(x => JSON.stringify(x) === text)) out.push(clone(it));
        continue;
      }
      const k = String(it.id);
      if (!at.has(k)) { at.set(k, out.length); out.push(clone(it)); continue; }
      const i = at.get(k), cu = +out[i].updatedAt || 0, ru = +it.updatedAt || 0;
      if (ru > cu) out[i] = clone(it);
    }
    return out;
  }
  function mergeRoutines(a, b) {
    const out = [], at = new Map();
    for (const it of Array.isArray(a) ? a : []) {
      if (!isObj(it)) continue;
      if (it.id != null) at.set(String(it.id), out.length);
      out.push(clone(it));
    }
    for (const it of Array.isArray(b) ? b : []) {
      if (!isObj(it)) continue;
      if (it.id == null) {
        const text = JSON.stringify(it);
        if (!out.some(x => JSON.stringify(x) === text)) out.push(clone(it));
        continue;
      }
      const k = String(it.id);
      if (!at.has(k)) { at.set(k, out.length); out.push(clone(it)); continue; }
      const i = at.get(k), cur = out[i], newer = (+it.updatedAt || 0) > (+cur.updatedAt || 0) ? it : cur, older = newer === it ? cur : it;
      const m = { ...clone(older), ...clone(newer) };
      if (isObj(cur.log) || isObj(it.log)) m.log = { ...(isObj(older.log) ? older.log : {}), ...(isObj(newer.log) ? newer.log : {}) };
      out[i] = m;
    }
    return out;
  }
  // The time of a tracker day: the entry's own updatedAt (sleep entries, ring days, reflect),
  // or the day stamp in track.updated for maps that hold plain lists or numbers (gym, meals, water).
  function dayTime(track, kind, day) {
    if (!isObj(track)) return 0;
    const entry = isObj(track[kind]) ? track[kind][day] : undefined;
    const stamps = isObj(track.updated) && isObj(track.updated[kind]) ? track.updated[kind] : {};
    return Math.max(+((isObj(entry) && entry.updatedAt) || 0), +((isObj(entry) && entry.t) || 0), +(stamps[day] || 0));
  }
  function mergeTrackDay(kind, av, bv, at, bt) {
    if (kind === 'reflect' && isObj(av) && isObj(bv)) {
      // The newer check-in wins, but a field that only the older side has is kept.
      const newer = bt > at ? bv : av, older = bt > at ? av : bv;
      const m = { ...clone(older), ...clone(newer), updatedAt: Math.max(at, bt) };
      if (newer.t || older.t) m.t = Math.max(+newer.t || 0, +older.t || 0);
      return m;
    }
    return bt > at ? clone(bv) : clone(av);
  }
  function mergeTrack(a, b) {
    const A = isObj(a) ? clone(a) : {}, B = isObj(b) ? clone(b) : {};
    if (Array.isArray(A.routines) || Array.isArray(B.routines)) A.routines = mergeRoutines(A.routines, B.routines);
    for (const k of MAPS) {
      const aDays = isObj(a && a[k]) ? a[k] : {}, bDays = isObj(B[k]) ? B[k] : {};
      const aStamps = isObj(a && a.updated && a.updated[k]) ? a.updated[k] : {}, bStamps = isObj(B.updated && B.updated[k]) ? B.updated[k] : {};
      const days = new Set([...Object.keys(aDays), ...Object.keys(bDays), ...Object.keys(aStamps), ...Object.keys(bStamps)]);
      if (!days.size) continue;
      if (!isObj(A[k])) A[k] = {};
      for (const day of days) {
        const hasA = Object.prototype.hasOwnProperty.call(aDays, day), hasB = Object.prototype.hasOwnProperty.call(bDays, day);
        const at = dayTime(a, k, day), bt = dayTime(b, k, day);
        if (hasA && hasB) A[k][day] = mergeTrackDay(k, aDays[day], bDays[day], at, bt);
        // A newer delete stamp on the other computer removes the day; a newer local delete stamp keeps it removed.
        else if (hasA && !hasB) { if (bt > at) delete A[k][day]; }
        else if (!hasA && hasB) { if (!(at > 0 && at >= bt)) A[k][day] = clone(bDays[day]); }
      }
    }
    if (isObj(B.updated)) {
      if (!isObj(A.updated)) A.updated = {};
      for (const [kind, days] of Object.entries(B.updated)) {
        if (!isObj(days)) continue;
        if (!isObj(A.updated[kind])) A.updated[kind] = {};
        for (const [day, ts] of Object.entries(days)) A.updated[kind][day] = Math.max(+A.updated[kind][day] || 0, +ts || 0);
      }
    }
    if (isObj(B.goals)) {
      if (!isObj(A.goals)) A.goals = {};
      for (const [k, v] of Object.entries(B.goals)) if (A.goals[k] === undefined) A.goals[k] = clone(v);
    }
    for (const k of Object.keys(B)) if (!(k in A)) A[k] = clone(B[k]);
    return A;
  }
  // name, town and custom instructions: use the side that changed from the last synced value.
  // If both changed, or there is no saved base value, the edit on this computer stays.
  function mergeScalar(lv, rv, base, hasBase) {
    const l = String(lv ?? ''), r = String(rv ?? '');
    if (l === r) return l;
    if (hasBase) {
      const b = String(base ?? '');
      const lc = l !== b, rc = r !== b;
      if (lc && !rc) return l;
      if (rc && !lc) return r;
    } else {
      if (!l && r) return r;
      if (!r) return l;
    }
    return l;
  }
  function mergeChats(a, b, dropped) {
    const map = new Map(), order = [];
    for (const c of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
      if (!isObj(c) || c.id == null || !Array.isArray(c.m)) continue;
      const id = String(c.id), prev = map.get(id);
      if (!prev) { map.set(id, clone(c)); order.push(id); }
      else if ((+c.t || 0) > (+prev.t || 0)) map.set(id, clone(c));
    }
    return order.map(id => map.get(id)).filter(c => !(c && dropped[c.id] != null && +dropped[c.id] >= (+c.t || 0)));
  }
  function merge(local, remote, base = null) {
    if (!isObj(local) || local.sagi !== MARK) throw Error('That is not a Sagi sync file.');
    if (!isObj(remote) || remote.sagi !== MARK || remote.v !== V || !isObj(remote.settings)) throw Error('That is not a Sagi sync file.');
    const L = isObj(local.settings) ? local.settings : {}, R = remote.settings, S = {};
    for (const k of FIELDS) {
      const lv = L[k], rv = R[k];
      if (k === 'notes') {
        const seen = new Set(), list = [];
        for (const n of [...(Array.isArray(lv) ? lv : []), ...(Array.isArray(rv) ? rv : [])]) {
          if (typeof n !== 'string') continue;
          const key = n.toLowerCase();
          if (!seen.has(key)) { seen.add(key); list.push(n); }
        }
        if (lv !== undefined || rv !== undefined) S.notes = list;
      } else if (LISTS.includes(k)) {
        if (lv !== undefined || rv !== undefined) S[k] = cleanList(k, mergeList(lv, rv));
      } else if (k === 'routines') {
        if (lv !== undefined || rv !== undefined) S.routines = mergeRoutines(lv, rv);
      } else if (k === 'track') {
        if (lv !== undefined || rv !== undefined) S.track = mergeTrack(lv, rv);
      } else if (k === 'name' || k === 'town' || k === 'custom') {
        if (lv !== undefined || rv !== undefined) {
          const has = isObj(base) && Object.prototype.hasOwnProperty.call(base, k);
          S[k] = mergeScalar(lv, rv, has ? base[k] : '', has);
        }
      } else if (lv !== undefined) S[k] = clone(lv);
      else if (rv !== undefined) S[k] = clone(rv);
    }
    const dropped = { ...(isObj(remote.dropped) ? clone(remote.dropped) : {}) };
    for (const [id, t] of Object.entries(isObj(local.dropped) ? local.dropped : {})) dropped[id] = Math.max(+dropped[id] || 0, +t || 0);
    return {
      sagi: MARK, v: V, at: Math.max(+local.at || 0, +remote.at || 0), device: local.device || remote.device || '',
      settings: S, chats: mergeChats(local.chats, remote.chats, dropped), dropped
    };
  }
  function apply(doc) {
    if (!isObj(doc) || doc.sagi !== MARK || doc.v !== V || !isObj(doc.settings)) throw Error('That is not a Sagi sync file.');
    const s = settings();
    if (s) {
      for (const k of FIELDS) if (doc.settings[k] !== undefined) {
        if (k === 'connectors') {
          // Connector headers and env values stay on this computer. Never import or overwrite them from a sync file.
          const old = new Map((Array.isArray(s.connectors) ? s.connectors : []).filter(c => isObj(c) && c.id != null).map(c => [String(c.id), c]));
          s.connectors = cleanList(k, doc.settings[k]).map(c => {
            const prev = old.get(String(c.id));
            // Keep local secrets only when the connector still points to the same place.
            const sameArgs = JSON.stringify(prev && prev.args || []) === JSON.stringify(c.args || []);
            if (prev && prev.kind === c.kind && prev.url === c.url && prev.command === c.command && sameArgs) {
              if (isObj(prev.headers)) c.headers = clone(prev.headers);
              if (isObj(prev.env)) c.env = clone(prev.env);
            }
            return c;
          });
        }
        else if (k === 'notes') s.notes = doc.settings[k].filter(n => typeof n === 'string');
        else s[k] = clone(doc.settings[k]);
      }
      if (isObj(doc.dropped)) s.dropped = clone(doc.dropped);
      noteScalars(s);
    }
    const kept = new Set();
    let chatFailed = false;
    for (const c of Array.isArray(doc.chats) ? doc.chats : []) {
      if (!isObj(c) || c.id == null || !Array.isArray(c.m)) continue;
      kept.add(String(c.id));
      try {
        if (typeof saveChat === 'function') { if (saveChat(clone(c)) === false) chatFailed = true; }
        else if (typeof put === 'function') { if (put('chat.' + c.id, clone(c)) === false) chatFailed = true; }
      } catch { chatFailed = true; }
    }
    // Chats deleted on another computer stay deleted.
    const dropped = isObj(doc.dropped) ? doc.dropped : {};
    for (const [id, t] of Object.entries(dropped)) {
      if (kept.has(id)) continue;
      try {
        if (typeof get === 'function' && typeof localStorage !== 'undefined') {
          const c = get('chat.' + id);
          if (isObj(c) && +t >= (+c.t || 0)) localStorage.removeItem('sagi.chat.' + id);
        }
      } catch { }
    }
    if (!save() || chatFailed) throw Error('Sagi could not save the synced changes on this computer.');
    if (typeof Sync.after === 'function') { try { Sync.after(doc); } catch { } }
    const run = (name, fn) => { try { if (fn) fn(); } catch { } };
    run('draw', typeof draw === 'function' ? draw : null);
    run('list', typeof list === 'function' ? list : null);
    run('track', typeof Track !== 'undefined' && Track && typeof Track.dash === 'function' ? Track.dash : null);
    run('skills', typeof Skills !== 'undefined' && Skills && typeof Skills.registerAll === 'function' ? Skills.registerAll : null);
    run('connectors', typeof Connectors !== 'undefined' && Connectors && typeof Connectors.reload === 'function' ? Connectors.reload : null);
    return doc;
  }

  // ---- lock and unlock the file with the owner's passphrase
  const encoder = new TextEncoder(), decoder = new TextDecoder();
  const b64 = bytes => { const a = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes); let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = text => { const s = atob(String(text || '')); const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; };
  function checkPass(pass) {
    const p = String(pass ?? '');
    if (p.length < 8) throw Error('Use at least 8 letters or digits for your sync passphrase.');
    if (p.length > 400) throw Error('Keep the sync passphrase under 400 letters.');
    return p;
  }
  const secure = () => { try { return !!(globalThis.crypto && globalThis.crypto.subtle); } catch { return false; } };
  async function derive(pass, salt, iter) {
    if (!secure()) throw Error('Private sync needs a secure page. Open Sagi at localhost or https.');
    const c = globalThis.crypto;
    const base = await c.subtle.importKey('raw', encoder.encode(pass), 'PBKDF2', false, ['deriveKey']);
    return c.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function encryptDoc(doc, pass, iter = ITER) {
    if (!isObj(doc) || doc.sagi !== MARK) throw Error('There is nothing to lock yet.');
    const p = checkPass(pass), c = globalThis.crypto, salt = c.getRandomValues(new Uint8Array(16)), iv = c.getRandomValues(new Uint8Array(12));
    const key = await derive(p, salt, iter);
    const ct = await c.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(JSON.stringify(doc)));
    return JSON.stringify({ sagi: ENVELOPE, v: V, kdf: 'PBKDF2-SHA256', iter, salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(ct)) });
  }
  async function decryptDoc(text, pass) {
    let env;
    try { env = JSON.parse(String(text || '')); } catch { throw Error('That is not a Sagi sync file.'); }
    if (!isObj(env) || env.sagi !== ENVELOPE || env.v !== V || env.kdf !== 'PBKDF2-SHA256' || !(env.iter > 0 && env.iter <= 2000000) || typeof env.salt !== 'string' || typeof env.iv !== 'string' || typeof env.data !== 'string') throw Error('That is not a Sagi sync file.');
    const p = String(pass ?? '');
    if (!p) throw Error('Type your sync passphrase.');
    try {
      const salt = unb64(env.salt), iv = unb64(env.iv), data = unb64(env.data);
      const key = await derive(p, salt, +env.iter);
      const plain = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
      const doc = JSON.parse(decoder.decode(plain));
      if (!isObj(doc) || doc.sagi !== MARK || doc.v !== V || !isObj(doc.settings)) throw Error('bad');
      return doc;
    } catch { throw Error('That passphrase is wrong, or the file is damaged.'); }
  }
  async function exportText(pass) { return encryptDoc(collect(), pass); }
  async function importText(pass, text) {
    const remote = await decryptDoc(text, pass);
    const merged = merge(collect(), remote, ensureSync().scalars || null);
    apply(merged);
    return { ok: true, merged: true };
  }

  // ---- moving the locked file through Sagi's desktop helper and a folder in the cloud drive on this computer
  function ensureSync() {
    const s = settings();
    if (!s) return {};
    let fresh = false;
    if (!isObj(s.sync)) { s.sync = {}; fresh = true; }
    if (!s.sync.folder) { s.sync.folder = FOLDER; fresh = true; }
    if (!s.sync.device) { s.sync.device = 'dv_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36); fresh = true; }
    if (fresh) save();
    return s.sync;
  }
  // Remember the last synced name, town and custom instructions on this computer only.
  function noteScalars(src = settings()) {
    if (!src) return;
    const sy = ensureSync();
    sy.scalars = { name: typeof src.name === 'string' ? src.name : '', town: typeof src.town === 'string' ? src.town : '', custom: typeof src.custom === 'string' ? src.custom : '' };
    save();
  }
  function deviceId() { const sy = ensureSync(); return sy.device || ''; }
  function safeFolder(raw) {
    let f = String(raw ?? FOLDER).trim().replace(/\\/g, '/');
    const parts = f.split('/').filter(x => x && x !== '.');
    if (!f || f.startsWith('/') || parts.length !== f.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean).length || parts.some(x => x === '..') || !parts.length) throw Error('Use a folder inside your home folder, like SagiSync.');
    return parts.join('/');
  }
  const helperMissing = () => Error(HELPER_MSG);
  async function helper(op, body, signal) {
    let kit = null;
    try { kit = typeof Act !== 'undefined' && Act && Act.kit ? Act.kit : null; } catch { kit = null; }
    if (!kit || typeof kit.call !== 'function') throw helperMissing();
    try {
      const r = await kit.call(op, body, signal);
      return await r.text();
    } catch (e) {
      if (e && e.name === 'AbortError') throw e;
      const m = String(e && e.message || '');
      if (/helper is not running|not installed|failed to fetch|networkerror|load failed|unsupported method|does not know how to do that|<!doctype|<html|404/i.test(m)) throw helperMissing();
      throw e;
    }
  }
  // The helper now returns the locked text with its hash: {"data":"...","rev":"..."}.
  // Older helpers return just the text; then there is no revision check.
  function parseRemote(raw) {
    const text = String(raw ?? '').trim();
    if (!text) return { text: '', rev: '' };
    try {
      const o = JSON.parse(text);
      if (isObj(o) && typeof o.data === 'string' && typeof o.rev === 'string') return { text: o.data, rev: o.rev };
    } catch { }
    return { text, rev: null };
  }
  const conflict = e => /sync changed/i.test(String(e && e.message || e || ''));
  async function syncNow(passphrase, signal) {
    checkPass(passphrase);
    const sy = ensureSync(), folder = safeFolder(sy.folder);
    const local = collect(), base = isObj(sy.scalars) ? sy.scalars : null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const remote = parseRemote(await helper('sync_read', { folder }, signal));
      let merged = local, pulled = false;
      if (remote.text) {
        const doc = await decryptDoc(remote.text, passphrase);
        merged = merge(local, doc, base);
        pulled = true;
      }
      const locked = await encryptDoc(merged, passphrase);
      const body = { folder, data: locked };
      if (remote.rev !== null) body.ifRev = remote.rev;
      try { await helper('sync_write', body, signal); }
      catch (e) { if (attempt === 0 && conflict(e)) continue; throw e; }
      if (pulled) apply(merged);
      else noteScalars(merged.settings || settings());
      return { ok: true, pulled, merged: pulled, pushed: true, folder, counts: counts(merged) };
    }
  }
  function begin() { ensureSync(); }

  // ---- the Sync tab
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const sayToast = t => { try { if (typeof toast === 'function') toast(t); } catch { } };
  function panel(root) {
    if (!root) return;
    root.textContent = '';
    const sy = ensureSync(), wrap = mk('div', 'eco-panel'), status = mk('p', 'hint eco-status');
    status.setAttribute('role', 'status');
    wrap.append(mk('p', 'hint', 'Sync your notes, tasks, chats, trackers, skills, automations and connectors with your other computers. The file is locked with your passphrase on this computer before it moves. Sagi never stores your passphrase.'));

    const f1 = mk('label', 'f', 'Sync passphrase');
    const pass = mk('input'); pass.type = 'password'; pass.autocomplete = 'new-password'; pass.placeholder = 'At least 8 letters or digits'; pass.setAttribute('aria-label', 'Sync passphrase');
    f1.append(pass);
    const f2 = mk('label', 'f', 'Sync folder');
    const folder = mk('input'); folder.type = 'text'; folder.value = sy.folder || FOLDER; folder.autocomplete = 'off'; folder.placeholder = FOLDER; folder.setAttribute('aria-label', 'Sync folder');
    f2.append(folder);
    const fh = mk('p', 'hint', 'A folder inside your home folder. Put it in iCloud Drive, Google Drive or Dropbox to move the locked file between your computers. On another computer, use the same folder and passphrase.');
    folder.onchange = () => { sy.folder = folder.value.trim() || FOLDER; save(); };

    const row = mk('div', 'bk eco-row'), now = mk('button', '', 'Sync now'), exp = mk('button', 'quiet', 'Export encrypted file'), imp = mk('button', 'quiet', 'Import encrypted file'), file = mk('input');
    now.type = 'button'; exp.type = 'button'; imp.type = 'button';
    file.type = 'file'; file.accept = '.json,.enc,.sagi,application/json'; file.hidden = true;
    row.append(now, exp, imp, file);
    const safe = mk('p', 'hint eco-note', 'Keep this passphrase safe. Sagi cannot recover it. To sync without the desktop helper, export the locked file here and import it on the other computer.');
    const dev = mk('p', 'hint eco-note', 'This computer: ');
    dev.append(mk('code', '', sy.device || deviceId()));
    wrap.append(f1, f2, fh, row, status, safe, dev);
    root.append(wrap);

    const setErr = msg => { status.className = msg ? 'err eco-status' : 'hint eco-status'; status.textContent = msg || ''; };
    const busy = on => { now.disabled = exp.disabled = imp.disabled = !!on; pass.disabled = folder.disabled = !!on; };
    const needPass = () => { const p = pass.value; if (p.length < 8) { setErr('Use at least 8 letters or digits for your sync passphrase.'); pass.focus(); return null; } return p; };

    now.onclick = async () => {
      const p = needPass(); if (!p) return;
      busy(true); setErr(''); status.className = 'hint eco-status'; status.textContent = 'Syncing...';
      try {
        sy.folder = folder.value.trim() || FOLDER; save();
        const r = await syncNow(p);
        const c = r.counts || {};
        status.className = 'hint eco-status';
        status.textContent = 'Synced. ' + (c.notes || 0) + ' notes, ' + (c.chats || 0) + ' chats, ' + (c.tasks || 0) + ' tasks and ' + (c.automations || 0) + ' automations are in your folder now.';
        sayToast(r.pulled ? 'Sync finished. Changes from your other computer are here.' : 'Sync finished. Your other computers can pick up this copy.');
      } catch (e) { setErr(e && e.message || 'Sync did not finish.'); }
      busy(false);
    };
    exp.onclick = async () => {
      const p = needPass(); if (!p) return;
      busy(true); setErr(''); status.className = 'hint eco-status'; status.textContent = 'Locking your data...';
      try {
        const text = await exportText(p);
        const url = URL.createObjectURL(new Blob([text], { type: 'application/json' })), a = mk('a');
        a.href = url; a.download = 'sagi-sync-' + new Date().toISOString().slice(0, 10) + '.sagi.json'; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        status.className = 'hint eco-status'; status.textContent = 'Encrypted file saved. Move it to your other computer, then use Import there with the same passphrase.';
        sayToast('Encrypted sync file saved.');
      } catch (e) { setErr(e && e.message || 'The file was not saved.'); }
      busy(false);
    };
    imp.onclick = () => { if (file.disabled) return; file.value = ''; file.click(); };
    file.onchange = async () => {
      const f = file.files && file.files[0]; if (!f) return;
      const p = needPass(); if (!p) return;
      busy(true); setErr(''); status.className = 'hint eco-status'; status.textContent = 'Reading and merging...';
      try {
        const r = await importText(p, await f.text());
        status.className = 'hint eco-status'; status.textContent = 'Imported and merged. Your notes, chats, tasks and skills now include the file.';
        sayToast(r && r.ok ? 'Sync file imported.' : 'Nothing was imported.');
      } catch (e) { setErr(e && e.message || 'That file was not imported.'); }
      busy(false);
    };
  }

  const api = { collect, merge, apply, exportText, importText, syncNow, encrypt: encryptDoc, decrypt: decryptDoc, deviceId, begin, panel, counts, WHITELIST: FIELDS.slice() };
  api.after = null;
  return api;
})();
