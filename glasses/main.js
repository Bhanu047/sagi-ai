// Sagi on the Even G2 glasses. The page comes from Sagi on the computer and runs in the Even app on the phone.
// The glasses hear the owner, the computer turns that into words and answers, and the answer is shown in the glasses.
import { waitForEvenAppBridge, AudioInputSource, OsEventTypeList as Ev, StartUpPageCreateResult } from '@evenrealities/even_hub_sdk';

const $ = i => document.getElementById(i), key = new URLSearchParams(location.search).get('k') || '', nap = ms => new Promise(r => setTimeout(r, ms));
const newId = () => Date.now().toString(36) + Math.floor(Math.random() * 45e3 + 1e3).toString(36) + '0', bytes = new TextEncoder();
let glass, state = 'start', chat = '', pages = [''], at = 0, asked = null, turn = 0, sound = [], size = 0, loud = 0, quiet = 0, floor = 0;

// ---- the computer
async function post(p, b, wait) { const c = new AbortController(), t = setTimeout(() => c.abort(), wait); try { const r = await fetch(p, { method: 'POST', headers: { 'X-Sagi-Key': key }, body: JSON.stringify(b), signal: c.signal }); if (r.status === 403) throw Error('This code is old. Scan the new one in Sagi on your computer.'); if (!r.ok) throw Error('Sagi could not answer now.'); return await r.json(); } catch (e) { throw e.name === 'AbortError' || e instanceof TypeError ? Error('I cannot reach your computer. Is Sagi open there, on the same Wi-Fi?') : e; } finally { clearTimeout(t); } }
async function ask(b, show, mine = turn, first = 90) { const id = newId(), t0 = Date.now(); let n = 0; await post('/p/send', { text: '', ...b, id }, 15000); for (;;) { const a = await post('/p/read', { id, n }, 32000); if (mine !== turn) return null; if (a.n > n) { n = a.n; show?.(a, id); } if (a.done) return a; if (!n && Date.now() - t0 > first * 1e3) throw Error('Sagi on your computer does not answer. Is it open?'); } }

