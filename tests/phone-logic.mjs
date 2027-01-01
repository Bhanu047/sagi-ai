// The iPhone uses the same instant answers as the computer: reminders that come again, alarms, the clock, sums, bills and the
// words of the translator. This puts them in one file for the phone, without the parts that need a page.
//   node tests/phone-logic.mjs > ios/Extra/speak/local.js
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../www/' + f, import.meta.url), 'utf8').replace(/^'use strict';/, '');
const more = read('more.js').replace(/\nAct\.begin\(\)[\s\S]*$/, '\n'), names = /const TONGUE=.*?TNAME=(\{[^}]*\})/.exec(read('app.js'))[1];
process.stdout.write(`'use strict';
const setTimeout = () => 0, clearTimeout = () => {}, setInterval = () => 0, element = { open: false, hidden: false, textContent: '', click() {}, append() {} }, set = { tasks: [], notes: [], bills: [], spent: [] };
const $ = () => element, el = () => element, saveSet = () => true, toast = () => {}, fetch = () => new Promise(() => {}), matchMedia = () => ({ matches: false }), document = { querySelectorAll: () => [], documentElement: { dataset: {}, classList: { toggle() {}, add() {}, remove() {} }, style: {} }, body: { classList: { toggle() {}, add() {}, remove() {} } } };
let conv = null, rec = null, cur = null, job = null, count = 0; const fid = () => 'b' + Date.now().toString(36) + (count++).toString(36) + 'phone';
const TNAME = Object.assign(${names}, { kn: 'Kannada', ml: 'Malayalam', bn: 'Bengali', gu: 'Gujarati', pa: 'Punjabi', mr: 'Marathi' }), isIndian = () => false, mine = () => set.own || 'en';
const crypto = { getRandomValues: a => { a[0] = Math.random() * 4294967296; return a; } }, navigator = { language: 'en-US' };
const Act = { T: {}, readable: () => [], kit: { str: x => x } }, Life = { tray() {}, openNum() {} }, News = { words: () => '', can: () => '' }, Speed = { words: () => '' }, Meeting = { on: false, openPanel() {} }, Alert = { order: () => null }, Me = { learning: false, order: () => null, blocks: () => false }, People = { order: () => null }, Home = { order: () => null };
${read('core.js')}
${read('interpret.js')}
${read('bills.js')}
${read('morning.js')}
${read('dates.js')}
${read('handy.js')}
${read('typo.js')}
${read('follow.js')}
${more}
// What the app calls. Everything goes in and out as text.
const keep = ['tasks', 'notes', 'bills', 'spent', 'call', 'theme'], start = s => { Object.assign(set, { tasks: [], notes: [], bills: [], spent: [], call: undefined, theme: '' }, JSON.parse(s)); }, end = r => JSON.stringify({ r: r || '', set: Object.fromEntries(keep.map(k => [k, set[k] ?? null])) });
const PC = /computer|sidebar|bottom left|\\bPC\\b|version|sagi numbers/i;
globalThis.sagiLocal = (text, s) => { start(s); let r = More.local(text) || ''; r = r.replace(/ Keep the computer awake and the sound on\\./, ' It is a message with a sound, so do not put the iPhone on silent.').replace(/, with the weather, your calendar[\\s\\S]*$/, '. A message with a sound comes. Tap it, and I tell you the weather, your bills and your reminders.').replace(/ in the to-do panel/g, ''); if (PC.test(r.replace(/^- .*$/gm, '').replace(/"[^"]*"/g, '')) || /^(?:Press Start|Here are the settings|One moment)/.test(r)) r = ''; return end(r); };
// Once when the app opens: reminders that come again get their next time, and new warnings for bills are planned.
globalThis.sagiWake = s => { start(s); for (const t of set.tasks) if (t.rep && !t.done && t.due <= Date.now()) t.due = More.again(t.rep); Bills.warn(); return end(''); };
// Every message that iOS should show, with the next times of the reminders that come again.
globalThis.sagiRings = s => { start(s); const o = []; for (const t of set.tasks) { if (t.done || !t.due) continue; let x = t.due; for (let i = 0; i < (t.rep ? 7 : 1) && x; i++) { if (x > Date.now()) o.push({ id: t.id + (i ? 'r' + i : ''), text: t.text, due: x }); if (t.rep) x = More.again(t.rep, x); } }
  const c = set.call; if (c && !c.off) for (let i = 0; i < 8; i++) { const d = new Date(); d.setDate(d.getDate() + i); d.setHours(c.h, c.mi, 0, 0); if (+d > Date.now() && c.days.includes(d.getDay())) o.push({ id: 'morning' + i, text: 'Good morning' + (set.name ? ', ' + set.name : '') + '. Tap to hear your day.', due: +d }); }
  return JSON.stringify(o.sort((a, b) => a.due - b.due).slice(0, 60)); };
// The bills and dates for the list on the screen.
globalThis.sagiBills = s => { start(s); return JSON.stringify(set.bills.map(b => [b, Bills.due(b)]).sort((x, y) => (x[1] || 9e15) - (y[1] || 9e15)).map(([b, d]) => ({ id: b.id, name: b.name, bill: b.kind === 'bill', line: d ? Bills.line(b, d) : b.name.replace(/^./, c => c.toUpperCase()) + ' is paid' }))); };
globalThis.sagiOften = r => More.often(JSON.parse(r));
globalThis.sagiPair = (t, own) => { set.own = own; const p = Interpret.pair(t); return !p ? '' : p === 'ask' ? 'ask' : p.join(); };
// The calendar is in Sagi on the computer. The small AI in the phone would only invent an answer.
globalThis.sagiAsksPc = t => !!(Dates.parse(Typo.fix(t)) || Dates.parse(Typo.guess(t)));
globalThis.sagiStop = t => Interpret.STOP.test(t);
globalThis.sagiDay = (s, weather) => { start(s); const n = new Date(), h = n.getHours(), e = new Date(n); e.setHours(23, 59, 59, 999); const l = set.tasks.filter(t => !t.done && !t.bill && t.due && t.due <= +e && t.due > +n - 432e5).sort((a, b) => a.due - b.due).slice(0, 5), clock = d => new Date(d).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(':00', '');
  return [(h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening') + (set.name ? ', ' + set.name : '') + '. It is ' + clock(+n) + ' on ' + n.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) + '.', weather ? Morning.weather(weather.replace(/^(Now: .*)$/m, '$1, wind')) : '', l.length ? 'Your reminders today: ' + l.map(t => t.text + ' at ' + clock(t.due)).join(', ') + '.' : 'No reminders for today.', ...Bills.soon().map(x => x + '.')].filter(Boolean).join(' '); };
`);
