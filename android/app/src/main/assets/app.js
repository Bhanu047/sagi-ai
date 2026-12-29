'use strict';
const $ = i => document.getElementById(i), mk = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const newId = () => Date.now().toString(36) + Math.floor(Math.random() * 45e3 + 1e3).toString(36);

// ---- what the phone itself can do. The answers come back through `nat`.
const Phone = (() => {
  const wait = new Map(), on = {}; let k = 0;
  window.nat = (ev, id, v) => { const w = wait.get(id); if (ev === 'piece') w?.piece?.(v); else if (ev === 'ok' || ev === 'no') { wait.delete(id); ev === 'ok' ? w?.ok(v) : w?.no(Error(v)); } else on[ev]?.(v, id); };
  const go = (f, piece) => new Promise((ok, no) => { const id = ++k; wait.set(id, { ok, no, piece }); f(id); });
  return { on, get: u => go(i => N.get(i, u)), post: (u, b, h, t) => go(i => N.post(i, u, JSON.stringify(b), JSON.stringify(h), t)), think: (head, rest, piece) => go(i => N.think(i, head, rest), piece), listen: (l, quiet, long) => go(i => N.listen(i, l, quiet, long)), say: (t, v) => go(i => N.say(i, t, v)), doctor: (h, p) => go(i => N.doctor(i, h, p)), count: s => N.count(s), backup: t => go(i => N.backup(i, t)), restore: () => go(i => N.restore(i)) };
})();

// ---- everything the owner has on this phone
const S = (() => {
  const read = (n, d) => { try { return JSON.parse(N.load(n)) ?? d; } catch { return d; } };
  const set = Object.assign({ name: '', town: '', notes: [], speak: false, language: 'en-IN', voice: '', pc: '', key: '', usePc: false, synced: [], lastSync: 0, dropped: {}, tasks: [], hey: false }, read('settings', {})); let chats = read('chats', []); if (!Array.isArray(chats)) chats = [];
  // A damaged file must never stop the app.
  for (const k of ['notes', 'synced', 'tasks']) if (!Array.isArray(set[k])) set[k] = []; set.tasks = set.tasks.filter(t => t && typeof t.text === 'string'); for (const k of ['dropped', 'keys', 'status', 'order']) if (set[k] != null && typeof set[k] !== 'object' || k === 'dropped' && !set[k]) set[k] = k === 'dropped' ? {} : undefined; for (const k of ['name', 'town', 'voice', 'pc', 'key', 'language']) if (typeof set[k] !== 'string') set[k] = k === 'language' ? 'en-IN' : ''; if (set.rest != null && typeof set.rest !== 'number') delete set.rest;
  const save = () => N.save('settings', JSON.stringify(set)), keep = () => N.save('chats', JSON.stringify(chats));
  const open = () => set.tasks.filter(t => !t.done).sort((a, b) => (a.due || 9e15) - (b.due || 9e15)), ring = () => N.ring(JSON.stringify(open().filter(t => t.due > Date.now()).slice(0, 60)));
  return {
    set, save, open, ring, get chats() { return chats; },
    put(c) { const d = set.dropped[c.id]; if (d) { if (c.t <= d) return; delete set.dropped[c.id]; save(); } chats = [c, ...chats.filter(x => x.id !== c.id)].sort((a, b) => b.t - a.t); keep(); },
    // A deleted chat is remembered by its number, so that the computer deletes it too and does not send it back.
    drop(id) { chats = chats.filter(c => c.id !== id); set.dropped = Object.fromEntries([...Object.entries(set.dropped), [id, Date.now()]].slice(-300)); keep(); save(); },
    lose(ids) { if (chats.some(c => ids.has(c.id))) { chats = chats.filter(c => !ids.has(c.id)); keep(); return true; } },
    add(text, d) { set.tasks.push({ id: 'f' + newId(), text: text.slice(0, 200), due: d ? +d : 0, done: false }); save(); ring(); if (d) N.mayNotify(); },
    done(id, v) { const t = set.tasks.find(t => t.id === id); if (t) { t.done = v; save(); ring(); } },
    del(id) { set.tasks = set.tasks.filter(t => t.id !== id); save(); ring(); },
    listText: () => open().map(t => '- ' + t.text + (t.due ? ', ' + When.nice(t.due) : '')).join('\n'),
  };
})();

