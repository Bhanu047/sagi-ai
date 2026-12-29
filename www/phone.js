'use strict';
// Sagi on the phone. The phone talks to this computer over the home Wi-Fi, and this page answers with the same AI, chats and tools.
const Phone = (() => {
  // ---- a QR code, version 4 with low error correction: room for 78 letters
  function qr(s) {
    const N = 33, d = [...new TextEncoder().encode(s)]; if (d.length > 78) throw Error('too long'); const bits = []; const add = (v, n) => { while (n--) bits.push(v >> n & 1); };
    add(4, 4); add(d.length, 8); d.forEach(b => add(b, 8)); add(0, Math.min(4, 640 - bits.length)); while (bits.length % 8) bits.push(0); const w = []; for (let i = 0; i < bits.length; i += 8) w.push(parseInt(bits.slice(i, i + 8).join(''), 2)); for (let p = 0xEC; w.length < 80; p ^= 0xEC ^ 0x11) w.push(p);
    const E = [], L = []; let x = 1; for (let i = 0; i < 255; i++) { E[i] = x; L[x] = i; x <<= 1; if (x & 256) x ^= 0x11D; } const mul = (a, b) => a && b ? E[(L[a] + L[b]) % 255] : 0;
    let g = [1]; for (let i = 0; i < 20; i++) { const n = Array(g.length + 1).fill(0); g.forEach((c, k) => { n[k] ^= c; n[k + 1] ^= mul(c, E[i]); }); g = n; } const r = [...w, ...Array(20).fill(0)]; for (let i = 0; i < 80; i++) { const f = r[i]; if (f) g.forEach((c, k) => { r[i + k] ^= mul(c, f); }); } const all = [...w, ...r.slice(80)];
    const m = Array.from({ length: N }, () => Array(N).fill(0)), u = Array.from({ length: N }, () => Array(N).fill(false)), put = (y, x, v) => { m[y][x] = v ? 1 : 0; u[y][x] = true; };
    for (const [a, b] of [[0, 0], [0, N - 7], [N - 7, 0]]) for (let y = -1; y < 8; y++) for (let x = -1; x < 8; x++) if (a + y >= 0 && a + y < N && b + x >= 0 && b + x < N) put(a + y, b + x, y >= 0 && y < 7 && x >= 0 && x < 7 && (y % 6 === 0 || x % 6 === 0 || y > 1 && y < 5 && x > 1 && x < 5));
    for (let y = -2; y < 3; y++) for (let x = -2; x < 3; x++) put(26 + y, 26 + x, Math.max(Math.abs(y), Math.abs(x)) !== 1); for (let i = 8; i < N - 8; i++) { put(6, i, i % 2 === 0); put(i, 6, i % 2 === 0); }
    let f = 1 << 3; let c = f << 10; for (let i = 14; i >= 10; i--) if (c >> i & 1) c ^= 0x537 << i - 10; const F = (f << 10 | c) ^ 0x5412, bit = i => F >> i & 1; // low correction, mask 0
    for (let i = 0; i < 6; i++) put(i, 8, bit(i)); put(7, 8, bit(6)); put(8, 8, bit(7)); put(8, 7, bit(8)); for (let i = 9; i < 15; i++) put(8, 14 - i, bit(i)); for (let i = 0; i < 8; i++) put(8, N - 1 - i, bit(i)); for (let i = 8; i < 15; i++) put(N - 15 + i, 8, bit(i)); put(N - 8, 8, 1);
    let k = 0; for (let r = N - 1; r > 0; r -= 2) { if (r === 6) r = 5; for (let v = 0; v < N; v++) for (let j = 0; j < 2; j++) { const x = r - j, y = (r + 1 & 2) === 0 ? N - 1 - v : v; if (!u[y][x]) { m[y][x] = (k < 800 ? all[k >> 3] >> 7 - (k & 7) & 1 : 0) ^ ((x + y) % 2 === 0 ? 1 : 0); k++; } } } return m;
  }
  function picture(s) { const m = qr(s), c = document.createElement('canvas'), k = 7, q = 4; c.width = c.height = (33 + 2 * q) * k; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#10132e'; m.forEach((r, y) => r.forEach((v, x) => { if (v) g.fillRect((x + q) * k, (y + q) * k, k, k); })); return c; }
  const post = (p, b) => fetch(p, { method: 'POST', body: JSON.stringify(b || {}) }), key = () => { const b = crypto.getRandomValues(new Uint8Array(16)); return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, ''); };
  let timer = null, busy1 = false, where = [], away = [], port = 8766; const line = [];
  async function turn(on) {
    const r = await post('/phone', on ? { on: true, key: set.phone, awake: !!set.phoneAwake } : { on: false }); if (!r.ok) throw Error(await r.text()); const o = await r.json(); where = o.addresses || []; port = o.port || 8766; away = o.away || []; clearInterval(timer); timer = on ? setInterval(next, 700) : null; if (on) Life.tray(true); show();
  }
  function show() {
    const on = !!timer; $('phoneOff').hidden = on; $('phoneOn').hidden = !on; if (!on) return; const code = (a, g2) => { const c = picture('http://' + a + ':' + port + (g2 ? '/g2?k=' : '/#k=') + set.phone); c.setAttribute('role', 'img'); c.setAttribute('aria-label', g2 ? 'Code for your glasses' : 'Code to scan with your phone'); return c; };
    $('awayQr').replaceChildren(...(away.length ? [code(away[0])] : [])); $('awayYes').hidden = !away.length; $('awayNo').hidden = !!away.length; const b = $('phoneQr'); b.textContent = ''; if (!where.length) { b.append(el('p', 'err', 'This computer is not on Wi-Fi or a home network now.')); return; }
    b.append(code(where[0])); $('g2Qr').replaceChildren(code(where[0], true));
  }
  // The glasses send sound (16000 numbers a second). Sagi's own ears turn it into words, and the sound is not kept.
  async function hear(b64) {
    const s = atob(b64), n = s.length & ~1, b = new Uint8Array(44 + n), v = new DataView(b.buffer), t = (o, x) => { for (let i = 0; i < 4; i++) b[o + i] = x.charCodeAt(i); };
    t(0, 'RIFF'); v.setUint32(4, 36 + n, true); t(8, 'WAVE'); t(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); t(36, 'data'); v.setUint32(40, n, true); for (let i = 0; i < n; i++) b[44 + i] = s.charCodeAt(i);
    const x = (await stt(b)).replace(/\[[^\]]*\]|\([^)]*\)/g, '').trim(); return Act.heard(x).replace(/^(?:hey|hi|ok|okay)[ ,]+sagi[ ,.!]+/i, '');
  }
  let chat = null; const waits = new Map();
  // The phone asks for the list of chats, or for one of them, so both show the same.
  // A key of the phone goes straight to what it does: no chat, no AI, and no waiting for another answer.
  // Null: this is not such a simple thing, and the phone asks in the usual way.
  async function act(text) {
    const q = Quick.direct(text), open = /^(?:open|start|launch) (?:the |my )?([^.\/]{2,40})$/i.exec(text.trim()); if (!q && open) return { did: 'Opened ' + (await Act.kit.json('app', { name: open[1] })).name + '.' }; if (!q) return null;
    const name = q.name || 'control_pc'; if (!/^(?:control_pc|open_app|open_website|open_settings|meeting_key|type_text)$/.test(name) || !Act.T[name]) return null;
    const p = await Act.T[name].plan(q.args || {}, { text, signal: new AbortController().signal, paint() {}, m: {}, auto: true }); if (!p.quiet && !(p.web || p.safe)) return null; await p.run({}, new AbortController().signal); return { did: name !== 'meeting_key' && q.reply || (typeof p.done === 'function' ? p.done({}) : p.done) || 'Done.' };
  }
  function look(m) {
    if (m.kind === 'hear') { hear(m.text).catch(() => '').then(said => post('/phone/out', { id: m.id, text: JSON.stringify({ said }), done: true })).catch(() => {}); return; }
    if (m.kind === 'front') { Act.kit.json('desk').catch(() => Act.kit.json('meeting', { kind: 'front' })).catch(() => ({ app: '' })).then(o => post('/phone/out', { id: m.id, text: JSON.stringify({ ...o, app: o.app || '' }), done: true })).catch(() => {}); return; }
    if (m.kind === 'do') { act(String(m.text).slice(0, 300)).catch(e => ({ error: e.message })).then(o => post('/phone/out', { id: m.id, text: JSON.stringify(o), done: true })).catch(() => {}); return; }
    const more = { press: 20, apps: 1, icons: 4000, launch: 300 }; if (Object.hasOwn(more, m.kind)) { Act.kit.json(m.kind === 'press' ? 'deckkey' : m.kind, { name: String(m.text).slice(0, more[m.kind]) }).catch(e => ({ error: e.message })).then(o => post('/phone/out', { id: m.id, text: JSON.stringify(o), done: true })).catch(() => {}); return; }
    let o = null; if (m.kind === 'sync') { try { o = share(JSON.parse(m.text)); } catch { } } else if (m.kind === 'chats') o = chats().slice(0, 60).map(c => ({ id: c.id, title: String(c.title).slice(0, 80), t: c.t })); else if (m.kind === 'open') { const c = cur?.id === m.chat ? cur : chats().find(c => c.id === m.chat); if (c) o = { id: c.id, title: c.title, m: c.m.filter(x => x.c && !x.live).slice(-40).map(x => x.r === 'user' ? { u: x.c.slice(0, 6000) } : { a: x.c.slice(0, 12000), did: (x.acts || []).filter(e => e.line).map(e => e.line).join('\n'), done: true }) }; }
    post('/phone/out', { id: m.id, text: JSON.stringify(o), done: true }).catch(() => {});
  }
  // The iPhone app sends what changed there and gets what changed here. The newer copy of a chat wins. Checked off on one side is
  // checked off on both, and a task that one side deleted since the last time is deleted on the other.
  // A reminder that comes again, checked before it is kept.
  const rep = x => { if (!x || typeof x !== 'object') return null; const n = (v, a, b) => Number.isInteger(v) && v >= a && v <= b; if (n(x.every, 1, 1e6)) return { every: x.every, from: +x.from || Date.now() }; if (!n(x.h, 0, 23) || !n(x.mi, 0, 59)) return null; if (n(x.day, 1, 31)) return { h: x.h, mi: x.mi, day: x.day }; const d = Array.isArray(x.d) ? [...new Set(x.d.filter(v => n(v, 0, 6)))] : []; return d.length ? { h: x.h, mi: x.mi, d } : null; };
  function share(o) {
    const id = s => /^[A-Za-z0-9]{6,40}$/.test(s), text = (s, n) => String(s ?? '').slice(0, n), took = new Set(), lost = [];
    for (const c of (o.dropped || []).slice(0, 300)) if (id(c) && job?.chat.id !== c) { const old = get('chat.' + c); if (old) { lost.push(old); dropChat(c); if (cur?.id === c) fresh(); } }
    if (lost.length) toast(lost.length > 1 ? lost.length + ' chats deleted on your phone' : 'Deleted on your phone: ' + lost[0].title, 'Undo', () => { for (const c of lost) { delete set.dropped[c.id]; c.t = Date.now(); saveChat(c); } saveSet(); list(); });
    for (const c of (o.chats || []).slice(0, 80)) {
      if (!id(c.id) || !Array.isArray(c.m) || job?.chat.id === c.id || (set.dropped?.[c.id] || 0) >= c.t) continue; const old = cur?.id === c.id ? cur : get('chat.' + c.id); if (old && old.t >= c.t) continue; took.add(c.id);
      const l = c.m.slice(-60).map(x => ({ r: x.r === 'user' ? 'user' : 'assistant', c: text(x.c, 20000), ...(x.did ? { note: text(x.did, 500) } : {}) })).filter(x => x.c), mine = old ? old.m.filter(x => x.c) : [], same = mine.slice(-60).every((x, i) => l[i]?.c === x.c);
      const n = { ...(old || {}), id: c.id, title: text(c.title, 80) || 'From my phone', t: Math.min(+c.t || Date.now(), Date.now()), m: same && mine.length <= 60 ? [...mine, ...l.slice(mine.length)] : l }; if (old) Object.assign(old, n); saveChat(n);
    }
    const gone = new Set((o.gone || []).map(String)), had = new Set(set.synced || []), here = new Set(set.tasks.map(t => t.id)); let l = set.tasks.filter(t => !gone.has(t.id));
    for (const t of (o.tasks || []).slice(0, 500)) { if (!id(t.id) || had.has(t.id) && !here.has(t.id)) continue; const k = l.find(x => x.id === t.id); const p = rep(t.rep); if (k) k.done ||= !!t.done; else l.push({ id: t.id, text: text(t.text, 200), due: p ? More.again(p) : +t.due || 0, done: !!t.done, ...(p ? { rep: p } : {}) }); }
    More.tasks(l); set.synced = l.map(t => t.id); saveSet(); list(); if (took.has(cur?.id)) draw(); let size = 0;
    return { now: Date.now(), dropped: Object.keys(set.dropped || {}), tasks: l.map(({ id, text, due, done, rep }) => ({ id, text, due: due || 0, done: !!done, ...(rep ? { rep } : {}) })), chats: chats().filter(c => c.t > (+o.since || 0) - 6e4 && !took.has(c.id) && id(c.id)).slice(0, 60).map(c => ({ id: c.id, title: String(c.title).slice(0, 80), t: c.t, m: c.m.filter(x => x.c && !x.live).slice(-60).map(x => ({ r: x.r, c: x.c.slice(0, 20000), did: (x.acts || []).filter(e => e.line).map(e => e.line).join('\n') || (x.note && x.note !== 'signin' ? x.note : '') })) })).filter(c => (size += JSON.stringify(c).length) < 3e5) };
  }
  async function next() {
    let m; if (next.on) return; next.on = true; try { m = await (await post('/phone/next')).json(); } catch { } finally { next.on = false; }
    if (m?.id) { if (m.kind === 'yes' || m.kind === 'no') { waits.get(m.chat)?.(m.kind === 'yes'); post('/phone/out', { id: m.id, text: '{}', done: true }).catch(() => {}); } else if (m.kind) look(m); else line.push(m); } if (busy1 || job || conv || rec || !line.length) return; m = line.shift(); busy1 = true;
    let order = Promise.resolve(); const out = o => { const b = { id: m.id, chat: chat?.id || '', ...o }; return order = order.then(() => post('/phone/out', b)).catch(() => {}); }; // one after the other, so that the end always comes last
    let sent = 0, last = '';
    try {
      const old = m.chat && !m.fresh && (cur?.id === m.chat ? cur : chat?.id === m.chat ? chat : chats().find(c => c.id === m.chat)); if (old && !old.mode) { chat = old; if (chat.m.at(-1)?.r === 'user' && chat.m.at(-1).c === m.text) chat.m.pop(); } // the app has already sent this question with the chat
      else if (m.fresh || !chat || chat.m.length > 40 || Date.now() - chat.t > 432e5) chat = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: m.text.replace(/\s+/g, ' ').slice(0, 60), m: [], t: Date.now() };
      const say1 = a => { const t = (a.acts || []).filter(x => x.line).map(x => x.line).join('\n'), k = t + '\u0001' + a.c; if (Date.now() - sent < 350 || k === last) return; sent = Date.now(); last = k; out({ text: a.c, did: t || a.wait || '', done: false }); };
      // A Yes for simple things can be given on the phone itself.
      const ask = p => new Promise(ok => { waits.set(m.id, ok); setTimeout(() => ok(null), 12e4); last = ''; out({ text: chat.m.at(-1)?.c || '', did: '', ask: { q: p.ask, rows: [...p.rows.filter(Boolean).map(r => r.map(String)), ...(p.fields || []).map(([, l, v]) => [String(l), String(v).slice(0, 1500)])], yes: p.yes }, done: false }); }).then(y => { waits.delete(m.id); out({ text: '', did: 'One moment...', done: false }); return y ? Object.fromEntries((p.fields || []).map(([k, , v]) => [k, v])) : null; });
      // Sending and deleting: the card opens on the computer, in this chat, with a message on the desktop.
      const here = async (p, a) => { out({ text: '', did: 'Please press Yes on your computer: ' + p.ask, done: false }); if (cur?.id !== chat.id) { cur = chat; draw(); } document.querySelectorAll('dialog[open]').forEach(d => d.close()); window.chrome?.webview?.postMessage('front'); More.notify('Your phone asks: ' + p.ask); const c = new AbortController(), t = setTimeout(() => c.abort(), 12e4); try { return await Act.card(p, a, () => { const n = job?.node; if (n) fill(n, a); }, c.signal); } catch { return null; } finally { clearTimeout(t); } };
      const a = await send(m.text, false, { chat, local: true, ask, here, aloud: false, on: say1, note: '\n\nThis message comes from the owner\'s phone, at home. Keep the answer short, because the screen is small. You still work on the computer: opening apps or websites happens there, not on the phone.' });
      out({ text: a?.err ? a.err : a?.c || 'Sagi did not answer. Please try again.', did: (a?.acts || []).filter(x => x.line).map(x => x.line).join('\n'), done: true });
    } catch (e) { out({ text: 'Something went wrong: ' + e.message, done: true }); } finally { busy1 = false; }
  }
  function begin() {
    $('phoneAwake').checked = !!set.phoneAwake; $('phoneAwake').onchange = e => { set.phoneAwake = e.target.checked; saveSet(); turn(true).catch(x => toast(x.message)); };
    $('openPhone').onclick = () => { document.body.classList.remove('nav'); show(); $('pPhone').showModal(); }; $('closePhone').onclick = () => $('pPhone').close();
    $('phoneGo').onclick = async () => { set.phone ||= key(); set.phoneOn = true; saveSet(); try { await turn(true); } catch (e) { set.phoneOn = false; saveSet(); toast('That did not work: ' + e.message); } };
    $('phoneStop').onclick = async () => { set.phoneOn = false; saveSet(); await turn(false).catch(() => {}); toast('Your phone cannot reach Sagi now'); };
    $('awayLook').onclick = () => turn(true).then(() => { if (!away.length) toast('Tailscale is not on yet on this computer'); }, e => toast(e.message));
    $('phoneNew').onclick = async () => { set.phone = key(); saveSet(); await turn(true).catch(e => toast(e.message)); toast('New code. Phones with the old code are out'); };
    if (set.phoneOn && set.phone) turn(true).catch(() => {});
  }
  return { begin, qr, rep };
})();
