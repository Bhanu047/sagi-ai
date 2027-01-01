'use strict';
// Sagi Automations: simple rules that let Sagi start a task by itself.
// Rules run while Sagi is open. Safe reads run quietly. Anything that changes something still waits for the owner's Yes.
const Automate = (() => {
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const two = n => String(n).padStart(2, '0');
  const key = d => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  const uid = () => 'au_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const settings = () => { try { return set; } catch { return null; } };
  const persist = () => { try { if (typeof saveSet === 'function') saveSet(); else if (typeof put === 'function') put('settings', set); } catch { } };
  const say = (t, act, fn) => { try { if (typeof toast === 'function') toast(t, act, fn); } catch { } };
  const nice = at => {
    if (!/^\d\d:\d\d$/.test(String(at || ''))) return '';
    const [h, m] = at.split(':').map(Number);
    return ((h % 12) || 12) + (m ? ':' + two(m) : '') + (h < 12 ? ' AM' : ' PM');
  };
  const daysLabel = days => days === 'all' ? 'Every day' : days === 'work' ? 'Weekdays' : 'Every ' + (DAYS[+days] || 'day');
  const dayOn = (days, d) => days === 'all' ? true : days === 'work' ? d.getDay() >= 1 && d.getDay() <= 5 : String(d.getDay()) === String(days);

  let session = null, running = false, panelRoot = null, timers = [], editingId = '';

  function rules() {
    const s = settings();
    if (!s) return [];
    if (!Array.isArray(s.automations)) s.automations = [];
    return s.automations;
  }
  const find = id => rules().find(r => r && r.id === id) || null;

  function validate(raw) {
    if (!raw || typeof raw !== 'object') throw Error('Write the automation first.');
    const name = String(raw.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name) throw Error('Give the automation a name.');
    const on = ['schedule', 'startup', 'interval'].includes(raw.on) ? raw.on : 'schedule';
    let time = '', days = 'all', every = 0;
    if (on === 'schedule') {
      const m = String(raw.time ?? '').trim().match(/^(\d{1,2}):(\d{2})$/);
      if (!m || +m[1] > 23 || +m[2] > 59) throw Error('Choose a time for the automation.');
      time = two(+m[1]) + ':' + m[2];
      const d = String(raw.days ?? 'all');
      days = (d === 'all' || d === 'work' || /^[0-6]$/.test(d)) ? d : 'all';
    } else if (on === 'interval') {
      every = Math.round(Number(raw.every));
      if (!(every >= 5 && every <= 1440)) throw Error('Set the interval from 5 minutes to 1 day.');
    }
    const action = raw.action === 'skill' ? 'skill' : 'ask';
    let prompt = '', skillId = '', skillInputs = {};
    if (action === 'ask') {
      prompt = String(raw.prompt ?? '').replace(/\s+/g, ' ').trim().slice(0, 1000);
      if (!prompt) throw Error('Write what Sagi should do.');
    } else {
      skillId = String(raw.skillId ?? '').trim().slice(0, 80);
      if (!skillId) throw Error('Choose a skill to run.');
      if (raw.skillInputs && typeof raw.skillInputs === 'object' && !Array.isArray(raw.skillInputs)) {
        for (const [k, v] of Object.entries(raw.skillInputs)) {
          if (/^[a-z][a-z0-9_]{0,30}$/.test(k)) skillInputs[k] = String(v ?? '').trim().slice(0, 4000);
        }
      }
    }
    const out = { name, on, time, days, every, action, prompt, aloud: !!raw.aloud, enabled: raw.enabled !== false, updatedAt: Date.now() };
    if (action === 'skill') { out.skillId = skillId; out.skillInputs = skillInputs; }
    return out;
  }

  // When a rule is due. env.session is set by begin(); tests may pass their own.
  function due(rule, now = new Date(), env = {}) {
    if (!rule || !rule.enabled || rule.off) return false;
    now = now instanceof Date ? now : new Date(now);
    if (rule.on === 'schedule') {
      if (!/^\d\d:\d\d$/.test(String(rule.time || ''))) return false;
      if (!dayOn(rule.days, now)) return false;
      if (rule.lastDay === key(now)) return false;
      const [h, m] = rule.time.split(':').map(Number);
      const t = new Date(now); t.setHours(h, m, 0, 0);
      return now.getTime() >= t.getTime() && now.getTime() - t.getTime() < 432e5;
    }
    if (rule.on === 'interval') {
      if (!(rule.every >= 5) || !rule.lastAt) return false;
      return now.getTime() - rule.lastAt >= rule.every * 60000;
    }
    if (rule.on === 'startup') {
      const s = env.session;
      if (!s || !s.id || rule.lastStart === s.id) return false;
      return now.getTime() - s.startedAt >= (env.startupDelay ?? 15000);
    }
    return false;
  }

  function add(raw, now = new Date()) {
    const r = validate(raw);
    r.id = uid();
    now = now instanceof Date ? now : new Date(now);
    if (r.on === 'schedule') {
      if (due(r, now)) r.lastDay = key(now); // a time that has passed today starts next time
    } else if (r.on === 'interval') {
      r.lastAt = now.getTime(); // the first run waits one interval
    } else if (r.on === 'startup' && session) {
      r.lastStart = session.id; // added while Sagi is open: starts on the next launch
    }
    rules().push(r);
    persist();
    return r;
  }

  function update(id, raw) {
    const r = find(id);
    if (!r) throw Error('That automation is not here any more.');
    const v = validate(raw), was = { on: r.on, every: r.every }, enabled = r.enabled !== false;
    Object.assign(r, v, { id: r.id, enabled });
    if (r.on !== was.on) { delete r.lastDay; delete r.lastAt; delete r.lastStart; }
    if (r.on === 'interval' && r.every !== was.every) r.lastAt = Date.now();
    if (r.on === 'startup' && session && was.on !== 'startup') r.lastStart = session.id;
    if (r.on === 'schedule' && due(r, new Date())) r.lastDay = key(new Date());
    persist();
    return r;
  }

  function remove(id) {
    const list = rules(), i = list.findIndex(r => r && r.id === id);
    if (i < 0) return false;
    list.splice(i, 1);
    persist();
    return true;
  }

  function setOn(id, on, now = new Date()) {
    const r = find(id);
    if (!r) return false;
    r.enabled = !!on;
    r.updatedAt = Date.now();
    now = now instanceof Date ? now : new Date(now);
    if (r.enabled) {
      if (r.on === 'interval') r.lastAt = now.getTime();
      if (r.on === 'schedule' && due(r, now)) r.lastDay = key(now);
    }
    persist();
    return true;
  }

  function busy() {
    try {
      if (running) return true;
      if (typeof job !== 'undefined' && job) return true;
      if (typeof conv !== 'undefined' && conv) return true;
      if (typeof rec !== 'undefined' && rec) return true;
      if (typeof pend !== 'undefined' && pend && pend.length) return true;
      if (typeof Meeting !== 'undefined' && Meeting && Meeting.on) return true;
    } catch { }
    return false;
  }

  async function defaultRunner(prompt, opts) {
    if (typeof send !== 'function') throw Error('Sagi is not ready yet.');
    const chat = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: ('Automation: ' + opts.rule.name).slice(0, 60), m: [], t: Date.now() };
    opts.chat = chat;
    return send(prompt, false, { chat, aloud: !!opts.rule.aloud });
  }

  let inRun = false;
  async function run(rule, now = new Date()) {
    if (!rule) return runOnce(rule, now);
    if (inRun) return { ok: false, text: '', error: 'Another automation is already running. Try again when it is done.' };
    inRun = true;
    try { return await runOnce(rule, now); } finally { inRun = false; }
  }
  async function runOnce(rule, now = new Date()) {
    if (!rule) return { ok: false, text: '', error: 'There is no automation to run.' };
    now = now instanceof Date ? now : new Date(now);
    // Keep the old place in line. If this run fails, put it back so the rule is due again and retries.
    const before = { lastDay: rule.lastDay, lastAt: rule.lastAt, lastStart: rule.lastStart };
    const restore = () => {
      for (const k of ['lastDay', 'lastAt', 'lastStart']) {
        if (before[k] === undefined) delete rule[k]; else rule[k] = before[k];
      }
    };
    // Mark this occurrence first, so the same time never runs twice.
    if (rule.on === 'schedule') rule.lastDay = key(now);
    else if (rule.on === 'interval') rule.lastAt = now.getTime();
    else if (rule.on === 'startup' && session) rule.lastStart = session.id;
    rule.updatedAt = Date.now();
    persist();
    const opts = { rule, aloud: !!rule.aloud, chat: null };
    try {
      let prompt = rule.prompt;
      if (rule.action === 'skill') {
        if (typeof Skills === 'undefined' || !Skills || typeof Skills.promptFor !== 'function') throw Error('That skill is not installed.');
        prompt = await Skills.promptFor(rule.skillId, rule.skillInputs || {});
      }
      let a;
      if (typeof api.testRunner === 'function') a = await api.testRunner(prompt, opts);
      else a = await defaultRunner(prompt, opts);
      if (typeof a === 'string') a = { c: a };
      if (!a) a = { c: 'Done.' };
      const err = a.err ? String(a.err) : '';
      const text = err ? 'Error: ' + err : (String(a.c || '').trim() || 'Done.');
      rule.lastResult = text.slice(0, 500);
      if (err) restore();
      rule.updatedAt = Date.now();
      persist();
      const openChat = () => {
        try {
          if (typeof document === 'undefined') return;
          document.querySelectorAll('dialog[open]').forEach(d => d.close());
          if (opts.chat && typeof open === 'function') open(opts.chat.id);
          if (typeof list === 'function') list();
        } catch { }
      };
      if (!err) say('Automation ready: ' + rule.name, 'Open', openChat);
      else say('Automation did not finish: ' + rule.name);
      try {
        if (typeof More !== 'undefined' && More && typeof More.notify === 'function' && typeof document !== 'undefined' && (document.hidden || !document.hasFocus())) More.notify((err ? 'Problem: ' : 'Ready: ') + rule.name);
      } catch { }
      return { ok: !err, text: err || String(a.c || '') };
    } catch (e) {
      const msg = (e && e.message) || 'That did not work.';
      restore();
      rule.lastResult = ('Error: ' + msg).slice(0, 500);
      rule.updatedAt = Date.now();
      persist();
      say('Automation did not finish: ' + rule.name);
      return { ok: false, text: '', error: msg };
    }
  }

  async function tick(now = new Date()) {
    if (running || busy()) return null;
    now = now instanceof Date ? now : new Date(now);
    const rule = rules().find(r => due(r, now, { session }));
    if (!rule) return null;
    running = true;
    try { await run(rule, now); }
    finally { running = false; refreshPanel(); }
    return rule.id;
  }

  function begin() {
    const s = settings();
    if (s && !Array.isArray(s.automations)) s.automations = [];
    session = { id: 's_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), startedAt: Date.now() };
    timers.forEach(t => { clearTimeout(t); clearInterval(t); }); timers = [];
    timers.push(setTimeout(() => { tick().catch(() => { }); }, 8000));
    timers.push(setInterval(() => { tick().catch(() => { }); }, 20000));
    return session;
  }
  function stop() { timers.forEach(t => { clearTimeout(t); clearInterval(t); }); timers = []; session = null; }

  // ---- the Automations panel inside the Ecosystem window
  function node(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  const ico = name => {
    try { if (typeof icon === 'function') return icon(name); } catch { }
    return document.createTextNode('');
  };
  function refreshPanel() { if (panelRoot && panelRoot.isConnected) draw(panelRoot); }
  const whenText = r => r.on === 'startup' ? 'When Sagi starts' : r.on === 'interval' ? (r.every % 60 === 0 && r.every >= 60 ? 'Every ' + (r.every / 60) + (r.every === 60 ? ' hour' : ' hours') : 'Every ' + r.every + ' minutes') : daysLabel(r.days) + ' at ' + nice(r.time);
  const actionText = r => {
    if (r.action === 'skill') {
      let list = [];
      try { list = typeof Skills !== 'undefined' && Skills && typeof Skills.installed === 'function' ? Skills.installed() : []; } catch { }
      const sk = list.find(x => x && x.id === r.skillId);
      return 'Run skill: ' + (sk ? sk.name : r.skillId);
    }
    const p = String(r.prompt || '').replace(/\s+/g, ' ');
    return 'Ask Sagi: ' + p.slice(0, 72) + (p.length > 72 ? '...' : '');
  };
  const promptSkills = () => {
    try {
      if (typeof Skills === 'undefined' || !Skills || typeof Skills.installed !== 'function') return [];
      return Skills.installed().filter(s => s && s.id && typeof s.prompt === 'string' && s.prompt && !s.off);
    } catch { return []; }
  };
  function skillInputsOf(skill) {
    if (!skill || !Array.isArray(skill.inputs)) return [];
    return skill.inputs.map(x => typeof x === 'string' ? { name: x, label: x } : x).filter(x => x && /^[a-z][a-z0-9_]{0,30}$/.test(x.name || ''));
  }

  function draw(root) {
    if (!root || typeof document === 'undefined') return;
    panelRoot = root;
    root.textContent = '';
    let editing = null;
    if (editingId) { editing = find(editingId); if (!editing) editingId = ''; }
    const box = node('div', 'eco-panel');
    box.append(node('p', 'hint', 'Let Sagi start tasks by itself. Rules run while Sagi is open. Reading and checking can run by themselves. Anything that changes something still waits for your Yes at this computer.'));

    const list = node('ul', 'rows eco-rows');
    const all = rules();
    if (!all.length) list.append(node('li', 'eco-empty', 'No automations yet. Add one below.'));
    for (const r of all) {
      const li = node('li', 'eco-row'),
        main = node('div', 'eco-rowmain'),
        title = node('b', '', r.name || 'Automation'),
        meta = node('small', '', whenText(r) + ' · ' + actionText(r) + (r.aloud ? ' · read aloud' : ''));
      main.append(title, meta);
      if (r.lastResult) main.append(node('small', 'eco-last', 'Last time: ' + r.lastResult));
      const tools = node('div', 'eco-rowtools');
      const editBtn = node('button', 'quiet', 'Edit'); editBtn.type = 'button';
      editBtn.onclick = () => { editingId = r.id; draw(root); const f = root.querySelector('.eco-form'); if (f && f.scrollIntoView) f.scrollIntoView({ block: 'nearest' }); };
      const nowBtn = node('button', 'quiet', 'Run now'); nowBtn.type = 'button';
      nowBtn.onclick = async () => {
        if (busy()) { say('Wait for Sagi to finish first.'); return; }
        nowBtn.disabled = true;
        const before = { lastDay: r.lastDay, lastAt: r.lastAt, lastStart: r.lastStart };
        const res = await run(r, new Date());
        // A manual run does not use up the next scheduled run.
        r.lastDay = before.lastDay; r.lastAt = before.lastAt; r.lastStart = before.lastStart; persist();
        say(res.ok ? 'Done: ' + r.name : 'That did not work: ' + (res.error || 'try again'));
        draw(root);
      };
      const sw = node('label', 'sw eco-sw');
      sw.append(node('span', '', 'On'));
      const chk = document.createElement('input'); chk.type = 'checkbox'; chk.checked = r.enabled !== false; chk.setAttribute('aria-label', 'On: ' + r.name);
      chk.onchange = () => { setOn(r.id, chk.checked); draw(root); };
      sw.append(chk);
      const del = node('button', 'quiet eco-del', 'Delete'); del.type = 'button';
      del.onclick = () => {
        const idx = all.indexOf(r), copy = { ...r };
        remove(r.id); draw(root);
        say('Deleted ' + copy.name, 'Undo', () => { rules().splice(Math.min(idx, rules().length), 0, copy); persist(); draw(root); });
      };
      tools.append(editBtn, nowBtn, sw, del);
      li.append(main, tools); list.append(li);
    }
    box.append(node('h3', 'eco-sub', 'Your automations'), list);

    // ---- add form
    const form = node('form', 'eco-form');
    form.setAttribute('autocomplete', 'off');
    form.append(node('h3', 'eco-sub', editing ? 'Edit automation' : 'New automation'));

    const fName = node('label', 'f', 'Name'); const iName = document.createElement('input'); iName.placeholder = 'Morning plan'; iName.maxLength = 60; fName.append(iName);
    const fWhen = node('label', 'f', 'When'); const sWhen = document.createElement('select');
    for (const [v, t] of [['schedule', 'At a set time'], ['startup', 'When Sagi starts'], ['interval', 'Every few minutes']]) sWhen.append(new Option(t, v));
    fWhen.append(sWhen);

    const rowTime = node('div', 'eco-inline');
    const fTime = node('label', 'f', 'Time'); const iTime = document.createElement('input'); iTime.type = 'time'; iTime.value = '08:00'; fTime.append(iTime);
    const fDays = node('label', 'f', 'Days'); const sDays = document.createElement('select');
    for (const [v, t] of [['all', 'Every day'], ['work', 'Weekdays'], ...DAYS.map((d, i) => [String(i), 'Every ' + d])]) sDays.append(new Option(t, v));
    fDays.append(sDays); rowTime.append(fTime, fDays);

    const rowEvery = node('label', 'f', 'Every minutes'); rowEvery.hidden = true;
    const iEvery = document.createElement('input'); iEvery.type = 'number'; iEvery.min = '5'; iEvery.max = '1440'; iEvery.value = '30'; rowEvery.append(iEvery);
    const startupHint = node('p', 'hint', 'Runs about 15 seconds after Sagi opens.'); startupHint.hidden = true;

    const fAction = node('label', 'f', 'What Sagi does'); const sAction = document.createElement('select');
    sAction.append(new Option('Ask Sagi', 'ask'), new Option('Run a skill', 'skill')); fAction.append(sAction);

    const rowPrompt = node('label', 'f', 'What should Sagi do?'); const iPrompt = document.createElement('textarea'); iPrompt.rows = 2; iPrompt.placeholder = 'Give me a short plan for today from my to-do list and calendar.'; rowPrompt.append(iPrompt);

    const rowSkill = node('div', 'eco-skill'); rowSkill.hidden = true;
    const fSkill = node('label', 'f', 'Skill'); const sSkill = document.createElement('select'); fSkill.append(sSkill);
    const skillInputs = node('div', 'eco-skillinputs');
    const installHint = node('p', 'hint', 'No prompt skills are installed yet. Add one in the Skills tab.');
    rowSkill.append(fSkill, skillInputs, installHint);

    const fAloud = node('label', 'sw eco-sw'); fAloud.append(node('span', '', 'Read it aloud')); const iAloud = document.createElement('input'); iAloud.type = 'checkbox'; fAloud.append(iAloud);

    function fillSkillSelect() {
      const prev = sSkill.value;
      sSkill.textContent = '';
      const list2 = promptSkills();
      for (const sk of list2) sSkill.append(new Option(sk.name || sk.id, sk.id));
      if (prev && list2.some(x => x.id === prev)) sSkill.value = prev;
      installHint.hidden = list2.length > 0;
      fSkill.hidden = !list2.length;
      drawSkillInputs();
    }
    function drawSkillInputs() {
      skillInputs.textContent = '';
      const sk = promptSkills().find(x => x.id === sSkill.value);
      for (const inp of skillInputsOf(sk)) {
        const lab = node('label', 'f', inp.label || inp.name);
        const el2 = document.createElement(inp.multiline ? 'textarea' : 'input');
        el2.dataset.auInput = inp.name; el2.placeholder = inp.placeholder || ''; el2.maxLength = 4000;
        if (inp.multiline) el2.rows = 2;
        lab.append(el2); skillInputs.append(lab);
      }
    }
    sSkill.onchange = drawSkillInputs;

    function sync() {
      const on = sWhen.value, act = sAction.value;
      rowTime.hidden = on !== 'schedule';
      rowEvery.hidden = on !== 'interval';
      startupHint.hidden = on !== 'startup';
      sDays.disabled = on !== 'schedule';
      rowPrompt.hidden = act !== 'ask';
      rowSkill.hidden = act !== 'skill';
    }
    sWhen.onchange = sync; sAction.onchange = sync;

    const ideas = node('div', 'ideas eco-ideas');
    for (const p of [
      { label: 'Morning plan', name: 'Morning plan', time: '08:00', prompt: 'Give me a short plan for today. Use my to-do list, calendar, daily jobs and anything waiting for me.' },
      { label: 'Evening review', name: 'Evening review', time: '20:00', prompt: 'Give me a short review of today: what I finished, what is still open, and one small thing for tomorrow.' }
    ]) {
      const b = node('button', '', p.label); b.type = 'button';
      b.onclick = () => { sWhen.value = 'schedule'; sAction.value = 'ask'; iName.value = p.name; iTime.value = p.time; sDays.value = 'all'; iPrompt.value = p.prompt; sync(); iPrompt.focus(); };
      ideas.append(b);
    }

    const save = node('button', 'eco-save', editing ? 'Save changes' : 'Save automation'); save.type = 'submit';
    const cancelEdit = node('button', 'quiet', 'Cancel'); cancelEdit.type = 'button'; cancelEdit.hidden = !editing;
    cancelEdit.onclick = () => { editingId = ''; draw(root); };
    const saveRow = node('div', 'bk'); saveRow.append(save, cancelEdit);
    const note = node('p', 'hint eco-formnote', ''); note.setAttribute('role', 'status');

    form.onsubmit = e => {
      e.preventDefault();
      const raw = { name: iName.value, on: sWhen.value, time: iTime.value, days: sDays.value, every: iEvery.value, action: sAction.value, prompt: iPrompt.value, aloud: iAloud.checked, enabled: true };
      if (raw.action === 'skill') {
        raw.skillId = sSkill.value;
        const sk = promptSkills().find(x => x.id === raw.skillId);
        const vals = {};
        for (const inp of skillInputsOf(sk)) {
          const field = skillInputs.querySelector('[data-au-input="' + inp.name + '"]');
          const v = String(field ? field.value : '').trim();
          if (inp.required && !v) { note.textContent = 'Fill in "' + (inp.label || inp.name) + '".'; say(note.textContent); if (field) field.focus(); return; }
          vals[inp.name] = v;
        }
        raw.skillInputs = vals;
      }
      try {
        const r = editing ? update(editing.id, { ...raw, enabled: editing.enabled !== false }) : add(raw);
        editingId = '';
        say('Saved. ' + r.name + ': ' + whenText(r) + '.');
        draw(root);
      } catch (err) {
        note.textContent = err.message || 'That did not work.';
        say(note.textContent);
      }
    };

    fillSkillSelect();
    sync();
    if (editing) {
      iName.value = editing.name || '';
      sWhen.value = editing.on || 'schedule';
      if (editing.time) iTime.value = editing.time;
      if (editing.days) sDays.value = editing.days;
      if (editing.every) iEvery.value = editing.every;
      sAction.value = editing.action === 'skill' ? 'skill' : 'ask';
      iPrompt.value = editing.prompt || '';
      iAloud.checked = !!editing.aloud;
      sync();
      if (editing.action === 'skill') {
        if (editing.skillId && ![...sSkill.options].some(o => o.value === editing.skillId)) sSkill.append(new Option(editing.skillId, editing.skillId));
        if (editing.skillId) sSkill.value = editing.skillId;
        fSkill.hidden = false;
        drawSkillInputs();
        for (const [k, v] of Object.entries(editing.skillInputs || {})) {
          const field = skillInputs.querySelector('[data-au-input="' + k + '"]');
          if (field) field.value = v;
        }
      }
      sync();
      ideas.hidden = true;
    }
    form.append(fName, ideas, fWhen, rowTime, rowEvery, startupHint, fAction, rowPrompt, rowSkill, fAloud, saveRow, note);
    box.append(form);

    const foot = node('p', 'foot hint', 'Automations run while Sagi is open. For a full day plan, a rule must read your to-do list and calendar. To send, delete or change something, Sagi still asks you first.');
    box.append(foot);
    root.append(box);
  }

  const api = {
    rules, validate, add, update, remove, setOn, busy, due, run, tick, begin, stop, panel: draw, whenText,
    testRunner: null,
    get session() { return session; }
  };
  return api;
})();