// ---- the connection to Sagi on the computer: the same code as the phone page, an address and a secret key
const Link = (() => {
  let busy = false, state = '', online = false;
  const AWAY = 'I cannot reach your computer. Is it on, with Sagi open, and on the same Wi-Fi?';
  function pair(s) { let u; try { u = new URL(s.trim()); } catch { return false; } const k = /^#k=([\w-]{16,40})$/.exec(u.hash)?.[1]; if (u.protocol !== 'http:' || !k || !/^(10|127|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(u.hostname)) return false; Object.assign(S.set, { pc: 'http://' + u.hostname + ':' + (u.port || 8766), key: k, synced: [], lastSync: 0 }); S.save(); return true; }
  const post = async (p, b, t) => { try { return JSON.parse(await Phone.post(S.set.pc + p, b, { Origin: S.set.pc, 'X-Sagi-Key': S.set.key }, t)); } catch (e) { throw Object.assign(Error(e.message === '403' ? 'This code does not work any more. Scan the new one in Sagi on your computer.' : AWAY), { away: e.message !== '403' }); } };
  async function ask(b, first = 30, show, stop) {
    const id = newId() + '0', t0 = Date.now(); let n = 0; await post('/p/send', { text: '', ...b, id }, 6000);
    for (;;) { const a = await post('/p/read', { id, n }, 32000); if (a.n > n) { n = a.n; show?.(a, id); } if (a.done) return a; if (!n && Date.now() - t0 > first * 1e3) throw Object.assign(Error(AWAY), { away: true }); if (stop?.()) throw Error('stopped'); }
  }
  // Both sides send what changed since the last time. The newer copy of a chat wins; what one side deleted is deleted on the other.
  async function sync() {
    if (!S.set.key || busy) return; busy = true; const s = S.set, start = Date.now(), here = new Set(s.tasks.map(t => t.id));
    try {
      const a = await ask({ kind: 'sync', text: JSON.stringify({ since: s.lastSync, dropped: Object.keys(s.dropped), chats: S.chats.filter(c => c.t > s.lastSync - 6e4).slice(0, 60).map(c => ({ id: c.id, title: c.title, t: c.t, m: c.m.slice(-60).map(m => ({ r: m.r, c: m.c, did: m.did || '' })) })), tasks: s.tasks.map(({ id, text, due, done }) => ({ id, text, due, done })), gone: s.synced.filter(i => !here.has(i)) }) }, 25), b = JSON.parse(a.text);
      for (const c of b.chats || []) if ((S.chats.find(x => x.id === c.id)?.t || 0) < c.t) S.put(c); const g = new Set(b.dropped || []); S.lose(g); if (g.has(chat.id)) fresh();
      const added = s.tasks.filter(t => !here.has(t.id)); s.tasks = [...b.tasks, ...added]; s.synced = b.tasks.map(t => t.id); s.lastSync = Math.min(start, b.now); S.save(); S.ring(); online = true; state = 'Synced ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      if (!job && S.chats.find(c => c.id === chat.id)) { chat = S.chats.find(c => c.id === chat.id); draw(); }
    } catch (e) { online = false; state = e.message; } finally { busy = false; sheet.again?.(); }
  }
  return { pair, ask, sync, get state() { return state; }, set state(v) { state = v; }, get online() { return online; }, forget() { Object.assign(S.set, { key: '', pc: '', usePc: false }); S.save(); online = false; state = ''; } };
})();

// ---- the look: the same as Sagi on the computer
const IC = { wave: 'M4 10v4M8 7v10M12 4v16M16 8v8M20 10v4', sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.400M18.4 5.6 17 7M7 17l-1.4 1.4', bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4', pen: 'M4 20l1-4L16.5 4.500a2 2 0 0 1 3 3L8 19z', news: 'M5 4h11v16H7a2 2 0 0 1-2-2zM16 9h3v9a2 2 0 0 1-2 2M8 8h5M8 12h5M8 16h3', user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4.5 20a7.5 7.5 0 0 1 15 0', pin: 'M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11M12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4', note: 'M6 4h12v16l-6-4-6 4z', ear: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v3', say: 'M4 10v4h3l5 4V6L7 10zM16 9a4 4 0 0 1 0 6M18.5 6.500a8 8 0 0 1 0 11', pc: 'M4 5h16v11H4zM9 20h6M12 16v4', chip: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4', look: 'M12 4a8 8 0 1 0 0 16zM12 4a8 8 0 0 1 0 16', plus: 'M12 5v14M5 12h14', find: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M15.5 15.5 20 20', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', share: 'M12 15V4M8 7l4-4 4 4M5 12v8h14v-8', bin: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', chat: 'M4 5h16v11H10l-5 4v-4H4z', clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M12 8v4l3 2' };
const icon = k => { const n = 'http://www.w3.org/2000/svg', s = document.createElementNS(n, 'svg'), p = document.createElementNS(n, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', IC[k]); s.append(p); return s; };
const logo = () => { const i = mk('img', 'logo'); i.src = 'sagi-logo.webp'; i.alt = 'Sagi'; return i; };
const dark = matchMedia('(prefers-color-scheme: dark)'), look = () => { const d = S.set.look ? S.set.look === 'dark' : dark.matches; document.documentElement.dataset.theme = d ? 'dark' : 'light'; N.bars(d); }; dark.onchange = look;

// ---- the conversation
let chat = blank(), job = null, talking = false, model = { ready: false }, dictating = false, speaking = 0;
function blank() { return { id: newId(), title: '', t: 0, m: [] }; }
const note = t => { $('note').textContent = t || ''; $('note').hidden = !t; };
const rich = s => { const f = document.createDocumentFragment(); s.replace(/^\s{0,3}#{1,6}\s+(.+)$/gm, '**$1**').replace(/^(\s*)[-*]\s+/gm, '$1\u2022 ').replace(/`([^`\n]+)`/g, '$1').split(/(\*\*[^*\n]+\*\*)/).forEach(p => f.append(/^\*\*[^*]+\*\*$/.test(p) ? mk('b', '', p.slice(2, -2)) : p)); return f; };
function getAI() {
  const d = mk('div', 'get'); d.append(mk('p', '', "Sagi's AI (Qwen) lives inside your phone. Download it once, on Wi-Fi: 1.3 GB. After that Sagi works without internet, and your chats stay here."));
  if (model.busy) { const p = mk('progress'); p.max = 1; p.value = model.part || 0; const b = mk('button', '', 'Pause'); b.onclick = () => N.pause(); d.append(p, mk('p', '', model.state + ' ' + Math.floor((model.part || 0) * 100) + '%'), b); }
  else { if (model.state) d.append(mk('p', '', model.state)); const b = mk('button', 'gold wide', model.part > 0 ? 'Go on' : "Download Sagi's AI"); b.onclick = () => N.download(); d.append(b); } return d;
}
function draw() {
  const m = $('m'); m.textContent = '';
  if (!chat.m.length) {
    const h = new Date().getHours(), d = mk('div', 'hi'); d.append(logo(), mk('h2', '', (h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening') + (S.set.name ? ', ' + S.set.name : '')));
    const n = S.open().find(t => t.due > Date.now()), l = S.open().length; if (l) { const b = mk('button', 'next'); b.append(icon('bell'), mk('span', '', n ? n.text + ', ' + When.nice(n.due) : l + (l > 1 ? ' things' : ' thing') + ' on your list')); b.onclick = () => sheet.open('list'); d.append(b); }
    if (!model.ready && !S.set.usePc) d.append(getAI()); else { const g = mk('div', 'cards'); for (const [k, t, s, f] of [['wave', 'Talk with Sagi', 'Just speak, like a phone call', () => talk()], ['bell', 'Remind me', 'At 5 to call Mom', () => put('Remind me ')], ['news', 'News today', 'The latest headlines', () => send('What is the news today?')], ['pen', 'Fix my message', 'Clear, friendly English', () => put('Fix the English in this message and keep it friendly: ')]]) { const b = mk('button', 'card'); b.append(icon(k), mk('b', '', t), mk('span', '', s)); b.onclick = f; g.append(b); } d.append(g); } m.append(d);
  }
  chat.m.forEach((x, i) => m.append(row(x, job?.id === chat.id && i === chat.m.length - 1))); m.scrollTop = 1e9; buttons();
}
const put = t => { $('t').value = t; $('t').focus(); size(); };
function row(x, live) {
  if (x.r === 'user') return mk('div', 'u', x.c); const a = mk('div', 'a'), d = mk('div', 'did', x.did || ''), c = mk('div', 'c'); d.hidden = !x.did; if (x.c) c.append(rich(x.c)); else if (live) c.append(mk('span', 'w', 'Thinking...')); a.append(d, c);
  if (!live && x.c) { const b = mk('div', 'do'), k = (t, i, f) => { const e = mk('button'); e.append(icon(i), t); e.onclick = f; b.append(e); }; k('Copy', 'copy', () => { N.copy(x.c); note('Copied'); setTimeout(note, 1500); }); k('Listen', 'say', () => speaking ? hush() : say(x.c)); k('Share', 'share', () => N.share(x.c)); a.append(b); } return a;
}
let drawn = 0; function live(c, did) { const x = job?.msg; if (!x) return; x.c = c; x.did = did; if (chat.id !== job.id || Date.now() - drawn < 80) return; drawn = Date.now(); const m = $('m'), low = m.scrollHeight - m.scrollTop - m.clientHeight < 90; m.lastChild?.replaceWith(row(x, true)); if (low) m.scrollTop = 1e9; if (talking) $('tSay').replaceChildren(rich(c)); }
function buttons() { $('bPc').hidden = !S.set.key; $('bPc').setAttribute('aria-pressed', !!S.set.usePc); $('bSend').disabled = !job && !$('t').value.trim(); $('bSend').setAttribute('aria-label', job ? 'Stop' : 'Send'); $('sendPath').setAttribute('d', job ? 'M7 7h10v10H7z' : 'M12 19V5M6 11l6-6 6 6'); }
function fresh() { stop(); chat = blank(); draw(); }
function stop() { hush(); if (job) { job.stopped = true; N.stop(); } }

async function send(said, spoken) {
  const t = said.trim(); if (!t || job) return; hush(); note(''); if (!chat.title) chat.title = t.replace(/\n/g, ' ').slice(0, 60);
  const c = chat; c.m.push({ r: 'user', c: t }); c.t = Date.now(); S.put(c); const before = c.m.slice(), msg = { r: 'assistant', c: '', did: '' }; c.m.push(msg); const j = job = { id: c.id, msg }; draw(); let out;
  const phone = () => { if (!model.ready) return { c: 'Please download the AI first, in the settings.' }; if (!model.awake) live('', 'Waking up...'); return Agent.answer(before, spoken, S, live); };
  try {
    const l = Agent.local(t, S); if (l) out = { c: l };
    else if (S.set.usePc && S.set.key) try { await Link.sync(); const a = await Link.ask({ text: t.slice(0, 8000), chat: c.id, make: true, title: c.title }, 90, (a, id) => { question(a.done ? null : a.ask, id); live(a.text, a.did); }, () => j.stopped); out = { c: a.text, did: a.did }; } catch (e) { if (!e.away || !model.ready) throw e; note('Your computer is not reachable, so your phone answers.'); out = await phone(); }
    else out = await phone();
  } catch (e) { out = j.stopped ? { c: msg.c, did: 'Stopped' } : { c: e.message === 'full' ? 'This chat is too long now. Please start a new one.' : e.message, did: '' }; }
  question(null); job = null; if (S.set.dropped[c.id]) return; Object.assign(msg, { c: out.c, did: j.stopped ? 'Stopped' : out.did || '' }); c.t = Date.now(); S.put(c); if (chat.id === c.id) { chat = c; draw(); }
  if ((spoken || S.set.speak) && !j.stopped) { const p = say(out.c); if (spoken) await p; } Link.sync();
}
const asked = $('ask'); function question(q, id) { asked.hidden = !q; if (!q) return; asked.dataset.q = q.q + ' ' + (q.rows || []).map(r => r.join(': ').slice(0, 400)).join('. '); $('aQ').textContent = q.q; $('aRows').textContent = (q.rows || []).map(r => r.join(': ')).join('\n'); $('aYes').textContent = q.yes || 'Yes'; const r = k => () => { asked.hidden = true; Link.ask({ kind: k, chat: id }).catch(() => {}); }; $('aYes').onclick = r('yes'); $('aNo').onclick = r('no'); }

// ---- voice
function say(s) { hush(); const k = ++say.n; speaking = k; const t = s.replace(/https?:\/\/\S+|[*_#`>]/g, ''), l = /[\u0c00-\u0c7f]/.test(t) ? 'te-IN' : /[\u0900-\u097f]/.test(t) ? 'hi-IN' : /[\u0b80-\u0bff]/.test(t) ? 'ta-IN' : 'en-US'; return Phone.say(t.replace(/\bSagi\b/g, 'Sah-ghee'), l === 'en-US' ? S.set.voice || l : l).catch(e => note(e.message)).finally(() => { if (speaking === k) speaking = 0; }); } say.n = 0;
function hush() { if (speaking) { speaking = 0; N.hush(); } }
Phone.on.words = v => { $('heard').textContent = v; if (talking) $('tMe').textContent = v; }; Phone.on.level = v => $('orb').style.setProperty('--v', v);
async function dictate() { if (dictating) return N.unlisten(); hush(); dictating = true; $('bMic').classList.add('on'); $('heard').textContent = 'Listening...'; $('heard').hidden = false; try { const s = await Phone.listen(S.set.language, 2000, true); if (s) { $('t').value = ($('t').value ? $('t').value + ' ' : '') + s; size(); } } catch (e) { note(e.message); } dictating = false; $('bMic').classList.remove('on'); $('heard').hidden = true; buttons(); }
const BYE = /^(ok(ay)?[, ]+|thank(s| you)[, ]+)*(good ?)?(bye|by|buy|stop|goodbye)( bye)?[, ]*(s[ao]\w{0,3}g\w{0,3})?[.! ]*$/i;
const YES = /^(?:(?:yes|yeah|yep|yup|ya|ok|okay|sure|fine|right|correct|confirm|perfect|alright|go ahead|do it|(?:save|send|add|open|delete|move|read|play|search|look)(?: (?:it|that|this|now))*|please|thank you|thanks|sagi|and|just|now|uh|um|avunu|sare|haan?|\u0c05\u0c35\u0c41\u0c28\u0c41|\u0c38\u0c30\u0c47|\u0939\u093e\u0901|\u0939\u093e\u0902)(?=$|\s) ?)+$/, NO = /^(?:uh |um |oh )*(?:no|nope|nah|don\'?t|do not|cancel|stop|never mind|not now|leave it|vaddu|nahi|nahin|\u0c35\u0c26\u0c4d\u0c26\u0c41|\u0928\u0939\u0940\u0902)\b/;
const decide = s => { const t = s.toLowerCase().replace(/\u2019/g, "'").replace(/[.,!?;:\u0964-]+/g, ' ').replace(/\s+/g, ' ').trim(); if (!t || t.split(' ').length > 12) return null; if (NO.test(t)) return false; return YES.test(t) && !/^(?:please|thank you|thanks|sagi|and|just|now|uh|um| )+$/.test(t) ? true : null; };
// The computer wants a Yes while the owner is talking: Sagi asks aloud and listens for the answer.
async function askAloud(until) {
  let over = false; until.finally(() => { over = true; }); let last = '';
  while (talking && !over) {
    if (asked.hidden || asked.dataset.q === last) { await new Promise(r => setTimeout(r, 200)); continue; } const q = last = asked.dataset.q, here = () => talking && !over && !asked.hidden && asked.dataset.q === q;
    $('tState').textContent = 'Yes or no?'; await say(q + '. Yes or no?'); for (let i = 0; i < 5 && here(); i++) { let s = ''; try { s = await Phone.listen(S.set.language, 1200, false); } catch { break; } if (!here()) break; const d = decide(s); if (d != null) $(d ? 'aYes' : 'aNo').click(); else if (s) await say('Please say yes or no.'); }
  }
}
async function talk(first) {
  if (talking) return; stop(); talking = true; $('talk').hidden = false; $('tMe').textContent = ''; $('tSay').textContent = ''; N.awake(true); let quiet = 0; const st = (s, b) => { $('tState').textContent = s; $('tMid').textContent = b; $('tMid').hidden = !b; };
  while (talking) {
    st('Listening', 'Done talking'); let s = typeof first === 'string' ? first : ''; first = null; if (!s) try { s = await Phone.listen(S.set.language, 1400, false); } catch (e) { note(e.message); break; } $('orb').style.setProperty('--v', 0); if (!talking) break; if (!s) { if (++quiet > 1) break; continue; } quiet = 0; $('tMe').textContent = s; $('tSay').textContent = '';
    if (BYE.test(s)) { st('Goodbye', ''); await say('Bye' + (S.set.name ? ' ' + S.set.name : '') + '. Talk to you soon.'); break; }
    st('Thinking', 'Interrupt'); const p = send(s, true); askAloud(p); const w = setInterval(() => { if (speaking) { $('tState').textContent = 'Speaking'; $('tSay').replaceChildren(rich(chat.m.at(-1)?.c || '')); } }, 200); await p; clearInterval(w);
  } endTalk();
}
function endTalk() { if (!talking) return; talking = false; $('talk').hidden = true; N.unlisten(); N.awake(false); stop(); }

// ---- chats, to-do list, settings
const sheet = { name: '', again: null, open(n) { this.name = n; $('sTitle').textContent = { chats: 'Chats', list: 'To-do and reminders', settings: 'Settings' }[n]; PAGES[n](); $('sheet').hidden = false; $('s').scrollTop = 0; }, close() { eye.stop(); $('sheet').hidden = true; this.name = ''; this.again = null; S.save(); if (!job) draw(); } };
const tile = (k, ...l) => { const r = mk('div', 'line'), i = mk('i'); i.append(icon(k)); r.append(i, ...l); return r; }, empty = (k, t, s) => { const d = mk('div', 'none'); d.append(icon(k), mk('b', '', t), mk('span', '', s)); return d; };
const input = (ph, v, f, type) => { const e = mk('input'); e.placeholder = ph; e.value = v || ''; e.setAttribute('aria-label', ph); if (type) e.type = type; if (f) e.oninput = () => f(e.value); return e; }, box = (...l) => { const b = mk('div', 'box'); b.append(...l); return b; }, link = (t, f, c) => { const b = mk('button', 'line ' + (c || 'go'), t); b.onclick = f; return b; };
const PAGES = {
  chats() {
    const s = $('s'), l = mk('div', 'box'), q = input('Search chats', '', () => rows()); s.replaceChildren(box(tile('find', q)), mk('p'), l);
    const rows = () => { const f = q.value.trim().toLowerCase(); l.textContent = ''; for (const c of S.chats) { if (f && !(c.title + '\n' + c.m.map(m => m.c).join('\n')).toLowerCase().includes(f)) continue; const r = mk('div', 'line'), o = mk('button', 'line'), t = mk('span', '', c.title), x = mk('button', 'x'); x.append(icon('bin')); t.append(mk('small', '', new Date(c.t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))); o.append(t); o.onclick = () => { stop(); chat = c; sheet.close(); }; x.onclick = () => { S.drop(c.id); if (chat.id === c.id) fresh(); rows(); Link.sync(); }; x.setAttribute('aria-label', 'Delete ' + c.title); r.append(o, x); l.append(r); } l.classList.toggle('bare', !l.children.length); if (!l.children.length) l.append(f ? empty('find', 'No chats found', 'Try another word') : empty('chat', 'No chats yet', 'What you ask Sagi is kept here, on your phone')); }; rows(); sheet.again = rows;
  },
  list() {
    const s = $('s'), t = input('What do you need to do?'), d = input('When (you can leave this empty)', '', null, 'datetime-local'), l = mk('div', 'box'), add = link('Add', () => { if (!t.value.trim()) return; const w = d.value ? new Date(d.value) : null; if (w && w <= new Date()) return note2('That time has already passed.'); S.add(t.value.trim(), w); t.value = d.value = ''; rows(); Link.sync(); }), n = mk('p'), note2 = x => { n.textContent = x; };
    const rows = () => { l.textContent = ''; for (const k of [...S.open(), ...S.set.tasks.filter(k => k.done).slice(-10).reverse()]) { const r = mk('div', 'line'), c = mk('input'), b = mk('span', k.done ? 'dn' : '', k.text), x = mk('button', 'x'); x.append(icon('bin')); x.setAttribute('aria-label', 'Delete ' + k.text); c.type = 'checkbox'; c.checked = k.done; c.setAttribute('aria-label', 'Done: ' + k.text); c.onchange = () => { S.done(k.id, c.checked); rows(); Link.sync(); }; if (k.due) b.append(mk('small', !k.done && k.due < Date.now() ? 'late' : '', When.nice(k.due))); x.onclick = () => { S.del(k.id); rows(); Link.sync(); }; r.append(c, b, x); l.append(r); } l.classList.toggle('bare', !l.children.length); if (!l.children.length) l.append(empty('bell', 'Nothing to do', 'Say "Remind me at 5 to call Mom"')); }; rows(); sheet.again = rows;
    add.className = 'gold wide'; s.replaceChildren(box(tile('plus', t), tile('clock', d)), add, n, l);
  },
  settings() {
    const s = $('s'), h = t => mk('h3', '', t), p = t => mk('p', '', t), pick = (l, v, f, name) => { const e = mk('select'); e.setAttribute('aria-label', name); for (const [k, t] of l) { const o = mk('option', '', t); o.value = k; e.append(o); } e.value = v; e.onchange = () => { f(e.value); S.save(); }; return e; }, set = S.set;
    const named = (t, e) => { const d = mk('label', 'named', t); d.append(e); return d; }, notes = mk('div', 'box'), draw1 = () => { notes.textContent = ''; for (const n of set.notes) { const r = mk('div', 'line'), x = mk('button', 'x'); x.append(icon('bin')); x.setAttribute('aria-label', 'Delete'); x.onclick = () => { set.notes = set.notes.filter(k => k !== n); S.save(); draw1(); }; r.append(mk('span', '', n), x); notes.append(r); } const i = input('Example: I like short answers'); i.onchange = () => { const v = i.value.trim(); if (v && !set.notes.includes(v)) set.notes.push(v); S.save(); draw1(); }; notes.append(tile('note', i)); }; draw1();
    let voices = []; try { voices = JSON.parse(N.voices()); } catch { } const pc = mk('div'), ai = mk('div'), live = () => {
      if (!pc.contains(document.activeElement) || document.activeElement.tagName !== 'INPUT') { if (set.key) { const r = tile('pc'), t = mk('span', '', Link.online ? 'Connected' : 'Not reachable now'); if (Link.state) t.append(mk('small', '', Link.state)); r.append(t); pc.replaceChildren(box(r, link('Sync now', () => Link.sync()), link('Disconnect', () => { Link.forget(); live(); }, 'x')), p('Chats, to-do list and reminders are the same on both. They sync when both are on.')); } else if (!eye.on) { const i = input('Or paste the address here'); i.onchange = () => got(i.value); pc.replaceChildren(box(link('Scan the code on my computer', () => eye.start(pc, got)), tile('pc', i)), p('On your computer, open Sagi, then "Sagi on my phone", and press Turn on.')); } }
      ai.replaceChildren(model.ready ? box((() => { const r = tile('chip'), t = mk('span', '', 'Qwen 3.5, ready'); if (model.speed) t.append(mk('small', '', 'Last answer: started in ' + model.first.toFixed(1) + ' s, ' + Math.round(model.speed) + ' words a second')); r.append(t); return r; })()) : getAI()); };
    const got = v => { if (Link.pair(v)) { Link.state = 'Connecting...'; Link.sync(); } else Link.state = ''; live(); if (!set.key) pc.append(p('That is not a code from Sagi.')); }; live(); sheet.again = live;
    const aloud = mk('label', 'line'), c = mk('input'); c.type = 'checkbox'; c.checked = set.speak; c.onchange = () => { set.speak = c.checked; S.save(); }; { const i = mk('i'); i.append(icon('wave')); aloud.append(i, mk('span', '', 'Read every answer aloud'), c); }
    const sw = (k, t, on, f) => { const l = mk('label', 'line'), c = mk('input'), i = mk('i'); c.type = 'checkbox'; c.checked = on; c.onchange = () => f(c.checked); i.append(icon(k)); l.append(i, mk('span', '', t), c); return l; }, hey = sw('ear', 'Listen for "Hey Sagi"', !!set.hey, v => Panel.hey(v)), moves = sw('look', 'Move and flip, also in battery saver', !set.calm, v => { set.calm = !v; S.save(); document.documentElement.classList.toggle('moves', v); });
    s.replaceChildren(h('You'), box(tile('user', input('What should Sagi call you?', set.name, v => { set.name = v.trim(); })), tile('pin', input('Your town, for the weather', set.town, v => { set.town = v.trim(); }))), h('What Sagi remembers'), notes, p('Do not save passwords here.'), h('Voice'), box(tile('ear', named('You speak', pick([['en-IN', 'English (India)'], ['en-US', 'English (US)'], ['te-IN', 'Telugu'], ['hi-IN', 'Hindi'], ['ta-IN', 'Tamil'], ['es-US', 'Spanish']], set.language, v => { set.language = v; }, 'Language you speak'))), tile('say', named('Voice', pick([['', 'Best on this phone'], ...voices.map(v => [v.id, v.name])], set.voice, v => { set.voice = v; say('Hello, I am Sagi.'); }, 'Voice'))), aloud, hey), p('"Hey Sagi" works while Sagi is on the screen. The sound stays on this phone.'), p('For more voices, open the phone settings and search for "Text-to-speech".'), h('Look'), box(tile('look', named('Colors', pick([['', 'Same as phone'], ['light', 'Light'], ['dark', 'Dark']], set.look || '', v => { set.look = v; look(); }, 'Colors'))), moves), h('On my desk'), box(link('Lock the keys while I am away' + (set.pin ? ': on' : ''), () => { sheet.close(); Panel.pin(); }), sw('cup', 'Remind me to stand up and drink water', set.care !== false, v => { set.care = v; S.save(); }), link('My week', () => { sheet.close(); Panel.week(); }), link('Save a backup', () => { sheet.close(); Panel.backup(); }), link('Bring back a backup', () => { sheet.close(); Panel.restore(); })), p('The backup goes to Downloads. It has your keys, looks and lists, but no chats, no PIN and no connection to your computer.'), h('Sagi on my computer'), pc, h('AI'), ai, p('Sagi AI ' + N.version() + ' was created by Bhanu Vejendla. Free and open source.'));
  },
};
// The camera looks for the code of Sagi on the computer. The pictures stay in the phone.
const eye = { on: false, stop() { this.on = false; this.s?.getTracks().forEach(t => t.stop()); this.s = null; }, async start(at, found) {
  if (this.on) return; this.on = true; const v = mk('video'); v.autoplay = v.muted = v.playsInline = true; at.replaceChildren(v, link('Stop', () => { this.stop(); sheet.again(); })); try { this.s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } }); } catch { this.stop(); sheet.again(); at.append(mk('p', '', 'Please allow the camera for Sagi, or paste the address.')); return; }
  v.srcObject = this.s; const c = mk('canvas'), g = c.getContext('2d', { willReadFrequently: true }); while (this.on) { await new Promise(r => setTimeout(r, 250)); if (!v.videoWidth) continue; const k = Math.min(1, 800 / Math.max(v.videoWidth, v.videoHeight)); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); g.drawImage(v, 0, 0, c.width, c.height); const p = g.getImageData(0, 0, c.width, c.height).data; let y = ''; for (let i = 0; i < p.length; i += 4) y += String.fromCharCode(p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11); const t = N.qr(btoa(y), c.width, c.height); if (t) { this.stop(); found(t); return; } } } };

// ---- start
Phone.on.model = v => { const was = model.ready; model = JSON.parse(v); if (sheet.name === 'settings') sheet.again?.(); else if (!sheet.name && !chat.m.length && !S.set.usePc) draw(); if (model.ready && !was) warm(); };
Phone.on.wake = v => { if (v === 'talk') talk(); Link.sync(); if (!job && !chat.m.length) draw(); if (model.ready) warm(); };
Phone.on.back = () => { if (!asked.hidden) return; if (talking) endTalk(); else if (sheet.name) sheet.close(); else if (chat.m.length) fresh(); else N.leave(); };
const warm = () => { if (!job) N.warm(Agent.system(S.set)); }, size = () => { const t = $('t'); t.style.height = 'auto'; t.style.height = Math.min(140, t.scrollHeight) + 'px'; buttons(); };
$('f').onsubmit = e => { e.preventDefault(); if (job) return stop(); const t = $('t').value; $('t').value = ''; size(); $('t').blur(); send(t); }; $('t').oninput = size;
$('bNew').onclick = fresh; $('bChats').onclick = () => sheet.open('chats'); $('bList').onclick = () => sheet.open('list'); $('bSet').onclick = () => sheet.open('settings'); $('bDone').onclick = () => sheet.close(); $('note').onclick = () => note('');
$('bPc').onclick = () => { S.set.usePc = !S.set.usePc; S.save(); buttons(); note(S.set.usePc ? 'Your computer answers now, with its bigger AI.' : 'Your phone answers now. It works without internet.'); if (!chat.m.length) draw(); };
$('bMic').onclick = dictate; $('bTalk').onclick = () => talk(); $('tEnd').onclick = endTalk; $('tMid').onclick = () => { if (speaking) hush(); else if (job) stop(); else N.unlisten(); };
document.documentElement.classList.toggle('moves', !S.set.calm); look(); model = JSON.parse(N.model()); draw(); S.ring(); N.started();