// ---- the glasses: a small line at the top, and the text below
const box = (id, name, x, y, w, h, content, more) => ({ containerID: id, containerName: name, xPosition: x, yPosition: y, width: w, height: h, content, isEventCapture: 0, ...more });
const page = (top, text) => ({ containerTotalNum: 2, textObject: [box(1, 'top', 0, 0, 576, 38, top, { textColor: 2, paddingLength: 4 }), box(2, 'main', 0, 40, 576, 248, text, { textColor: 4, paddingLength: 4, isEventCapture: 1 })], menuObject: { menuItems: [{ itemName: 'New chat', itemID: 1 }, { itemName: 'My list', itemID: 2 }, { itemName: 'Close Sagi', itemID: 3 }] } });
const shown = ['', '']; let busy = false;
// Only the newest text matters, and the glasses take one change at a time.
async function show(top, text) { want = [top, text]; $('s').textContent = top; $('t').textContent = text; if (busy) return; busy = true; try { while (want) { const w = want; want = null; for (let i = 0; i < 2; i++) if (w[i] !== shown[i]) { shown[i] = w[i]; await glass?.textContainerUpgrade({ containerID: i + 1, containerName: i ? 'main' : 'top', content: w[i] || ' ' }); } await nap(120); } } finally { busy = false; } } let want = null;
const plain = s => s.replace(/```\w*/g, '').replace(/^#{1,6}\s+/gm, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/^\s*[-*]\s+/gm, '- ').replace(/\[([^\]]+)\]\(https?:[^)]+\)/g, '$1').replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').replace(/\n{3,}/g, '\n\n').trim();
// About eight lines fit. Letters of other languages need more bytes, and the glasses take 999 at most.
function split(s) { const out = []; let p = '', lines = 0; const put = () => { if (p.trim()) out.push(p.trim()); p = ''; lines = 0; }; for (const w of plain(s).split(/(\s+)/)) { const l = (w.match(/\n/g) || []).length; if (p.length + w.length > 330 || lines + l > 7 || bytes.encode(p + w).length > 900) put(); p += w; lines += l; } put(); return out.length ? out : ['']; }
const go = () => show(pages.length > 1 ? `Sagi  ${at + 1} of ${pages.length}  swipe to read, tap to talk` : 'Sagi  tap to talk', pages[at]);
const home = () => { state = 'idle'; pages = ['Tap once and speak.\nTap twice to close.\n\nHold for new chat and your list.']; at = 0; go(); };

// ---- listening. The sound goes to the computer only between the tap and the end of the sentence.
async function listen() {
  turn++; state = 'listen'; sound = []; size = 0; loud = quiet = 0; floor = 0; show('Listening...  tap when done', '');
  const ok = await glass.audioControl(true, AudioInputSource.Glasses).catch(() => false); if (!ok) { state = 'idle'; pages = ['The microphone of the glasses did not start. Tap to try again.']; at = 0; go(); }
}
function heard(pcm) {
  if (state !== 'listen') return; const b = pcm instanceof Uint8Array ? pcm : Uint8Array.from(pcm); sound.push(b.slice()); size += b.length; const v = new DataView(b.buffer, b.byteOffset, b.byteLength & ~1); let e = 0; for (let i = 0; i + 1 < b.length; i += 2) { const x = v.getInt16(i, true) / 32768; e += x * x; }
  const s = Math.sqrt(e / Math.max(1, b.length / 2)), ms = b.length / 32; floor = floor ? Math.min(floor * 1.002, Math.max(s, .0004)) : Math.max(s, .0004); if (s > Math.max(.006, floor * 3)) { loud += ms; quiet = 0; } else quiet += ms;
  if (loud > 250 && quiet > 1300 || size > 16e3 * 2 * 25) done(); else if (loud <= 250 && size > 16e3 * 2 * 9) { stopMic(); home(); }
}
const stopMic = () => { state = 'work'; glass.audioControl(false).catch(() => {}); };
async function done() {
  if (state !== 'listen') return; stopMic(); const mine = ++turn, all = new Uint8Array(size); let k = 0; for (const b of sound) { all.set(b, k); k += b.length; } sound = [];
  if (all.length < 8000) return home(); show('One moment...', ''); let s = ''; for (let i = 0; i < all.length; i += 8190) s += btoa(String.fromCharCode(...all.subarray(i, i + 8190)));
  try { const a = await ask({ kind: 'hear', text: s }, null, mine, 60); if (!a) return; const said = JSON.parse(a.text)?.said || ''; if (!said) { state = 'idle'; pages = ['I did not hear that. Tap and try again.']; at = 0; return go(); } await answer(said, mine); } catch (e) { if (mine === turn) { state = 'idle'; pages = split(e.message); at = 0; go(); } }
}
async function answer(text, mine = ++turn) {
  state = 'work'; show('You: ' + text.slice(0, 60), 'Thinking...');
  try {
    const a = await ask({ text, chat: chat || undefined, fresh: !chat }, (a, id) => { if (a.chat) chat = a.chat; asked = a.done ? null : a.ask && { ...a.ask, id }; if (asked) { const q = asked; state = 'ask'; show('Tap: ' + q.yes + '   Tap twice: No', plain(q.q + '\n' + (q.rows || []).map(r => r.join(': ')).join('\n')).slice(0, 330)); } else if (!a.done) { state = 'work'; const p = split(a.text); show('Sagi', a.text ? p[p.length - 1] : a.did || 'Thinking...'); } }, mine);
    if (!a) return; asked = null; state = 'idle'; pages = split(a.text || a.did || 'Done.'); at = 0; go();
  } catch (e) { if (mine === turn) { asked = null; state = 'idle'; pages = split(e.message); at = 0; go(); } }
}
const reply = yes => { const q = asked; if (!q) return; asked = null; state = 'work'; show('Sagi', 'One moment...'); post('/p/send', { id: newId(), kind: yes ? 'yes' : 'no', text: '', chat: q.id }, 15000).catch(() => {}); };
const close = () => { turn++; if (state === 'listen') stopMic(); glass.shutDownPageContainer(0); };

function event(e) {
  if (e.audioEvent) return heard(e.audioEvent.audioPcm); if (e.menuItemClickEvent) { const i = e.menuItemClickEvent.itemID; turn++; if (state === 'listen') stopMic(); if (i === 1) { chat = ''; home(); } else if (i === 2) answer('What is on my list?'); else close(); return; }
  const t = e.textEvent?.eventType ?? e.sysEvent?.eventType ?? (e.sysEvent || e.textEvent ? Ev.CLICK_EVENT : null);
  if (t === Ev.SCROLL_BOTTOM_EVENT && state === 'idle' && at < pages.length - 1) { at++; go(); } else if (t === Ev.SCROLL_TOP_EVENT && state === 'idle' && at > 0) { at--; go(); }
  else if (t === Ev.CLICK_EVENT) { if (state === 'ask') reply(true); else if (state === 'listen') { if (loud > 100) done(); else { stopMic(); home(); } } else if (state === 'idle') listen(); }
  else if (t === Ev.DOUBLE_CLICK_EVENT) { if (state === 'ask') reply(false); else if (state === 'work') { turn++; home(); } else close(); }
}

(async () => {
  if (!key) { $('s').textContent = 'Open "Sagi on my phone" on your computer and scan the code for glasses.'; return; }
  $('s').textContent = 'Waiting for the glasses...'; glass = await waitForEvenAppBridge(); const r = await glass.createStartUpPageContainer(page('Sagi', 'Good to see you.')); if (r !== StartUpPageCreateResult.success) { $('s').textContent = 'The glasses did not answer. Put them on and open this again.'; return; }
  shown[0] = 'Sagi'; shown[1] = 'Good to see you.'; glass.onEvenHubEvent(event); state = 'idle'; await nap(500); listen();
})().catch(e => { $('s').textContent = e.message; });
$('go').onsubmit = e => { e.preventDefault(); const t = $('in').value.trim(); if (!t || !glass) return; $('in').value = ''; if (state === 'listen') stopMic(); answer(t); };
