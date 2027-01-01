'use strict';
// Life trackers and the home dashboard: plan, routines, sleep, reflect, gym, meals and water.
// Everything stays on this computer, inside Sagi's settings, so backup keeps it too.
const Track = (() => {
  const $id = id => document.getElementById(id);
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dk = (d = new Date()) => { const x = d instanceof Date ? d : new Date(d); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
  const dayOf = k => { const p = k.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
  const fmtDay = k => { const d = dayOf(k); return DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()]; };
  const uid = () => Math.random().toString(36).slice(2, 9);
  const clockT = t => { if (!t) return ''; const p = t.split(':').map(Number), h = p[0], m = p[1] || 0; return ((h % 12) || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + ' ' + (h >= 12 ? 'pm' : 'am'); };
  const hm = h => { const m = Math.round(h * 60); return Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm'; };
  const num = (n, d) => { const x = +n; return Number.isFinite(x) ? x : d; };

  function T() {
    if (!set.track || typeof set.track !== 'object') set.track = {};
    const t = set.track;
    if (!Array.isArray(t.routines)) t.routines = [];
    for (const k of ['sleep', 'reflect', 'gym', 'meals', 'water', 'ring']) if (!t[k] || typeof t[k] !== 'object') t[k] = {};
    if (!t.goals || typeof t.goals !== 'object') t.goals = {};
    if (!(+t.goals.kcal >= 800)) t.goals.kcal = 2000;
    if (!(+t.goals.water >= 500)) t.goals.water = 2000;
    return t;
  }
  const save = () => { if (typeof saveSet === 'function') saveSet(); else { try { localStorage.setItem('sagi.settings', JSON.stringify(set)); } catch (e) { } } };
  // Day stamps for tracker maps that hold plain lists or numbers (Sync uses them to pick the newer day).
  const mark = (kind, day, ts = Date.now()) => { const t = T(); if (!t.updated || typeof t.updated !== 'object') t.updated = {}; const m = t.updated[kind] || (t.updated[kind] = {}); m[day] = Math.max(+m[day] || 0, ts); return ts; };
  const planOf = typeof More !== 'undefined' && More.change ? fn => More.change(fn) : fn => { fn(); save(); };
  function changed() { save(); dash(); if ($id('track') && $id('track').open) render(); }

  // ---- routines (daily habits)
  const DAYS_LABEL = { daily: 'Every day', weekdays: 'Weekdays', weekend: 'Weekends' };
  const applies = (r, d) => r.days === 'weekdays' ? d.getDay() >= 1 && d.getDay() <= 5 : r.days === 'weekend' ? d.getDay() === 0 || d.getDay() === 6 : true;
  const doneOn = (r, k) => !!(r.log && r.log[k]);
  function streak(r) {
    let n = 0; const d = new Date();
    if (!doneOn(r, dk(d))) d.setDate(d.getDate() - 1);
    for (let i = 0; i < 180; i++) {
      if (!applies(r, d)) { d.setDate(d.getDate() - 1); continue; }
      if (doneOn(r, dk(d))) { n++; d.setDate(d.getDate() - 1); } else break;
    }
    return n;
  }
  const routinesToday = () => T().routines.filter(r => applies(r, new Date()));

  // ---- plan (the Sagi to-do list)
  const dayStart = () => new Date().setHours(0, 0, 0, 0), dayEnd = () => new Date().setHours(23, 59, 59, 999);
  const openTasks = () => (set.tasks || []).filter(t => t && !t.bill && !t.done && (!t.due || t.due <= dayEnd()));
  const doneTasks = () => (set.tasks || []).filter(t => t && !t.bill && t.done && t.due && t.due >= dayStart() && t.due <= dayEnd());
  function toggleTask(id) {
    planOf(() => { const t = (set.tasks || []).find(x => x.id === id); if (t) { t.done = !t.done; t.updatedAt = Date.now(); if (t.done) t.fired = true; else t.fired = false; } });
    dash();
  }

  // ---- sleep, reflect, food, water
  function calcSleep(bed, wake) {
    const b = bed.split(':').map(Number), w = wake.split(':').map(Number);
    let d = (w[0] * 60 + (w[1] || 0)) - (b[0] * 60 + (b[1] || 0));
    if (d <= 0) d += 1440;
    return d / 60;
  }
  function addWater(ml) { const t = T(), k = dk(); t.water[k] = Math.max(0, Math.round(num(t.water[k], 0) + ml)); mark('water', k); changed(); }
  function setReflect(field, v) {
    const t = T(), k = dk(), e = t.reflect[k] || {};
    e[field] = v; e.t = e.updatedAt = Date.now(); t.reflect[k] = e; mark('reflect', k, e.t); save(); dash();
    if ($id('track') && $id('track').open) { renderScales(); renderReflect(); }
  }

  // ---- dashboard
  let nextId = '';
  const setText = (id, txt) => { const e = $id(id); if (e && e.textContent !== txt) e.textContent = txt; };
  function ring(id, pct) { const c = document.querySelector('#' + id + ' .rfg'); if (c) c.style.strokeDashoffset = String(97.4 * (1 - Math.max(0, Math.min(1, pct)))); }
  function scales() {
    const build = (boxId, field, cur) => {
      const b = $id(boxId); if (!b) return; b.textContent = '';
      for (let i = 1; i <= 5; i++) {
        const x = document.createElement('button'); x.type = 'button'; x.textContent = String(i);
        x.setAttribute('aria-label', field + ' ' + i); x.setAttribute('aria-pressed', cur === i ? 'true' : 'false');
        if (cur === i) x.className = 'on';
        x.onclick = () => setReflect(field, i);
        b.append(x);
      }
    };
    const re = T().reflect[dk()] || {};
    build('moodBtns', 'mood', +re.mood || 0); build('energyBtns', 'energy', +re.energy || 0);
    build('rfMood', 'mood', +re.mood || 0); build('rfEnergy', 'energy', +re.energy || 0);
  }
  function dash() {
    if (!$id('dDate')) return;
    const t = T(), k = dk(), now = new Date();
    const chat = !!$id('welcome').hidden;
    setText('topTitle', chat ? 'Chat' : 'Dashboard');
    $id('goDash')?.classList.toggle('on', !chat); $id('goChat')?.classList.toggle('on', chat);
    setText('dDate', now.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' }));

    // next up
    const open = openTasks();
    const upcoming = open.filter(x => x.due && x.due >= Date.now()).sort((a, b) => a.due - b.due);
    const next = upcoming[0] || open.find(x => !x.due) || null;
    const chk = $id('nextChk'); nextId = next ? next.id : '';
    if (chk) { chk.hidden = !next; chk.classList.remove('on'); chk.setAttribute('aria-label', next ? 'Mark done: ' + next.text : 'Mark done'); }
    setText('nextTitle', next ? next.text : 'Nothing else today');
    if (next) {
      const mins = next.due ? Math.round((next.due - Date.now()) / 6e4) : 0;
      const soon = next.due && mins <= 120 ? ' · in ' + (mins < 60 ? mins + ' min' : Math.floor(mins / 60) + ' h' + (mins % 60 ? ' ' + mins % 60 + ' min' : '')) : '';
      setText('nextTime', next.due ? 'Today · ' + clockT(String(new Date(next.due).getHours()).padStart(2, '0') + ':' + String(new Date(next.due).getMinutes()).padStart(2, '0')) : 'Anytime');
      setText('nextSub', (next.rep ? 'Repeats' : next.due ? 'Reminder' : 'On your plan') + soon + (upcoming[1] ? '. Then ' + upcoming[1].text : ''));
    } else {
      setText('nextTime', ''); setText('nextSub', open.length ? open.length + ' on your list. Ask Sagi to plan the day.' : 'A clear day. Add a reminder or ask Sagi to plan it.');
    }

    // day plan
    const done = doneTasks(), total = open.length + done.length;
    const ul = $id('dPlan');
    if (ul) {
      ul.textContent = '';
      const list = [...open.slice(0, 5), ...done.slice(0, 2)].sort((a, b) => (a.due || 9e15) - (b.due || 9e15));
      if (!list.length) ul.append(el('li', 'em', 'Nothing planned yet. Add a task, or tell Sagi "Remind me at 5 to call Mom".'));
      for (const x of list) {
        const li = el('li'), b = el('button', 'pchk' + (x.done ? ' on' : '')), s = el('span', '', x.text);
        b.type = 'button'; b.setAttribute('aria-label', (x.done ? 'Mark not done: ' : 'Mark done: ') + x.text); b.onclick = () => toggleTask(x.id);
        li.classList.toggle('done', !!x.done); li.append(b, s);
        if (x.due) { const tm = el('time', '', clockT(String(new Date(x.due).getHours()).padStart(2, '0') + ':' + String(new Date(x.due).getMinutes()).padStart(2, '0'))); li.append(tm); }
        ul.append(li);
      }
    }
    setText('planCount', total ? done.length + ' of ' + total + ' done' : '');
    setText('planN', String(done.length)); setText('planS', done.length + ' of ' + total + ' done'); ring('ringPlan', total ? done.length / total : 0);

    // routines
    const rt = routinesToday(), rdone = rt.filter(r => doneOn(r, k)).length;
    setText('rtN', String(rdone)); setText('rtS', rdone + ' of ' + rt.length + ' done'); ring('ringRoutine', rt.length ? rdone / rt.length : 0);

    // mood and energy
    scales();
    const re = t.reflect[k] || {};
    setText('moodWhen', re.mood || re.energy ? 'Logged today' : 'Not logged yet');

    // sleep
    let se = t.sleep[k], sk = k;
    if (!se) { const keys = Object.keys(t.sleep).sort(); for (let i = keys.length - 1; i >= 0; i--) if (keys[i] < k) { se = t.sleep[keys[i]]; sk = keys[i]; break; } }
    setText('slHours', se ? hm(num(se.hours, 0)) : '—');
    setText('slRange', se ? clockT(se.bed) + ' → ' + clockT(se.wake) + (sk !== k ? ' · ' + fmtDay(sk) : '') : 'Not logged yet');
    const bars = $id('slBars');
    if (bars) {
      bars.textContent = ''; const base = new Date();
      for (let i = 6; i >= 0; i--) {
        const d = new Date(base); d.setDate(d.getDate() - i);
        const e = t.sleep[dk(d)], h = e ? num(e.hours, 0) : 0, b = document.createElement('i');
        b.style.height = Math.max(4, Math.min(100, h / 10 * 100)) + '%';
        if (h) b.className = 'on'; b.title = fmtDay(dk(d)) + ': ' + (h ? hm(h) : 'not logged');
        bars.append(b);
      }
    }

    // food and water
    const meals = t.meals[k] || [], kcal = meals.reduce((n, m) => n + num(m.kcal, 0), 0), goal = num(t.goals.kcal, 2000);
    setText('fdKcal', kcal.toLocaleString('en-US'));
    setText('fdLeft', kcal > goal ? (kcal - goal).toLocaleString('en-US') + ' over of ' + goal.toLocaleString('en-US') : (goal - kcal).toLocaleString('en-US') + ' left of ' + goal.toLocaleString('en-US'));
    const fb = $id('fdBar'); if (fb) fb.style.width = Math.min(100, goal ? kcal / goal * 100 : 0) + '%';
    setText('fdMeals', meals.length ? meals.length + (meals.length > 1 ? ' meals' : ' meal') : 'No meals yet');
    const water = num(t.water[k], 0), wg = num(t.goals.water, 2000), wt = (water / 1000).toFixed(2).replace(/\.?0+$/, '');
    setText('wtLabel', 'Water ' + wt + ' of ' + (wg / 1000) + ' L');
    setText('twL', 'Water ' + wt + ' of ' + (wg / 1000) + ' L');
  }

  // ---- trackers dialog
  const TITLES = { routines: 'Routines', sleep: 'Sleep', reflect: 'Reflect', gym: 'Gym', meals: 'Nutrition', ring: 'Even R1' };
  let tab = 'routines';
  function renderScales() { scales(); const m = $id('rfMsg'); if (m) m.textContent = ''; }
  function listRow(parts) { const li = el('li'); for (const p of parts) li.append(p); return li; }
  function delBtn(label, fn) { const b = el('button', 'del', '×'); b.type = 'button'; b.setAttribute('aria-label', 'Remove ' + label); b.onclick = fn; return b; }

  function renderRoutines() {
    const t = T(), k = dk(), u = $id('rtList'); if (!u) return; u.textContent = '';
    const rt = routinesToday(), done = rt.filter(r => doneOn(r, k)).length;
    setText('rtHint', t.routines.length ? done + ' of ' + rt.length + ' done today. Tap the circle to finish one.' : 'Daily or weekly, done with one tap.');
    if (!t.routines.length) { const li = el('li', 'empty', 'No routines yet. Add one above.'); u.append(li); return; }
    t.routines.forEach(r => {
      const on = doneOn(r, k), c = el('button', 'trcheck' + (on ? ' on' : '')); c.type = 'button'; c.setAttribute('aria-label', 'Done today: ' + r.name);
      c.onclick = () => { r.log = r.log || {}; if (r.log[k]) delete r.log[k]; else r.log[k] = 1; r.updatedAt = Date.now(); changed(); };
      const s = el('span', 'grow', r.name), n = streak(r), tag = el('span', 'tag', (DAYS_LABEL[r.days] || 'Every day') + (n ? ' · ' + n + ' day' + (n === 1 ? '' : 's') : ''));
      const li = el('li'); if (on) li.className = 'done';
      li.append(c, s, tag, delBtn(r.name, () => { const tt = T(); tt.routines = tt.routines.filter(o => o.id !== r.id); changed(); }));
      u.append(li);
    });
  }
  function renderSleep() {
    const t = T(), u = $id('slList'); if (!u) return; u.textContent = '';
    const keys = Object.keys(t.sleep).sort().reverse().slice(0, 10);
    setText('slHint', 'Log bed and wake time. The hours add up by themselves.');
    for (const k of keys) {
      const e = t.sleep[k], li = el('li');
      li.append(el('span', 'grow', hm(num(e.hours, 0))), el('span', 'tag', fmtDay(k) + ' · ' + clockT(e.bed) + ' → ' + clockT(e.wake)),
        delBtn('sleep of ' + fmtDay(k), () => { const tt = T(); delete tt.sleep[k]; mark('sleep', k); changed(); }));
      u.append(li);
    }
    if (!keys.length) u.append(el('li', 'empty', 'No sleep logged yet.'));
  }
  function renderWeek() {
    const t = T(), box = $id('slWeek'); if (!box) return; box.textContent = '';
    const base = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(base); d.setDate(d.getDate() - i);
      const e = t.sleep[dk(d)], h = e ? num(e.hours, 0) : 0, w = el('div'), bar = el('i'), lab = el('span', '', i === 0 ? 'Today' : DAYS[d.getDay()]);
      bar.style.height = Math.max(4, Math.min(100, h / 10 * 100)) + '%'; w.title = fmtDay(dk(d)) + ': ' + (h ? hm(h) : 'not logged');
      w.append(bar, lab); box.append(w);
    }
  }
  function renderReflect() {
    const t = T(), u = $id('rfList'); if (!u) return; u.textContent = '';
    const keys = Object.keys(t.reflect).sort().reverse().slice(0, 10);
    for (const k of keys) {
      const e = t.reflect[k], li = el('li'), txt = (e.mood ? 'Mood ' + e.mood : '') + (e.mood && e.energy ? ' · ' : '') + (e.energy ? 'Energy ' + e.energy : '');
      const g = el('span', 'grow', e.note ? e.note : (txt || 'Saved'));
      const tag = el('span', 'tag', fmtDay(k) + (e.note && txt ? ' · ' + txt : ''));
      li.append(g, tag, delBtn('journal entry of ' + fmtDay(k), () => { const tt = T(); delete tt.reflect[k]; mark('reflect', k); changed(); }));
      u.append(li);
    }
    if (!keys.length) u.append(el('li', 'empty', 'No check-ins yet. Pick a mood, add a note, and save.'));
  }
  function renderGym() {
    const t = T(), k = dk(), u = $id('gmList'); if (!u) return; u.textContent = '';
    const l = t.gym[k] || [], sets = l.reduce((n, x) => n + num(x.sets, 0), 0);
    setText('gmHint', l.length ? sets + ' set' + (sets === 1 ? '' : 's') + ' logged today.' : 'Log sets, reps and weight. Follow a plan or just start.');
    for (const x of l) {
      const li = el('li');
      li.append(el('span', 'grow', x.ex), el('span', 'tag', x.sets + ' × ' + x.reps + (x.kg ? ' · ' + x.kg + ' kg' : '')), delBtn(x.ex, () => { const tt = T(), a = tt.gym[k] || []; tt.gym[k] = a.filter(o => o.id !== x.id); mark('gym', k); changed(); }));
      u.append(li);
    }
    if (!l.length) u.append(el('li', 'empty', 'No workout logged today.'));
  }
  function renderMeals() {
    const t = T(), k = dk(), u = $id('mlList'); if (!u) return; u.textContent = '';
    const l = t.meals[k] || [], kcal = l.reduce((n, x) => n + num(x.kcal, 0), 0), goal = num(t.goals.kcal, 2000);
    setText('mlSum', l.length ? 'Today: ' + kcal.toLocaleString('en-US') + ' kcal of ' + goal.toLocaleString('en-US') : '');
    for (const x of l) {
      const li = el('li');
      li.append(el('span', 'grow', x.name), el('span', 'tag', (x.type || 'Meal') + ' · ' + num(x.kcal, 0).toLocaleString('en-US') + ' kcal'), delBtn(x.name, () => { const tt = T(), a = tt.meals[k] || []; tt.meals[k] = a.filter(o => o.id !== x.id); mark('meals', k); changed(); }));
      u.append(li);
    }
    if (!l.length) u.append(el('li', 'empty', 'No meals logged today. Describe one above.'));
    if ($id('twL')) $id('twL').textContent = 'Water ' + (num(t.water[k], 0) / 1000).toFixed(2).replace(/\.?0+$/, '') + ' of ' + (num(t.goals.water, 2000) / 1000) + ' L';
  }
  function render() { renderScales(); renderRoutines(); renderSleep(); renderWeek(); renderReflect(); renderGym(); renderMeals(); if (typeof Ring !== 'undefined' && Ring.draw) Ring.draw(); }
  function fill() {
    const t = T(), k = dk(), se = t.sleep[k] || {}, re = t.reflect[k] || {};
    if ($id('fdGoal')) $id('fdGoal').value = t.goals.kcal;
    if ($id('wtGoal')) $id('wtGoal').value = t.goals.water;
    if ($id('slBed')) $id('slBed').value = se.bed || '';
    if ($id('slWake')) $id('slWake').value = se.wake || '';
    if ($id('rfNote')) $id('rfNote').value = re.note || '';
    setText('rfMsg', ''); setText('slMsg', '');
    render();
  }
  function show(name) {
    tab = TITLES[name] ? name : 'routines';
    const d = $id('track'); if (!d) return;
    d.querySelectorAll('.tabs button').forEach(b => { const on = b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    for (const k of Object.keys(TITLES)) { const s = $id('tab' + k[0].toUpperCase() + k.slice(1)); if (s) s.hidden = k !== tab; }
    setText('trT', TITLES[tab]); fill();
  }
  function open(name) { show(name || 'routines'); const d = $id('track'); if (d && !d.open) d.showModal(); }

  function begin() {
    // tabs and close
    document.querySelectorAll('#track .tabs button').forEach(b => b.onclick = () => show(b.dataset.tab));
    const closeT = $id('closeTrack'); if (closeT) closeT.onclick = () => $id('track').close();
    document.querySelectorAll('[data-tr]').forEach(b => b.onclick = () => {
      if (b.closest('#side')) { document.body.classList.remove('nav'); set.side = true; saveSet(); document.body.classList.remove('noside'); }
      open(b.dataset.tr);
    });
    const ql = $id('quickLog'); if (ql) ql.onclick = () => { document.body.classList.remove('nav'); open('meals'); };
    const gl = $id('footLook'), gs = $id('footSet');
    if (gl) gl.onclick = () => $id('openLook').click();
    if (gs) gs.onclick = () => $id('openMem').click();
    const gd = $id('goDash'); if (gd) gd.onclick = () => { document.body.classList.remove('nav'); $id('new').click(); };
    const gc = $id('goChat'); if (gc) gc.onclick = () => { document.body.classList.remove('nav'); $id('box').focus(); };
    // tools menu
    const tp = $id('toolPop'), tb = $id('toolBtn');
    if (tb && tp) {
      tb.onclick = e => { e.stopPropagation(); $id('aiPop').hidden = true; tp.hidden = !tp.hidden; tb.setAttribute('aria-expanded', String(!tp.hidden)); };
      tp.addEventListener('click', e => { if (e.target.closest('button')) { tp.hidden = true; tb.setAttribute('aria-expanded', 'false'); } });
      document.addEventListener('click', e => { if (!e.target.closest('#toolPop,#toolBtn')) { tp.hidden = true; tb.setAttribute('aria-expanded', 'false'); } });
    }
    // light and dark
    const th = $id('themeBtn');
    if (th) th.onclick = () => {
      set.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; set.themeSet = 1; saveSet();
      if (typeof More !== 'undefined') More.theme?.();
      document.querySelectorAll('#mem input[name=theme]').forEach(x => x.checked = x.value === set.theme);
      if (typeof Deck !== 'undefined') Deck.draw();
    };
    // dashboard buttons
    const nc = $id('nextChk'); if (nc) nc.onclick = () => { if (nextId) toggleTask(nextId); };
    const pa = $id('dPlanAdd'); if (pa) pa.onclick = () => $id('openTodo').click();
    for (const b of document.querySelectorAll('#wt250,#tw250')) b.onclick = () => addWater(250);
    for (const b of document.querySelectorAll('#wt500,#tw500')) b.onclick = () => addWater(500);
    const wm = $id('twMinus'); if (wm) wm.onclick = () => addWater(-250);

    // routines form
    const rf = $id('rtForm'); if (rf) rf.onsubmit = e => {
      e.preventDefault(); const name = $id('rtName').value.trim(); if (!name) return;
      T().routines.push({ id: uid(), name: name.slice(0, 80), days: $id('rtDays').value, log: {}, updatedAt: Date.now() });
      $id('rtName').value = ''; changed();
    };
    // sleep form
    const sf = $id('slForm'); if (sf) sf.onsubmit = e => {
      e.preventDefault(); const bed = $id('slBed').value, wake = $id('slWake').value;
      if (!bed || !wake) return toast('Add both bed and wake times.');
      if (bed === wake) return toast('Bed and wake time must be different.');
      const h = calcSleep(bed, wake), now = mark('sleep', dk()); T().sleep[dk()] = { bed: bed, wake: wake, hours: h, updatedAt: now };
      changed(); setText('slHint', 'Saved: ' + hm(h) + ' of sleep last night.');
    };
    // reflect
    const rs = $id('rfSave'); if (rs) rs.onclick = () => {
      const t = T(), k = dk(), e = t.reflect[k] || {};
      if (!e.mood && !e.energy) return toast('Pick a mood or energy level first.');
      e.note = $id('rfNote').value.trim(); e.t = e.updatedAt = Date.now(); t.reflect[k] = e; mark('reflect', k, e.t); save(); dash(); renderScales(); renderReflect();
      setText('rfMsg', 'Saved for today.');
    };
    // gym form
    const gf = $id('gmForm'); if (gf) gf.onsubmit = e => {
      e.preventDefault(); const ex = $id('gmEx').value.trim(), sets = Math.round(+$id('gmSets').value), reps = Math.round(+$id('gmReps').value), kg = num($id('gmKg').value, 0);
      if (!ex) return toast('Add the name of the exercise.');
      if (!(sets >= 1) || !(reps >= 1)) return toast('Add sets and reps, like 3 and 8.');
      const k = dk(), t = T(); (t.gym[k] = t.gym[k] || []).push({ id: uid(), ex: ex.slice(0, 60), sets: sets, reps: reps, kg: kg }); mark('gym', k);
      $id('gmEx').value = ''; $id('gmKg').value = ''; changed();
    };
    // meals form and goals
    const mf = $id('mlForm'); if (mf) mf.onsubmit = e => {
      e.preventDefault(); const name = $id('mlName').value.trim(); if (!name) return toast('Add the meal name.');
      const kcal = Math.max(0, Math.round(num($id('mlKcal').value, 0))), t = T();
      const d = dk(); (t.meals[d] = t.meals[d] || []).push({ id: uid(), name: name.slice(0, 80), kcal: kcal, type: $id('mlType').value }); mark('meals', d);
      $id('mlName').value = ''; $id('mlKcal').value = ''; changed();
    };
    const fg = $id('fdGoal'); if (fg) fg.onchange = () => { const t = T(); t.goals.kcal = Math.min(8000, Math.max(800, Math.round(num(fg.value, 2000)))); fg.value = t.goals.kcal; changed(); };
    const wg = $id('wtGoal'); if (wg) wg.onchange = () => { const t = T(); t.goals.water = Math.min(6000, Math.max(500, Math.round(num(wg.value, 2000)))); wg.value = t.goals.water; changed(); };

    // quick prompts and "go" links send a message to Sagi
    document.addEventListener('click', e => {
      const g = e.target.closest('[data-go]'); if (!g) return;
      if (typeof job !== 'undefined' && job) return toast('Wait for the current answer to finish.');
      $id('box').value = g.dataset.go; $id('box').dispatchEvent(new Event('input')); $id('form').requestSubmit();
    });
    const w = $id('welcome');
    if (w) new MutationObserver(() => dash()).observe(w, { attributes: true, attributeFilter: ['hidden'] });
    dash();
    setInterval(() => { const d = $id('track'); if (!d || !d.open) dash(); }, 60000);
  }
  return { begin, draw: dash, open };
})();
Track.begin();
