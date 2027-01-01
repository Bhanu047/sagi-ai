'use strict';
// Daily jobs: Sagi does something by itself at a set time, like reading out the news at 8.
// It runs while Sagi is open or waiting near the clock. Only reading is allowed; anything that needs a Yes is left for the owner.
const Daily = (() => {
  const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], two = n => String(n).padStart(2, '0');
  const key = d => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  const label = days => days === 'all' ? 'Every day' : days === 'work' ? 'Monday to Friday' : 'Every ' + DAY[+days];
  const nice = at => { const [h, m] = at.split(':').map(Number); return (h % 12 || 12) + (m ? ':' + two(m) : '') + (h < 12 ? ' AM' : ' PM'); };
  const locked = () => { try { return typeof Lock !== 'undefined' && Lock.on && Lock.on(); } catch { return false; } };
  const on = (j, d) => j.days === 'all' || (j.days === 'work' ? d.getDay() % 6 !== 0 : d.getDay() === +j.days);
  // Due when today is one of its days, the time has come (up to 12 hours ago), and it has not run today.
  function due(j, now = new Date()) { if (j.off || !on(j, now) || j.last === key(now)) return false; const [h, m] = j.at.split(':').map(Number), t = new Date(now); t.setHours(h, m, 0, 0); return now >= t && now - t < 432e5; }
  // "every weekday at 8", "every morning", "every monday at 5 pm" -> { days, at, rest }
  function parse(text) {
    const m = text.match(/\b(?:every|each)\s+(day|morning|evening|night|afternoon|weekday|work ?day|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b|\bdaily\b/i); if (!m) return null;
    const w = (m[1] || 'day').toLowerCase(), i = DAY.findIndex(d => d.toLowerCase() === w), days = i >= 0 ? String(i) : /^w/.test(w) && i < 0 ? 'work' : 'all'; let rest = text.replace(m[0], ' '), at = null;
    const c = rest.match(/\b(?:at\s+|by\s+|around\s+)?(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)(?![a-z])|\bat\s+(\d{1,2})(?::(\d{2}))?\b|\bat\s+(noon|midnight)\b/i);
    if (c) { rest = rest.replace(c[0], ' '); let h = c[6] ? (/noon/i.test(c[6]) ? 12 : 0) : +(c[1] || c[4]), mi = +(c[2] || c[5] || 0); if (c[3]) h = h % 12 + (/^p/i.test(c[3]) ? 12 : 0); else if (!c[6] && h < 12 && (/^(?:evening|night|afternoon)$/.test(w) || w !== 'morning' && h < 6)) h += 12; if (h < 24 && mi < 60) at = two(h) + ':' + two(mi); }
    at ||= { morning: '08:00', afternoon: '14:00', evening: '18:00', night: '21:00' }[w] || null;
    rest = rest.replace(/\s+/g, ' ').replace(/^[\s,.:]+|[\s,.]+$/g, '').replace(/^(?:please|can you|could you|i want you to)\s+/i, ''); return { days, at, rest };
  }
  // "Check my email every weekday at 6 pm" is clear enough: no AI has to guess the days and the time. The owner still says Yes first.
  function direct(text) {
    const t = String(text).trim().replace(/^(?:(?:hey|hi|ok|okay|please|sagi|can you|could you|i want you to)[ ,.!]+)+/i, ''); if (t.length > 200 || /\?\s*$/.test(t) && !/^(?:can|could|will) you/i.test(text)) return null;
    const p = parse(t); if (!p?.at || !/^(?:and |then )?(?:read|tell|give|show|check|look|summari[sz]e|search|find)\b/i.test(p.rest) || !/\b(?:news|headlines?|e-?mails?|mails?|inbox|weather|forecast|calendar|meetings?|prices?|scores?|stocks?|exchange rate|gold|bitcoin|reminders|to-?do)\b/i.test(p.rest) || /\b(?:poem|story|essay|plan|recipe|remind|why|how to|template|script|code)\b/i.test(p.rest)) return null;
    const what = p.rest.replace(/^./, c => c.toUpperCase()); return { name: 'add_daily_job', args: { what, time: p.at, days: p.days === 'all' ? 'day' : p.days === 'work' ? 'weekday' : DAY[+p.days].toLowerCase(), read_aloud: /^(?:read|tell)\b|\b(?:aloud|out loud|read|tell me)\b/i.test(p.rest) }, reply: '' };
  }
  let running = false;
  async function tick() {
    if (running || locked() || job || conv || rec || pend.length || Meeting.on) return; const j = (set.daily || []).find(j => due(j)); if (!j) return;
    running = true; j.last = key(new Date()); j.updatedAt = Date.now(); saveSet();
    try {
      const chat = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: 'Daily: ' + j.text.slice(0, 50), m: [], t: Date.now() };
      const a = await send(j.text, false, { chat, aloud: j.aloud });
      if (locked()) { j.tries = 0; j.last = ''; j.updatedAt = Date.now(); saveSet(); return; }
      if (a?.err) { j.tries = (j.tries || 0) + 1; j.updatedAt = Date.now(); if (j.tries < 4) { j.last = ''; await new Promise(r => setTimeout(r, 6e4)); } else j.tries = 0; saveSet(); return; } // Ollama may still be starting
      j.tries = 0; saveSet(); list(); toast('Your daily job is ready: ' + j.text.slice(0, 60), 'Open', () => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); open(chat.id); });
      if (document.hidden || !document.hasFocus()) More.notify('Ready: ' + j.text.slice(0, 120));
    } finally { running = false; if ($('pDaily').open) draw1(); }
  }
  function add(text, at, days, aloud) {
    const now = new Date(), j = { id: fid(), text: text.slice(0, 500), at, days, aloud: !!aloud, last: '', updatedAt: Date.now() }; if (due(j, now)) j.last = key(now); // a time that has passed today starts tomorrow
    set.daily = [...(set.daily || []), j]; saveSet(); Life.tray(true); return j;
  }
  function draw1() {
    const u = $('dailyList'); u.textContent = '';
    for (const j of set.daily || []) {
      const l = el('li'), d = el('div'), s = el('small', '', label(j.days) + ' at ' + nice(j.at) + (j.aloud ? ', read aloud' : '')), c = el('input'), x = el('button', '', 'Delete'), go = el('button', '', 'Run now');
      c.type = 'checkbox'; c.checked = !j.off; c.setAttribute('aria-label', 'On: ' + j.text); c.onchange = () => { j.off = !c.checked; j.updatedAt = Date.now(); if (!j.off && due(j)) j.last = key(new Date()); saveSet(); };
      x.onclick = () => { set.daily = set.daily.filter(k => k !== j); saveSet(); draw1(); toast('Deleted', 'Undo', () => { set.daily.push(j); saveSet(); draw1(); }); };
      go.onclick = () => { if (job || conv) return toast('Wait for Sagi to finish first.'); $('pDaily').close(); fresh(); send(j.text, j.aloud); };
      d.append(el('span', '', j.text), s, go, ' ', x); const w = el('label', 'sw'); w.append(c); l.append(d, w); u.append(l);
    }
    $('noDaily').hidden = !!(set.daily || []).length;
  }
  function openPanel() { document.querySelectorAll('dialog[open]').forEach(d => d.close()); draw1(); Morning.draw(); $('pDaily').showModal(); }
  if (typeof Act !== 'undefined') Act.T.add_daily_job = {
    about: 'Make something happen by itself at a set time every day or week, like "every morning at 8 read me the news". Not for single reminders.',
    args: { what: Act.kit.str('What Sagi should do each time, written as a request to Sagi, without the time'), time: Act.kit.str('Like 08:00 or 5 pm'), days: Act.kit.str('every day, weekdays, or one day like monday'), read_aloud: { type: 'boolean', description: 'true if it should be spoken' } }, must: ['what', 'time'],
    async plan(a) {
      const what = Act.kit.need(a.what, 'what'), re = /^\W*(?:please )?(?:remind (?:me|the owner|him|her|them)(?: to| about| of)?|wake (?:me|the owner)(?: up)?)\b\s*/i;
      if (re.test(what)) return Act.T.add_reminder.plan({ text: what.replace(re, '') || 'Wake up', when: 'at ' + String(a.time).replace(/^at\s+/i, ''), repeat: String(a.days || 'every day') }, { text: '' });
      if (/^\W*(?:(?:give|do|start|make|say|tell)\b.{0,20})?(?:good morning|morning (?:call|briefing|summary)|call the owner|call me)\b/i.test(what)) { const q = parse('every ' + String(a.days || 'day').replace(/^every\s+/i, '').replace(/s$/i, '').replace(/^daily$/i, 'day') + ' at ' + String(a.time).replace(/^at\s+/i, '')); if (q?.at) { const [h, mi] = q.at.split(':').map(Number); return { quiet: true, doing: 'Saving...', done: 'Morning call at ' + nice(q.at), run: async () => { Morning.set(h, mi, q.days === 'all' ? [0, 1, 2, 3, 4, 5, 6] : q.days === 'work' ? [1, 2, 3, 4, 5] : [+q.days]); return 'Saved: the morning call, ' + label(q.days).toLowerCase() + ' at ' + nice(q.at) + '. Say so in one short sentence.'; } }; } }
      const p = parse('every ' + String(a.days || 'day').replace(/^every\s+/i, '').replace(/s$/i, '').replace(/^daily$/i, 'day') + ' at ' + String(a.time).replace(/^at\s+/i, '')) || {}; if (!p.at) throw Error('The time is not clear. Ask the owner.');
      return { ask: 'Do this by yourself?', rows: [['When', label(p.days) + ' at ' + nice(p.at)], ['Aloud', a.read_aloud ? 'Yes' : 'No']], fields: [['what', 'What Sagi does', what, true]], yes: 'Yes, every time', doing: 'Saving...', done: 'Saved a daily job, ' + label(p.days).toLowerCase() + ' at ' + nice(p.at),
        run: async v => { add(v.what || what, p.at, p.days, a.read_aloud); return 'Saved: ' + (v.what || what).replace(/[.!? ]+$/, '') + ', ' + label(p.days).replace(/^Every/, 'every') + ' at ' + nice(p.at) + '. It works while Sagi is open or waiting near the clock. You can change it under Daily jobs in the sidebar.'; } };
    }
  };
  function begin() {
    if (!Array.isArray(set.daily)) set.daily = [];
    // Older versions saved "remind me every day ..." as a job for the AI. These become real reminders.
    for (const j of set.daily.filter(j => /^\W*remind me\b/i.test(j.text))) { const [h, mi] = j.at.split(':').map(Number); set.daily = set.daily.filter(x => x !== j); if (!j.off) More.addT(j.text.replace(/^\W*remind me(?: to| about| of)?\s*/i, '').replace(/^./, c => c.toUpperCase()), 0, { d: j.days === 'all' ? [0, 1, 2, 3, 4, 5, 6] : j.days === 'work' ? [1, 2, 3, 4, 5] : [+j.days], h, mi }); saveSet(); }
    $('openDaily').onclick = () => { document.body.classList.remove('nav'); openPanel(); }; $('closeDaily').onclick = () => $('pDaily').close();
    $('dailyForm').onsubmit = e => { e.preventDefault(); const t = $('dText').value.trim(), at = $('dAt').value; if (!t) return $('dText').focus(); if (!at) return toast('Choose a time.'); const j = add(t, at, $('dDays').value, $('dAloud').checked); $('dText').value = ''; draw1(); toast('Saved. The next one is ' + (j.last ? 'tomorrow or later' : 'at ' + nice(at))); };
    document.querySelectorAll('[data-daily]').forEach(b => { b.onclick = () => { $('dText').value = b.dataset.daily; $('dText').focus(); }; });
    Bills.begin(); Alert.begin(); Home.begin(); Morning.begin(); setTimeout(Interpret.size, 9000); setInterval(tick, 15000); setTimeout(tick, 6000);
  }
  return { begin, due, parse, direct, label, nice, key };
})();
