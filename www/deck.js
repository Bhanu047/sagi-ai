'use strict';
// The control room around the chat: Sagi's core, the clock, the panels on both sides and the Look.
// The panels only show what is really on this computer. When something is not known, they say so.
const Deck = (() => {
  let n = 0;
  const DAY = 864e5, clock = d => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase(), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  // ---- the core: rings of light, a living centre and her S. The S turns into a sound wave while she talks.
  function core(small) {
    const id = 'cg' + (++n); let t = '';
    if (!small) for (let i = 0; i < 90; i++) { const a = i * 4 * Math.PI / 180, r2 = i % 9 ? 91 : 87; t += `<line x1="${(100 + Math.cos(a) * 96).toFixed(1)}" y1="${(100 + Math.sin(a) * 96).toFixed(1)}" x2="${(100 + Math.cos(a) * r2).toFixed(1)}" y2="${(100 + Math.sin(a) * r2).toFixed(1)}"/>`; }
    const bars = [10, 18, 28, 36, 42, 36, 28, 18, 10].map((h, k) => `<rect x="${(80.5 + k * 4.5).toFixed(1)}" y="${100 - h / 2}" width="2.6" height="${h}" rx="1.3" style="animation-delay:${(k * .06).toFixed(2)}s"/>`).join('');
    return `<svg viewBox="0 0 200 200" aria-hidden="true"><defs><radialGradient id="${id}"><stop offset="0" stop-color="#fffaf0"/><stop offset=".32" style="stop-color:var(--acct)"/><stop offset=".66" style="stop-color:var(--acc)" stop-opacity=".6"/><stop offset="1" style="stop-color:var(--acc2)" stop-opacity="0"/></radialGradient></defs>
<g fill="none" stroke-linecap="round">${small ? '' : `<g class="r1" style="stroke:var(--cy)" stroke-width=".8" opacity=".55">${t}</g><g class="r5"><circle cx="100" cy="100" r="47" style="stroke:var(--acc)" stroke-width="7" opacity=".15" stroke-dasharray="1.2 3.6"/></g>`}
<circle class="ra" cx="100" cy="100" r="${small ? 97 : 84}" style="stroke:var(--acc)" stroke-width="${small ? 4 : 1.4}" stroke-dasharray="3 6"/>
<g class="r4"><circle cx="100" cy="100" r="${small ? 92 : 78}" style="stroke:var(--cy)" stroke-width="${small ? 7 : 1.1}" opacity=".6" stroke-dasharray="${small ? '40 12' : '60 10 4 10'}"/></g>
<g class="r2"><circle cx="100" cy="100" r="${small ? 74 : 68}" style="stroke:var(--acc)" stroke-width="${small ? 12 : 4.5}" stroke-dasharray="70 40 18 40"/></g>
<g class="r3"><circle cx="100" cy="100" r="56" style="stroke:var(--cy)" stroke-width="${small ? 6 : 1.8}" stroke-dasharray="28 10" opacity=".9"/></g></g>
<g class="hb"><circle cx="100" cy="100" r="${small ? 50 : 42}" fill="url(#${id})"/><path class="sm" d="M232 186c-6-9-15-13-24-13-14 0-24 8-24 19 0 25 50 13 50 39 0 11-11 19-26 19-11 0-21-5-27-13" transform="translate(100 100) scale(${small ? .62 : .5}) translate(-208.5 -211)" fill="none" stroke="#2c1d04" stroke-width="7.5" stroke-linecap="round" opacity=".85"/><g class="wv" fill="#2c1d04" opacity=".85">${bars}</g></g></svg>`;
  }
  const paint = () => document.querySelectorAll('.core:not([data-on])').forEach(e => { e.dataset.on = 1; e.innerHTML = core(e.dataset.size === 's'); });

  // ---- what Sagi is doing now: idle, listen, think or speak. The core, the top bar and the Talk screen all follow it.
  let was = '';
  function state() {
    const cv = $('cv'), mic = $('mic'); let s = 'idle';
    if (cv.open) s = { listen: 'listen', think: 'think', speak: 'speak' }[cv.dataset.s] || 'idle';
    else if ((typeof snd !== 'undefined' && snd) || synth?.speaking) s = 'speak';
    else if (mic.classList.contains('on')) s = 'listen';
    else if (typeof job !== 'undefined' && job) s = 'think';
    document.body.style.setProperty('--lv', (cv.open ? cv : mic).style.getPropertyValue('--lv') || 0);
    if (s === was) return; was = s; document.body.dataset.s = s;
    $('stNow').textContent = { idle: set.wake ? 'Listening for "Hey Sagi"' : 'Ready', listen: 'Hearing you...', think: 'Thinking...', speak: 'Speaking...' }[s];
  }
  function tick() { const d = new Date(); $('clk').textContent = clock(d).toUpperCase(); $('dte').textContent = d.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' }); }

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
    for (const t of set.tasks || []) if (!t.done && !t.bill && t.due && t.due < end) L.push({ at: t.due, title: t.text, sub: t.due < now ? 'Late' : 'Reminder', late: t.due < now });
    for (const e of calList || []) L.push({ at: +e.start, day: e.day, title: e.title, sub: e.place || 'Calendar' });
    const open = (set.tasks || []).filter(t => !t.done && !t.due && !t.bill).length;
    L.sort((a, b) => (b.day - a.day) || a.at - b.at);
    const u = $('tdL'); u.textContent = ''; $('tdN').textContent = L.length ? L.length + (L.length > 1 ? ' things' : ' thing') : '';
    if (!L.length) u.append(empty('Nothing planned today. Say "Remind me at 5 to call Mom".', open ? 'Your list has ' + open + (open > 1 ? ' items' : ' item') : 'Open the list', () => $('openTodo').click()));
    else {
      const g = el('div', 'tl'); let line = false, next = true;
      for (const x of L.slice(0, 7)) {
        if (!line && !x.day && x.at > now) { line = true; g.append(el('i', 'nowl')); }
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
  function local() {
    const u = $('aiL'); u.textContent = ''; if (!ai) return u.append(empty('Checking...'));
    $('aiN').textContent = ai.on ? 'on this computer' : 'not running';
    if (!ai.on) return u.append(empty('The AI engine (Ollama) is not running. Open Ollama from ' + OS.menu + '.'));
    const me = ai.p.find(x => x.name.replace(/:latest$/, '') === set.model) || ai.p[0], s = Speed.list.at(-1), w = s?.write ? s.w / s.write / 1.3 : 0, gpu = me?.size ? Math.round((me.size_vram || 0) / me.size * 100) : null;
    const dl = el('dl', 'kv'), add = (k, v, c = '') => dl.append(el('dt', '', k), el('dd', c, v));
    add('Engine', 'Ollama, running', 'g'); add('Brain', (set.model || 'sagi') + (me?.details?.parameter_size ? ' · ' + me.details.parameter_size : ''));
    add('In memory', me ? (me.size / 1e9).toFixed(1) + ' GB' : 'Not loaded yet', me ? '' : 'f');
    if (gpu != null) add('On graphics card', gpu + '%', gpu < 60 ? 'w' : '');
    add('Writing speed', w ? '~' + Math.round(w) + ' words/s' : 'Not measured yet', w ? '' : 'f');
    add('Online AI', 'Off. Your words stay here', 'g'); u.append(dl);
    if (gpu != null) { const b = el('div', 'bars'); for (let i = 0; i < 24; i++) b.append(el('i', i < Math.round(gpu / 100 * 24) ? 'on' : '')); u.append(b); }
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
  let drawing = 0;
  function draw() { if (drawing) return; drawing = requestAnimationFrame(() => { drawing = 0; for (const f of [today, yes, acts, local, mail]) try { f(); } catch (e) { console.warn('panel', e); } }); }

  // ---- the Look: light, color, background, motion, panels. Saved in the settings.
  const LOOK = { tint: 'gold', sky: 'grid', motion: 'full', big: false, off: [] };
  const look = () => ({ ...LOOK, ...(set.look || {}) });
  function apply() {
    const L = look(), r = document.documentElement; r.dataset.tint = L.tint; r.dataset.sky = L.sky; r.dataset.motion = L.motion; L.big ? r.dataset.big = 1 : delete r.dataset.big;
    for (const p of ['pnToday', 'pnYes', 'pnAct', 'pnAi', 'pnMail']) $(p).hidden = L.off.includes(p);
    $('lp').hidden = ['pnToday', 'pnYes'].every(p => L.off.includes(p)); $('rp').hidden = ['pnAct', 'pnAi', 'pnMail'].every(p => L.off.includes(p));
  }
  function save(k, v) { set.look = { ...look(), [k]: v }; saveSet(); apply(); }
  function form() {
    const L = look(); document.querySelectorAll('#pLook input[name=lmode]').forEach(i => i.checked = i.value === (set.theme || 'dark'));
    for (const k of ['tint', 'sky', 'motion']) document.querySelectorAll(`#pLook input[name=${k}]`).forEach(i => i.checked = i.value === L[k]);
    document.querySelectorAll('#pLook [data-pn]').forEach(i => i.checked = !L.off.includes(i.dataset.pn)); $('bigText').checked = !!L.big;
  }
  function begin() {
    // The new look starts at night. A choice the owner made later is kept.
    if (!set.look) { set.look = { ...LOOK }; if (!set.themeSet) set.theme = 'dark'; saveSet(); More.theme?.(); }
    document.querySelectorAll('#mem input[name=theme]').forEach(x => x.checked = x.value === set.theme);
    paint(); apply(); tick(); state(); draw(); model(); cal();
    setInterval(state, 120); setInterval(tick, 1e4); setInterval(() => { model(); cal(); draw(); }, 3e4);
    addEventListener('storage', e => { if (/^sagi\.(settings|log)$/.test(e.key || '')) { draw(); } });
    let pp = 0, dd = 0; new MutationObserver(() => { pp ||= requestAnimationFrame(() => { pp = 0; paint(); }); }).observe(document.body, { childList: true, subtree: true });
    // A card that waits, or one that went away, shows on the left soon.
    new MutationObserver(() => { dd ||= setTimeout(() => { dd = 0; draw(); }, 400); }).observe($('msgs'), { childList: true, subtree: true });
    $('openLook').onclick = () => { document.body.classList.remove('nav'); form(); $('pLook').showModal(); }; $('closeLook').onclick = () => $('pLook').close();
    document.querySelectorAll('#pLook input[name=lmode]').forEach(i => i.onchange = () => { set.theme = i.value; set.themeSet = 1; saveSet(); More.theme?.(); document.querySelectorAll('#mem input[name=theme]').forEach(x => x.checked = x.value === i.value); });
    for (const k of ['tint', 'sky', 'motion']) document.querySelectorAll(`#pLook input[name=${k}]`).forEach(i => i.onchange = () => save(k, i.value));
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
  return { begin, did, draw, core, direct, talk, canUndo: () => !!newest(), get log() { return log(); } };
})();
Deck.begin();
