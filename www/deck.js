'use strict';
// The control room around the chat: Sagi's core, the clock, the panels on both sides and the Look.
// The panels only show what is really on this computer. When something is not known, they say so.
const Deck = (() => {
  let n = 0;
  const DAY = 864e5, clock = d => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase(), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  // ---- the core: one of Sagi's light cores (light.js). One renderer draws it, and the picture is copied to every
  // place the core shows (top bar, home, Talk, lock). It follows her state and the voice. No WebGL 2: a soft glow instead.
  const TINTS = { gold: [[1, .62, .22], [.35, .85, 1]], cyan: [[.35, .85, 1], [1, .62, .22]], rose: [[1, .42, .62], [.35, .85, 1]], green: [[.36, .9, .58], [.35, .85, 1]] };
  const STATE = { idle: 'rest', listen: 'listen', think: 'think', speak: 'talk' };
  const paint = () => document.querySelectorAll('.core:not([data-on])').forEach(e => { e.dataset.on = 1; e.replaceChildren(document.createElement('canvas')); });
  let GL = null, PV = null, last = 0, lastSmall = 0;
  const maker = n => { try { return new SagiLight.Light(document.createElement('canvas'), { points: n, design: look().core }); } catch (e) { console.warn('core', e); return false; } };
  const fit = cv => { const d = Math.min(2, devicePixelRatio || 1), w = Math.round(cv.clientWidth * d); if (cv.width !== w) { cv.width = w; cv.height = w; } return w; };
  const copy = (src, cv) => { const x = cv.getContext('2d'); x.clearRect(0, 0, cv.width, cv.height); x.drawImage(src, 0, 0, cv.width, cv.height); };
  function frame(now) {
    requestAnimationFrame(frame); if (document.hidden) return;
    if (now - last < 33) return; const dt = Math.min(.1, (now - (last || now)) / 1000); last = now; // 30 frames a second is enough, and saves power
    if (GL === null) { GL = maker(110000); if (!GL) document.documentElement.dataset.flat = 1; }
    if (!GL) return;
    const L = look(), still = L.motion === 'still' || matchMedia('(prefers-reduced-motion: reduce)').matches, s = document.body.dataset.s || 'idle';
    const lv = +getComputedStyle(document.body).getPropertyValue('--lv') || 0, v = s === 'speak' ? .45 + .5 * Math.abs(Math.sin(now / 110)) : s === 'listen' ? lv : 0;
    const t = TINTS[L.tint] || TINTS.gold;
    const day = document.documentElement.dataset.theme === 'light' || typeof Homes !== 'undefined' && Homes.ink; // Daylight: the core in ink
    GL.tint(...t, day); GL.use(L.core); GL.state(STATE[s] || 'rest'); GL.voice(v);
    const cvs = [...document.querySelectorAll('.core>canvas')].filter(cv => cv.clientWidth && (cv.offsetParent || cv.closest('dialog[open]')));
    const small = now - lastSmall >= 66;
    if (cvs.length) {
      GL.advance(still ? 0 : dt * (L.motion === 'calm' ? .35 : 1));
      const big = Math.min(900, Math.max(...cvs.map(fit)));
      GL.size(Math.max(160, big)); GL.render();
      for (const cv of cvs) if (cv.width >= 60 || small) copy(GL.cv, cv); // the small one in the top bar: 15 frames a second
    }
    if ($('pLook').open && small) {
      if (PV === null) PV = maker(36000);
      if (PV) { PV.tint(...t, day); PV.advance(still ? 0 : .066); PV.size(220); for (const cv of document.querySelectorAll('#corePick canvas')) { fit(cv); PV.render(cv.dataset.id); copy(PV.cv, cv); } }
    }
    if (small) lastSmall = now;
  }
  function picker() {
    const u = $('corePick'); if (!u || u.childElementCount) return;
    for (const id of SagiLight.LIST) { const k = SagiLight.info[id], l = el('label'), i = el('input'), sp = el('span'), cv = document.createElement('canvas'); cv.dataset.id = id; i.type = 'radio'; i.name = 'core'; i.value = id; i.onchange = () => save('core', id); sp.title = k.what; sp.append(cv, el('b', '', k.name)); l.append(i, sp); u.append(l); }
  }

  // ---- what Sagi is doing now: idle, listen, think or speak. The core, the top bar and the Talk screen all follow it.
  let was = '';
  function state() {
    const cv = $('cv'), mic = $('mic'); let s = 'idle';
    if (cv.open) s = { listen: 'listen', think: 'think', speak: 'speak' }[cv.dataset.s] || 'idle';
    else if ((typeof snd !== 'undefined' && snd) || synth?.speaking) s = 'speak';
    else if (mic.classList.contains('on')) s = 'listen';
    else if (typeof job !== 'undefined' && job) s = 'think';
    document.body.style.setProperty('--lv', (cv.open ? cv : mic).style.getPropertyValue('--lv') || 0);
    if (s === was) return; was = s; document.body.dataset.s = s; try { sagi(); } catch { }
    $('stNow').textContent = { idle: set.wake ? 'Listening for "Hey Sagi"' : 'Ready', listen: 'Hearing you...', think: 'Thinking...', speak: 'Speaking...' }[s];
  }
  function tick() { const d = new Date(); $('clk').textContent = clock(d).toUpperCase(); $('dte').textContent = d.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' }); $('nowT').textContent = 'Now · ' + clock(d); $('dayN').textContent = d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' }); }

  // ---- what Sagi did. Kept on this computer, the newest 80.
  const log = () => { const l = get('log', []); return Array.isArray(l) ? l : []; };
  function did(line, tool, auto, undo) { if (tool === 'undo_last') return; const l = log(); l.unshift({ t: Date.now(), line: String(line).slice(0, 160), tool, ...(auto ? { auto: 1 } : {}), ...(undo ? { undo } : {}) }); put('log', l.slice(0, 80)); fresh = 1; draw(); }

  // ---- undo: files Sagi moved, renamed or made, and reminders she set. Only from the last day, and only once.
  const canBe = x => x?.undo && !x.undone && Date.now() - x.t < DAY;
  const newest = () => log().find(canBe);
  const what = x => { const u = x.undo, t = u.op === 'task' && (set.tasks || []).find(k => k.id === u.id);
    return u.op === 'move' ? { ask: 'Put it back?', rows: [['File', Act.base(u.path)], ['Now at', u.path], ['Back to', u.to]], say: 'Okay. ' + Act.base(u.path) + ' is back at ' + u.to + '.' }
      : u.op === 'trash' ? { ask: 'Take back the new file?', rows: [['File', u.path], ['Note', 'It goes to the ' + Act.bin() + ', so you can still get it back.']], say: 'Okay. I put ' + Act.base(u.path) + ' in the ' + Act.bin() + '.' }
      : t && !t.done ? { quiet: true, ask: 'Remove the reminder?', rows: [['Reminder', t.text]], say: 'Okay. I removed the reminder: ' + t.text + '.' } : null; };
  async function redo(x) {
    const u = x.undo, k = Act.kit;
    if (u.op === 'move') { if ((await k.json('look', { path: u.to })).kind !== 'none') throw Error('Something else is at ' + u.to + ' now, so I left it.'); await k.json('move', { path: u.path, to: u.to }); }
    else if (u.op === 'trash') await k.call('trash', { path: u.path });
    else if (u.op === 'task') More.change(() => { const t = (set.tasks || []).find(k => k.id === u.id); if (t) t.done = true; });
    const l = log(), y = l.find(e => e.t === x.t && e.line === x.line); if (y) y.undone = 1; put('log', l); did('Undone: ' + x.line, 'undo'); }
  if (typeof Act !== 'undefined') Act.T.undo_last = {
    about: 'Take back the last thing Sagi did on this computer today: a file she moved, renamed or made, or a reminder she set. Only when the owner says undo, take it back or put it back.', args: {}, must: [],
    async plan() {
      const x = newest(), w = x && what(x); if (!w) throw Object.assign(Error('I can only undo files I moved, renamed or made, and reminders I set, from today. There is nothing like that to undo.'), { show: true });
      return { quiet: w.quiet, ask: w.ask, rows: w.rows, yes: 'Yes, undo it', doing: 'Undoing...', done: 'Undone: ' + x.line, run: async () => { await redo(x); return w.say; } };
    }
  };
  // "Undo", "Undo that", "Take it back": straight to the tool, without the AI.
  const UNDO = /^(?:please )?(?:undo(?: (?:that|it|this|the last (?:thing|one|step)|what you (?:just )?did))?|take (?:that|it) back|put (?:that|it) back(?: where it was)?)(?: please)?$/;
  const direct = t => UNDO.test(String(t).toLowerCase().replace(/[.!?]+$/, '').trim()) && newest() ? { name: 'undo_last', args: {}, reply: '' } : null;

  // ---- the panels
  const row = (h, c = '') => { const d = el('div', c); d.innerHTML = h; return d; };
  const empty = (t, b, f) => { const p = el('p', 'em', t); if (b) { const x = el('button', '', b); x.onclick = f; p.append(' ', x); } return p; };
  let fresh = 0, calList = null, calAt = 0, ai = null, aiAt = 0;
  async function cal() { if (!Life.on || Date.now() - calAt < 3e5) return; calAt = Date.now(); try { calList = await Life.today(); } catch { calList = null; } draw(); }
  function today() {
    const now = Date.now(), end = new Date().setHours(24, 0, 0, 0), L = [];
    for (const t of set.tasks || []) if (!t.done && !t.bill && t.due && t.due >= now && t.due < end) L.push({ at: t.due, title: t.text, sub: t.rep ? 'Repeats' : 'Reminder' });
    for (const e of calList || []) if (e.day || +e.end > now) L.push({ at: +e.start, day: e.day, title: e.title, sub: e.place || 'Calendar' });
    const open = (set.tasks || []).filter(t => !t.done && !t.due && !t.bill).length;
    L.sort((a, b) => (b.day - a.day) || a.at - b.at);
    const u = $('tdL'); u.textContent = ''; $('tdN').textContent = L.length ? L.length + (L.length > 1 ? ' things' : ' thing') : '';
    if (!L.length) u.append(empty('Nothing else today. Say "Remind me at 5 to call Mom".', open ? 'Your list has ' + open + (open > 1 ? ' items' : ' item') : 'Open the list', () => $('openTodo').click()));
    else {
      const g = el('div', 'tl'); let next = true;
      for (const x of L.slice(0, 7)) {
        const mins = Math.round((x.at - now) / 6e4), soon = !x.day && mins > 0 && mins <= 120;
        g.append(el('small', x.late ? 'late' : '', x.day ? 'all day' : clock(new Date(x.at))));
        const d = row(`<b>${esc(x.title)}</b><span class="${x.late ? 'late' : soon ? 'hot' : ''}">${soon ? 'in ' + (mins < 60 ? mins + ' min' : Math.floor(mins / 60) + ' h ' + (mins % 60 ? mins % 60 + ' min' : '')) + ' · ' : ''}${esc(x.sub)}</span>`, !x.late && !x.day && x.at > now && next ? 'next' : '');
        if (!x.late && !x.day && x.at > now) next = false; g.append(d);
      }
      u.append(g); if (open) u.append(empty('', 'And ' + open + ' more on your list', () => $('openTodo').click()));
    }
  }
  function yes() {
    const u = $('ysL'); u.textContent = ''; let k = 0;
    const c = Act.pending?.();
    if (c?.isConnected) {
      k++; const q = el('div', 'yq'), b = el('div', 'bt'), y = el('button', 'y', c.querySelector('.cb .yes')?.textContent || 'Yes'), no = el('button', 'n', 'No'), see = el('button', 'n', 'Show');
      q.append(el('b', '', c.querySelector('h4')?.textContent || 'Sagi is waiting for you'));
      const r = c.querySelector('.cr b, .cf textarea, .cf input'); if (r) q.append(el('span', '', (r.value ?? r.textContent).slice(0, 120)));
      // Only a real press counts, the same as on the card itself.
      y.onclick = e => { if (e.isTrusted) Act.answer('yes'); }; no.onclick = e => { if (e.isTrusted) Act.answer('no'); }; see.onclick = () => c.scrollIntoView({ block: 'center', behavior: 'smooth' });
      b.append(y, no, see); q.append(b); u.append(q);
    }
    const now = Date.now();
    for (const t of (set.tasks || []).filter(t => !t.done && !t.bill && t.due && t.due < now).slice(0, 3)) {
      k++; const q = el('div', 'yq'), b = el('div', 'bt'), ok = el('button', 'y', 'Done'), later = el('button', 'n', 'In 1 hour');
      q.append(el('b', '', t.text), el('span', '', 'Late since ' + clock(new Date(t.due))));
      ok.onclick = () => More.change(() => { t.done = true; }); later.onclick = () => More.change(() => { t.due = Date.now() + 36e5; t.fired = false; });
      b.append(ok, later); q.append(b); u.append(q);
    }
    $('ysN').textContent = k ? k + ' waiting' : 'All clear';
    if (!k) u.append(empty('Nothing is waiting. Sagi asks here before she sends, deletes or changes anything.'));
  }
  function acts() {
    const u = $('acL'), d0 = new Date().setHours(0, 0, 0, 0), l = log(), t = l.filter(x => x.t >= d0); u.textContent = '';
    $('acN').textContent = t.length ? t.length + ' done today' : '';
    const show = (t.length ? t : l).slice(0, 6);
    if (!show.length) return u.append(empty('Nothing yet today. What Sagi does for you shows here.'));
    const g = el('div', 'lg');
    show.forEach((x, i) => { const d = new Date(x.t); g.append(el('i', /^(?:not done|you said no|stopped)/i.test(x.line) || x.undone ? 'no' : ''), row(`<b class="${i === 0 && fresh ? 'new' : ''}">${esc(x.line)}</b>`), el('time', '', x.t >= d0 ? clock(d).replace(/ [ap]m$/, '') : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })));
      // Undo needs two presses: "Undo", then "Yes, undo it".
      if (canBe(x) && what(x)) { const b = el('button', 'undo', 'Undo'); b.onclick = e => { if (!e.isTrusted) return; const w = el('span', 'undo'), y = el('button', 'undo', 'Yes, undo it'), n = el('button', 'undo', 'No'); n.style.marginLeft = '14px'; y.onclick = async e2 => { if (!e2.isTrusted) return; try { await redo(x); toast(what(x)?.say || 'Undone.'); } catch (er) { toast(er.message); } draw(); }; n.onclick = () => draw(); w.append(y, n); b.replaceWith(w); }; g.append(b); } });
    u.append(g); fresh = 0;
  }
  async function model() {
    if (Date.now() - aiAt < 2e4 && ai) return; aiAt = Date.now();
    try { const p = (await (await fetch(API + '/api/ps')).json()).models || []; ai = { on: true, p }; } catch { ai = { on: false }; } draw();
  }
  function local() { localIn($('aiL')); if ($('aiL2')) localIn($('aiL2')); }
  function localIn(u) {
    u.textContent = ''; const b = $('stAi'); if (!ai) { b.textContent = 'Local AI'; return u.append(empty('Checking...')); }
    if ($('aiN')) $('aiN').textContent = ai.on ? 'ready' : 'off';
    b.textContent = ai.on ? 'Local AI · ready' : 'Local AI · off'; b.classList.toggle('off', !ai.on);
    if (!ai.on) return u.append(empty('The AI engine (Ollama) is not running. Open Ollama from ' + OS.menu + '.'));
    const me = ai.p.find(x => x.name.replace(/:latest$/, '') === set.model) || ai.p[0], s = Speed.list.at(-1), w = s?.write ? s.w / s.write / 1.3 : 0, gpu = me?.size ? Math.round((me.size_vram || 0) / me.size * 100) : null;
    const dl = el('dl', 'kv'), add = (k, v, c = '', more) => dl.append(el('dt', more ? 'more' : '', k), el('dd', c + (more ? ' more' : ''), v));
    add('Engine', 'Ollama, running', 'g'); add('Brain', (set.model || 'sagi') + (me?.details?.parameter_size ? ' · ' + me.details.parameter_size : ''));
    add('In memory', me ? (me.size / 1e9).toFixed(1) + ' GB' : 'Not loaded yet', me ? '' : 'f', true);
    add('Writing speed', w ? '~' + Math.round(w) + ' words/s' : 'Not measured yet', w ? '' : 'f', true);
    add('Online AI', 'Off', 'g', true); u.append(dl);
    if (gpu != null) { const g = el('div', 'ggs'); g.style.marginTop = '12px'; g.append(gauge('On graphics card', gpu / 100, gpu + '%', gpu < 60)); u.append(g); }
  }
  function mail() {
    const u = $('mlL'); u.textContent = ''; const all = Act.readable?.() || [], l = Mail.last;
    if (!all.length) { $('mlN').textContent = ''; return u.append(empty('No email is connected.', 'Add email', () => $('openMail').click())); }
    $('mlN').textContent = all.length > 1 ? all.length + ' accounts' : '';
    if (!l?.items?.length) return u.append(empty('Ask "Check my email" and the newest ones show here.', 'Check now', () => typeof send === 'function' && !job && send('Check my unread emails')));
    const g = el('div', 'ml');
    l.items.slice(0, 4).forEach((e, i) => { const b = el('button'); b.append(el('i', e.seen ? '' : 'u'), el('b', '', e.who || e.from || 'Email'), el('span', '', e.subject || '')); b.title = 'Read number ' + (i + 1); b.onclick = () => !job && send('Read number ' + (i + 1)); g.append(b); });
    u.append(g);
  }
  // ---- the left side: what Sagi is doing, and how this computer is doing. Read from this computer only, every few seconds.
  let sys = null, sysAt = 0, disk = null, diskAt = 0;
  async function pc() {
    if (document.hidden || Date.now() - sysAt < 4e3) return; sysAt = Date.now();
    try { sys = await Act.kit.json('stats', {}); } catch { sys = sys || null; }
    if (Date.now() - diskAt > 6e4) { diskAt = Date.now(); try { disk = await Act.kit.json('space', {}); } catch { } }
    if (sys && sys.bat < 0) try { const b = await navigator.getBattery?.(); if (b && !(b.level === 1 && b.charging && b.chargingTime === 0)) { sys.bat = Math.round(b.level * 100); sys.plug = b.charging; } } catch { }
    draw();
  }
  const gb = x => (x / 1073741824).toFixed(x >= 1e11 ? 0 : 1) + ' GB';
  const since = s => s >= 86400 ? Math.floor(s / 86400) + 'd ' + Math.floor(s % 86400 / 3600) + 'h' : Math.floor(s / 3600) + 'h ' + Math.floor(s % 3600 / 60) + 'm';
  function gauge(label, v, text, warn) { const r = el('div', 'gg' + (warn ? ' w' : '')); const b = el('i'); b.style.setProperty('--v', v < 0 ? 0 : Math.min(1, v)); r.append(el('span', '', label), el('b', '', text), b); return r; }
  function computer() {
    const u = $('pcL'); if (!u) return; u.textContent = '';
    if (!sys) { $('pcN').textContent = ''; return u.append(empty('Reading this computer...')); }
    const g = el('div', 'ggs');
    if (sys.cpu >= 0) g.append(gauge('Processor', sys.cpu / 100, sys.cpu + '%', sys.cpu > 85));
    if (sys.memAll > 0) g.append(gauge('Memory', sys.mem / sys.memAll, gb(sys.mem) + ' of ' + gb(sys.memAll), sys.mem / sys.memAll > .9));
    if (disk?.all) g.append(gauge('Disk', 1 - disk.free / disk.all, gb(disk.free) + ' free', disk.free / disk.all < .08));
    if (sys.bat >= 0) g.append(gauge('Battery', sys.bat / 100, sys.bat + '%' + (sys.plug ? ' · charging' : ''), sys.bat < 20 && !sys.plug));
    u.append(g);
    $('pcN').textContent = OS.name || ''; $('upN').textContent = sys.up > 0 ? 'on for ' + since(sys.up) : '';
  }
  function sagi() {
    const u = $('sgL'); if (!u) return; u.textContent = '';
    const s = document.body.dataset.s || 'idle', words = { idle: 'Ready', listen: 'Hearing you', think: 'Thinking', speak: 'Speaking' };
    $('sgN').textContent = words[s];
    const cue = $('cue'); if (cue) cue.textContent = { idle: set.wake ? 'Say "Hey Sagi" or press Talk' : 'Press Talk, or type below', listen: 'Listening', think: 'Working on it', speak: 'Speaking' }[s];
    const dl = el('dl', 'kv'), add = (k, v, c = '') => dl.append(el('dt', '', k), el('dd', c, v));
    add('Wake word', set.wake ? '"Hey Sagi" on' : 'Off', set.wake ? 'g' : 'f');
    add('Talk key', OS.name === 'Windows' ? 'Ctrl + Alt + Space' : 'The Talk button');
    add('Asks first', 'Before any change', 'g');
    add('Online AI', 'Off', 'g');
    add('Your data', 'Stays on this computer', 'g');
    u.append(dl);
  }
  // The same facts for the home designs (homes.js): only what is really known on this computer.
  function data() {
    const now = Date.now(), end = new Date().setHours(24, 0, 0, 0), next = [];
    for (const t of set.tasks || []) if (!t.done && !t.bill && t.due && t.due >= now && t.due < end) next.push({ at: t.due, title: t.text, sub: t.rep ? 'Repeats' : 'Reminder' });
    for (const e of calList || []) if (!e.day && +e.start >= now && +e.start < end) next.push({ at: +e.start, title: e.title, sub: e.place || 'Calendar' });
    next.sort((a, b) => a.at - b.at);
    const late = (set.tasks || []).filter(t => !t.done && !t.bill && t.due && t.due < now).length, card = Act.pending?.()?.isConnected ? 1 : 0;
    const d0 = new Date().setHours(0, 0, 0, 0), done = log().filter(x => x.t >= d0);
    const me = ai?.on ? ai.p.find(x => x.name.replace(/:latest$/, '') === set.model) || ai.p[0] : null;
    return { next, open: (set.tasks || []).filter(t => !t.done && !t.due && !t.bill).length, yes: late + card, late, done, mail: { accounts: (Act.readable?.() || []).length, items: Mail.last?.items || [] },
      sys, disk, os: OS.name || '', ai: ai ? { on: !!ai.on, name: set.model || 'sagi', size: me?.details?.parameter_size || '', gpu: me?.size ? Math.round((me.size_vram || 0) / me.size * 100) : null } : null, clock };
  }
  let drawing = 0;
  function draw() { if (drawing) return; drawing = requestAnimationFrame(() => { drawing = 0; for (const f of [today, yes, acts, local, mail, computer, sagi]) try { f(); } catch (e) { console.warn('panel', e); } try { if (typeof Homes !== 'undefined') Homes.draw(); } catch (e) { console.warn('homes', e); } }); }

  // ---- the Look: light, color, background, motion, panels. Saved in the settings.
  const LOOK = { core: 'pulse', tint: 'gold', sky: 'soft', motion: 'full', big: false, off: [], home: 'centre' };
  const look = () => ({ ...LOOK, ...(set.look || {}), sky: 'soft', motion: 'full' }); // Background and Motion choices were removed: each design has its own look, and Windows' own animation setting is followed.
  function apply() {
    const L = look(), r = document.documentElement; r.dataset.tint = L.tint; r.dataset.sky = L.sky; r.dataset.motion = L.motion; L.big ? r.dataset.big = 1 : delete r.dataset.big;
    for (const p of ['pnToday', 'pnYes', 'pnAct', 'pnMail']) $(p).hidden = L.off.includes(p);
    $('rp').hidden = ['pnToday', 'pnYes', 'pnAct', 'pnMail'].every(p => L.off.includes(p));
    if (typeof Homes !== 'undefined') Homes.draw();
  }
  function save(k, v) { set.look = { ...look(), [k]: v }; saveSet(); apply(); }
  function form() {
    const L = look(); document.querySelectorAll('#pLook input[name=lmode]').forEach(i => i.checked = i.value === (set.theme || 'dark'));
    for (const k of ['tint', 'sky', 'motion', 'home']) document.querySelectorAll(`#pLook input[name=${k}]`).forEach(i => i.checked = i.value === L[k]);
    document.querySelectorAll('#pLook [data-pn]').forEach(i => i.checked = !L.off.includes(i.dataset.pn)); $('bigText').checked = !!L.big;
    picker(); document.querySelectorAll('#corePick input').forEach(i => i.checked = i.value === L.core);
  }
  function begin() {
    // The new look starts at night. A choice the owner made later is kept.
    if (!set.look) { set.look = { ...LOOK }; if (!set.themeSet) set.theme = 'dark'; saveSet(); More.theme?.(); }
    document.querySelectorAll('#mem input[name=theme]').forEach(x => x.checked = x.value === set.theme);
    if (look().sky === 'grid') save('sky', 'soft'); if (!SagiLight.LIST.includes(look().core)) save('core', LOOK.core);
    paint(); apply(); tick(); state(); draw(); model(); cal(); requestAnimationFrame(frame);
    $('stAi').onclick = () => { $('aiPop').hidden = !$('aiPop').hidden; }; document.addEventListener('click', e => { if (!e.target.closest('#aiPop,#stAi')) $('aiPop').hidden = true; });
    setInterval(state, 120); setInterval(tick, 1e4); setInterval(() => { model(); cal(); draw(); }, 3e4); pc(); setInterval(pc, 5e3);
    addEventListener('storage', e => { if (/^sagi\.(settings|log)$/.test(e.key || '')) { draw(); } });
    let pp = 0, dd = 0; new MutationObserver(() => { pp ||= requestAnimationFrame(() => { pp = 0; paint(); }); }).observe(document.body, { childList: true, subtree: true });
    // A card that waits, or one that went away, shows on the left soon.
    new MutationObserver(() => { dd ||= setTimeout(() => { dd = 0; draw(); }, 400); }).observe($('msgs'), { childList: true, subtree: true });
    $('openLook').onclick = () => { document.body.classList.remove('nav'); form(); $('pLook').showModal(); }; $('closeLook').onclick = () => $('pLook').close();
    document.querySelectorAll('#pLook input[name=lmode]').forEach(i => i.onchange = () => { set.theme = i.value; set.themeSet = 1; saveSet(); More.theme?.(); document.querySelectorAll('#mem input[name=theme]').forEach(x => x.checked = x.value === i.value); });
    for (const k of ['tint', 'sky', 'motion', 'home']) document.querySelectorAll(`#pLook input[name=${k}]`).forEach(i => i.onchange = () => { save(k, i.value); });
    document.querySelectorAll('#pLook [data-pn]').forEach(i => i.onchange = () => { const off = look().off.filter(p => p !== i.dataset.pn); save('off', i.checked ? off : [...off, i.dataset.pn]); });
    $('bigText').onchange = e => save('big', e.target.checked);
    $('lookReset').onclick = () => { set.look = { ...LOOK }; set.theme = 'dark'; saveSet(); More.theme?.(); apply(); form(); };
    document.querySelectorAll('#mem input[name=theme]').forEach(i => i.addEventListener('change', () => { set.themeSet = 1; saveSet(); }));
    $('dockLock').onclick = () => Lock.lock(); const lk = () => { $('dockLock').hidden = !Lock.has?.(); }; lk(); setInterval(lk, 5e3);
    $('openNum').hidden = !set.owner;
    new MutationObserver(() => $('menu').classList.toggle('on', !document.body.classList.contains('noside') || document.body.classList.contains('nav'))).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }
  // Ctrl + Alt + Space in any program: Talk starts, or stops when it is on.
  const talk = () => { if (Lock.on?.()) return; if ($('cv').open) { $('cvEnd').click(); return; } document.querySelectorAll('dialog[open]').forEach(d => d.id !== 'lockD' && d.close()); converse(); };
  return { begin, did, draw, direct, talk, data, look, canUndo: () => !!newest(), get log() { return log(); } };
})();
Deck.begin();
