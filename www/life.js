'use strict';
// Calendar, the morning summary, old chats and the screen. These add tools to Act, with the same Yes and No cards.
const Life = (() => {
  const { call, json, str, need, press, OUTSIDE } = Act.kit;
  let hasCal = false, feed = null;
  const load = async () => { try { hasCal = (await json('calhas')).ok; } catch { hasCal = false; } return hasCal; };
  async function events(sig) { if (!feed || Date.now() - feed.t > 3e5) feed = { t: Date.now(), l: Cal.parse(await (await call('cal', {}, sig)).text()) }; return feed.l; }
  const noCal = () => Object.assign(Error('No calendar is connected yet. Tell the owner to open Calendar in the sidebar and connect it, and stop there.'), { setup: 'cal' });
  const midnight = (d = new Date()) => { d = new Date(d); d.setHours(0, 0, 0, 0); return d; };
  // "tomorrow", "friday", "2026-12-28" or "this week" -> a first and a last moment
  function range(day, days) {
    const s = String(day || 'today').trim().toLowerCase(), t0 = midnight(); let from = t0, n = Math.min(60, Math.max(1, Math.round(+days) || 1)); const plus = (d, k) => { d = new Date(d); d.setDate(d.getDate() + k); return d; };
    const iso = s.match(/^(\d{4})-(\d\d?)-(\d\d?)/);
    if (iso) from = new Date(+iso[1], iso[2] - 1, +iso[3]);
    else if (/week ?end/.test(s)) { from = plus(t0, t0.getDay() === 0 ? 0 : 6 - t0.getDay()); n = t0.getDay() === 0 ? 1 : 2; if (/next/.test(s)) from = plus(from, 7); }
    else if (/next week/.test(s)) { from = plus(t0, (8 - t0.getDay()) % 7 || 7); n = 7; } else if (/week/.test(s)) n = Math.max(n, 7); else if (/next month/.test(s)) { from = new Date(t0.getFullYear(), t0.getMonth() + 1, 1); n = Math.round((new Date(t0.getFullYear(), t0.getMonth() + 2, 1) - from) / 864e5); } else if (/month/.test(s)) n = 31;
    else if (!/^(today|now|tonight)/.test(s)) { const w = More.when(s).at; if (w) from = midnight(w); }
    return { from, to: plus(from, n), n };
  }
  const label = r => r.n === 1 ? Cal.date(r.from) : Cal.date(r.from) + ' to ' + Cal.date(new Date(r.to - 1));

  const T = {
    read_calendar: {
      about: 'Read the owner\'s calendar: what is planned on a day, this week, or when something is.',
      args: { day: str('today, tomorrow, friday, this week, next week, or a date like 2026-12-28'), days: { type: 'integer', description: 'How many days from there, 1 if not given' }, words: str('Optional: only events with these words'), time_zone: str('Only if the owner asked for another time zone, like IST') },
      async plan(a, x) {
        if (!hasCal) throw noCal(); const w = String(a.words || '').trim(), r = range(a.day, w && !a.day ? 60 : a.days);
        return { ask: 'Look in your calendar?', rows: [['When', label(r)], w && ['Words', w]], yes: 'Yes, look', safe: true, doing: 'Looking in your calendar...', done: 'Looked in your calendar',
          run: async (_, sig) => { let l = Cal.between(await events(sig), +r.from, +r.to); if (w) l = l.filter(e => Dates.match(e, w)); const z = Dates.zoneOf(x?.text || '') || Dates.zoneOf('in ' + String(a.time_zone || '') + ' time') || Dates.zoneOf('in ' + String(a.time_zone || '')); if (l.length) Dates.keep({ l, zone: z, what: '', when: 'for ' + label(r), t: Date.now() }); return l.length ? OUTSIDE + Dates.lines(l.slice(0, 60), z) : 'Nothing is planned for ' + label(r) + '.'; } };
      }
    },
    // "When is my interview, in IST?" The answer is complete, and the AI does not touch it.
    my_dates: {
      hidden: true, about: 'Interviews, calls and meetings with exact times.', args: {},
      async plan(a) {
        if (a.again && Dates.last) { const k = Dates.last; return { quiet: true, doing: 'One moment...', done: '', run: async () => { k.zone = a.zone || k.zone; k.t = Date.now(); return Dates.answer(k.l, k.zone, k.what, k.when); } }; }
        if (!hasCal) throw Object.assign(Error('No calendar is connected yet. Press Calendar on the left and connect it.'), { setup: 'cal' }); const [from, to, when] = Dates.span1(a.text);
        // The owner asked for exactly this, in their own words, so it needs no extra Yes.
        return { quiet: true, doing: 'Looking in your calendar...', done: 'Looked in your calendar', run: async (_, sig) => { const l = Cal.between(await events(sig), Math.max(+from, Date.now() - 36e5), +to).filter(e => a.what === 'meeting' ? !e.day : Dates.match(e, a.what)); Dates.keep({ l, zone: a.zone, what: a.what, when, t: Date.now() }); return Dates.answer(l, a.zone, a.what, when, a.first); } };
      }
    },
    weather_now: {
      hidden: true, about: '', args: {},
      async plan(a) {
        const p = String(a.place || set.town || '').trim();
        return { quiet: true, doing: 'Checking the weather...', done: '', run: async (_, sig) => { const r = await More.weather(p, sig).catch(e => { throw e.name === 'AbortError' ? e : e instanceof TypeError ? Error('I cannot reach the internet for the weather. Check your internet connection.') : Error(p ? 'I could not find the weather for "' + p + '".' : 'I could not find your town. Say "I live in Dallas, Texas", or ask "What is the weather in Dallas?"'); }), l = r.text.split('\n'), k = a.day === 'tomorrow' ? 3 : 2, place = l[0].replace(/^Weather for /, '').split(', ').slice(0, 2).join(', '), day = (l[k] || '').replace(/^[^:]*: ?/, ''); return a.day === 'tomorrow' ? place + ' tomorrow: ' + day + '.' : place + ' now: ' + l[1].replace(/^Now: /, '') + '. Today: ' + day + '.'; } };
      }
    },
    add_reminder: {
      about: 'Remind the owner of something at a time. Sagi shows a message and says it aloud, no calendar is needed. Use it for every "remind me", "set a reminder", "wake me", "tell me in 5 minutes to ...". It is saved right away.',
      args: { text: str('What to do, for example "Drink some water"'), when: str('In English: "in 50 seconds", "in 1 minute", "tomorrow at 5 pm"'), repeat: str('Only when it should come again, in English: "every day", "every monday", "every 2 hours", "every month on the 1st"') }, must: ['text', 'when'],
      async plan(a, x) {
        const often = a.repeat && More.repeats((/^(?:every|each|daily|monthly|hourly|on )/i.test(a.repeat) ? '' : 'every ') + a.repeat + ' ' + (a.when || '')) || More.repeats(String(a.when || ''));
        if (often) { const text = need(a.text, 'text').slice(0, 200).replace(/^./u, c => c.toUpperCase()), t = 'Reminder set, ' + More.often(often.rep) + ': ' + text; let id = ''; return { quiet: true, doing: 'Setting the reminder...', done: t, undo: () => id && { op: 'task', id }, run: async () => { id = More.addT(text, 0, often.rep).id; return t + '. It is saved, nothing else is needed. Say so in one short sentence.'; } }; }
        const text = need(a.text, 'text').slice(0, 200), s = need(a.when, 'when'), m = s.match(/^(\d{4})-(\d\d?)-(\d\d?)[T ](\d\d?):(\d\d)/), soon = /\b(?:second|sec|minute|min|hour|hr)s?\b/i.test(x.text) && More.when(x.text).at, d = soon || (m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) : More.when(s).at);
        if (!d || isNaN(d)) throw Error('The time is not clear. Ask the owner when.'); if (d <= new Date()) throw Error('That time has passed. Ask for a new time.');
        const t = 'Reminder set for ' + More.at(d) + ': ' + text; let id = ''; return { quiet: true, doing: 'Setting the reminder...', done: t, undo: () => id && { op: 'task', id }, run: async () => { id = More.addT(text, +d).id; return t + '. It is saved, nothing else is needed. Say so in one short sentence with the time.'; } };
      }
    },
    change_list: {
      about: 'The owner\'s own reminders, alarms, timers and to-do list. Use it to cancel or delete a reminder, alarm or timer, to check something off, or to read what is there.',
      args: { action: { type: 'string', enum: ['read', 'cancel', 'cancel_all', 'done'], description: 'done means the owner has finished it' }, words: str('Which one, in the words it was saved with. Not needed for read') }, must: ['action'],
      async plan(a) { return { quiet: true, doing: 'Looking at your list...', done: a.action === 'read' ? 'Looked at your list' : 'Your list is up to date', run: async () => a.action === 'read' ? More.listText() : More.drop(a.words || '', '', a.action === 'cancel_all', a.action === 'done') + '\n\n' + More.listText() }; }
    },
    add_event: {
      about: 'Put something new in the owner\'s calendar. For a simple reminder without a calendar, use add_reminder.',
      args: { title: str('What it is'), when: str('Day and time, for example "tomorrow at 5 pm" or "2026-12-28 17:00"'), minutes: { type: 'integer', description: 'How long, 60 if not given' }, place: str('Optional place'), whole_day: { type: 'boolean', description: 'true for a birthday, a holiday, or when no time was given' }, repeat: { type: 'string', enum: ['none', 'daily', 'weekly', 'monthly', 'yearly'], description: 'yearly for a birthday' } }, must: ['title', 'when'],
      async plan(a, x) {
        if (/\bremind(?:er)?s?\b|\bremainder\b/i.test(x.text) && !/calend[ae]r/i.test(x.text)) return T.add_reminder.plan({ text: a.title, when: a.when }, x);
        const title = need(a.title, 'title'), s = need(a.when, 'when'), m = s.match(/^(\d{4})-(\d\d?)-(\d\d?)[T ](\d\d?):(\d\d)/), d = m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) : More.when(s).at;
        if (!d || isNaN(d)) throw Error('The day or time is not clear. Ask the owner.'); const two = n => String(n).padStart(2, '0'), loc = t => t.getFullYear() + '-' + two(t.getMonth() + 1) + '-' + two(t.getDate()) + 'T' + two(t.getHours()) + ':' + two(t.getMinutes());
        const all = a.whole_day === true || a.whole_day === 'true' || /birthday/i.test(title) && !/\d ?(?:am|pm)|\d:\d\d/i.test(x.text), rep = ['daily', 'weekly', 'monthly', 'yearly'].includes(a.repeat) ? a.repeat : /birthday/i.test(title) ? 'yearly' : '';
        return { ask: 'Add this to your calendar?', rows: [rep && ['Repeats', rep]], fields: [['title', 'What', title], all ? ['when', 'Day', loc(d).slice(0, 10), false, 'date'] : ['when', 'When', loc(d), false, 'datetime-local'], ...all ? [] : [['minutes', 'How long, in minutes', String(+a.minutes || 60), false, 'number']], ['place', 'Where', String(a.place || '')]], yes: 'Yes, add it', doing: 'Saving in your calendar...', done: v => (v.saved ? 'Saved "' : 'Opened "') + v.title + '" in Google Calendar',
          check: v => !v.title.trim() ? 'Write what it is.' : isNaN(new Date(v.when)) ? 'Choose the day and time.' : !all && !(+v.minutes > 0) ? 'Write how many minutes.' : '',
          run: async (v, sig) => { const f = x => x.toISOString().replace(/[-:]|\.\d+/g, ''), b = new Date(all ? v.when + 'T12:00' : v.when), e = new Date(+b + (all ? 864e5 : v.minutes * 6e4)), day = x => loc(x).slice(0, 10).replace(/-/g, ''); feed = null;
            await call('web', { url: 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(v.title) + '&dates=' + (all ? day(b) + '/' + day(e) : f(b) + '/' + f(e)) + (rep ? '&recur=RRULE:FREQ=' + rep.toUpperCase() : '') + (v.place ? '&location=' + encodeURIComponent(v.place) : ''), browser: Act.browser(x.text) || x.browser || '' }); if (await press('save_event', null, sig)) { v.saved = true; return 'Saved in Google Calendar. Say so in one short sentence.'; } return 'The event is NOT saved yet. Google Calendar is open in the browser with everything filled in. Sagi could not press Save there itself: the owner may have to sign in to Google in that browser once. Tell the owner to press Save there this time.'; } };
      }
    },
    day_summary: {
      about: 'Everything about today at once: weather, to-do list, calendar and unread email. Use it for "good morning", "how does my day look" or "what is important today".', args: {},
      async plan() {
        const mail = Act.readable(), r = range('today', 1);
        return { ask: 'Look at your day?', rows: [['Reads', [set.town ? 'the weather in ' + set.town : 'the weather (find your town)', 'your to-do list', hasCal && 'your calendar', mail.length && 'your unread email'].filter(Boolean).join(', ')]], yes: 'Yes, look', safe: true, doing: 'Looking at your day...', done: 'Looked at your day',
          run: async (_, sig) => {
            const safe = async (name, f) => { try { return name + '\n' + await f(); } catch (e) { if (e.name === 'AbortError') throw e; return name + '\nCould not be read just now.'; } };
            const parts = await Promise.all([
              safe('WEATHER', async () => { try { return (await More.weather(set.town || '', sig)).text.split('\n').slice(0, 3).join('\n'); } catch (e) { if (e.name === 'AbortError') throw e; return 'The town is not known. At the end, ask which town the owner lives in. When you get the answer, call save_town.'; } }),
              'TO-DO LIST\n' + More.dayList(),
              hasCal ? safe('CALENDAR TODAY', async () => Cal.words(Cal.between(await events(sig), Math.max(+r.from, Date.now() - 36e5), +r.to), +r.from) || 'Nothing planned.') : '',
              ...mail.map(m => safe('UNREAD EMAIL, ' + m.email, () => Act.unread(m, sig)))]);
            return OUTSIDE + 'All times are ' + Dates.label(Dates.mine()) + '.\n\n' + parts.filter(Boolean).join('\n\n') + '\n\nNow greet the owner and tell them about their day in 3 to 6 short sentences: weather first, then what is planned, then only the emails that look personal or important. Skip advertising. Do not use a table.';
          } };
      }
    },
    save_town: { about: 'Remember the town the owner lives in, for the weather.', args: { town: str('Town, with the state or country') }, must: ['town'], async plan(a) { const t = need(a.town, 'town').slice(0, 80); return { quiet: true, doing: 'Saving...', done: 'Saved your town: ' + t, run: async () => { set.town = t; delete set.loc; saveSet(); return 'Saved.'; } }; } },
    search_chats: {
      about: 'Look in the owner\'s older chats with you, to remember what was said before. Use it when they say "last time", "you told me", "what did we say about ...".', args: { words: str('Words to look for') }, must: ['words'],
      async plan(a) { const w = need(a.words, 'words'); return { quiet: true, doing: 'Looking in our old chats...', done: 'Looked in old chats: ' + w, run: async () => old(w) || 'Nothing about this was found in the older chats.' }; }
    },
    look_at_screen: {
      about: 'Take one picture of the owner\'s screen and look at it. Use it when they ask what is on the screen, what an error means, or for help with something they see.', args: {},
      async plan(a, x) {
        if (!(await sees())) throw Error('This smaller AI cannot look at pictures. The owner can turn off "Faster answers" in settings.');
        return { ask: 'Look at your screen?', rows: [['Note', 'Sagi takes one picture of your screen. It stays on this computer. Close anything private first.']], yes: 'Yes, look', doing: 'Looking at your screen...', done: 'Looked at your screen',
          run: async (_, sig) => { const w = window.chrome?.webview; let b; w?.postMessage('away'); try { await wait(w ? 700 : 50); b = await (await call('screen', {}, sig)).blob(); } finally { w?.postMessage('front'); } x.images = (await Files.read(new File([b], 'Screen.png', { type: 'image/png' }), null, 1920)).images; return 'The picture of the screen follows.'; } };
      }
    }
  };
  // The older chats that match best, with their dates.
  function old(words) {
    const stem = w => w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w, q = [...new Set((words.toLowerCase().match(/[\p{L}\p{M}\p{N}]{2,}/gu) || []).filter(w => !/^(the|and|for|what|did|we|you|about|last|time|say|said|told|chat|when|was|is|my|me|in|on|of|to|a)$/.test(w)).map(stem))]; if (!q.length) return '';
    const l = chats().filter(c => c.id !== cur?.id).map(c => { const t = c.m.filter(m => m.c).map(m => (m.r === 'user' ? 'Owner: ' : 'You: ') + m.c).join('\n'), low = (c.title + '\n' + t).toLowerCase(); return { c, t, n: q.filter(w => low.includes(w)).length }; }).filter(x => x.n && x.n >= q.length / 2).sort((a, b) => b.n - a.n || b.c.t - a.c.t).slice(0, 4);
    return l.length ? Files.fit(l.map(x => ({ name: 'Chat from ' + new Date(x.c.t).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) + ': ' + x.c.title, text: x.t })), words, 3000).text : '';
  }
  Object.assign(Act.T, T);
  // "Good morning" starts the summary right away, without waiting for the AI to decide.
  const first = text => /^\W*(?:(?:hey|hi|hello|ok(?:ay)?)?\W*sagi\W+)?(?:good\s*morning|start my day|how(?: does|'s| is) my day(?: look(?:ing)?)?|what(?:'s| is) (?:my day like|important today))(?:\W+(?:sagi|today|to you|dear))*\W*$/i.test(text) ? { function: { name: 'day_summary', arguments: {} } } : null;

  function panel() { $('calOn').hidden = $('calDo').hidden = !hasCal; $('calForm').hidden = hasCal; $('calNote').textContent = ''; }
  async function openCal() { document.querySelectorAll('dialog[open]').forEach(d => d.close()); await load(); panel(); $('pCal').showModal(); }
  // ---- numbers for the creator. GitHub counts downloads in public; Sagi itself never reports who uses it.
  const TESTS = { win: 2, mac: 3 }; // each release is downloaded this often by its own automatic checks
  async function numbers() {
    const b = $('numB'); b.textContent = 'Counting...';
    try {
      const get = async u => { const r = await fetch('https://api.github.com/repos/Bhanu047/sagi-ai' + u); if (!r.ok) throw Error(); return r.json(); }, [rel, repo] = await Promise.all([get('/releases?per_page=100'), get('')]);
      const rows = rel.filter(r => /^v\d+$/.test(r.tag_name)).map(r => { const n = k => r.assets.find(a => a.name === k)?.download_count || 0; return { v: More.ver(+r.tag_name.replace('v', '')), d: new Date(r.published_at), win: Math.max(0, n('Sagi-Windows.zip') - TESTS.win), mac: Math.max(0, n('Sagi-Mac.tar.gz') - TESTS.mac) }; }), sum = k => rows.reduce((n, r) => n + r[k], 0), top = rows[0];
      b.textContent = ''; const big = el('div', 'nums'); for (const [n, t] of [[sum('win') + sum('mac'), 'downloads in total'], [sum('win'), 'Windows'], [sum('mac'), 'Mac'], [repo.stargazers_count, 'stars']]) { const x = el('div'); x.append(el('b', '', String(n)), el('span', '', t)); big.append(x); } b.append(big);
      if (top) b.append(el('p', 'hint', (top.win + top.mac) + (top.win + top.mac === 1 ? ' person has' : ' people have') + ' the newest version, ' + top.v + '. That is the best guess for how many use Sagi now, because each person downloads each update once.'));
      const u = el('ul', 'rows'); for (const r of rows.slice(0, 12)) { const l = el('li'); l.append(el('span', '', 'Version ' + r.v + ', ' + r.d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })), el('span', '', r.win + ' Windows, ' + r.mac + ' Mac')); u.append(l); } b.append(u);
      const p = el('p', 'hint', 'Automatic test downloads are already taken out. Visitors to your page: '), a = el('a', '', 'GitHub traffic'); a.href = 'https://github.com/Bhanu047/sagi-ai/graphs/traffic'; a.target = '_blank'; a.rel = 'noopener noreferrer'; p.append(a, '. Only you can open that one.'); b.append(p);
    } catch { b.textContent = 'The numbers could not be loaded. Check your internet connection and try again.'; }
  }
  function openNum() { document.querySelectorAll('dialog[open]').forEach(d => d.close()); set.owner = true; saveSet(); $('openNum').hidden = false; $('pNum').showModal(); numbers(); }

  async function begin() {
    await load();
    $('openNum').hidden = !set.owner; $('openNum').onclick = () => { document.body.classList.remove('nav'); openNum(); }; $('closeNum').onclick = () => $('pNum').close();
    $('openCal').onclick = () => { document.body.classList.remove('nav'); openCal(); }; $('closeCal').onclick = () => $('pCal').close();
    $('calForm').onsubmit = async e => { e.preventDefault(); const n = $('calNote'), b = $('calGo'); if (b.disabled) return; b.disabled = true; n.className = 'hint'; n.textContent = 'Connecting...';
      try { await call('caladd', { url: $('calUrl').value.trim() }); $('calUrl').value = ''; feed = null; await load(); panel(); toast('Your calendar is ready'); } catch (x) { n.className = 'err'; n.textContent = x.message; } b.disabled = false; };
    $('calOff').onclick = async () => { try { await call('caldel'); feed = null; toast('Calendar disconnected'); } catch (x) { toast(x.message); } await load(); panel(); };
    $('town').value = set.town || ''; $('town').onchange = e => { set.town = e.target.value.trim(); delete set.loc; saveSet(); };
    // Stay near the clock after closing: only Sagi's own window can do this.
    const w = window.chrome?.webview; $('trayRow').hidden = !w; const tell = () => w?.postMessage('stay:' + (set.tray ? 1 : 0)); $('tray').checked = !!set.tray; tell();
    $('tray').onchange = e => { set.tray = e.target.checked; saveSet(); tell(); More.startup?.(); if (set.tray) toast('When you close Sagi, she waits near the clock'); };
  }
  // What is still to come today, or null without a calendar.
  const today = async sig => { if (!hasCal) return null; const r = range('today', 1); return Cal.between(await events(sig), Math.max(+r.from, Date.now() - 36e5), +r.to); };
  return { today, begin, first, openCal, openNum, range, old, tray: on => { if (!window.chrome?.webview || set.tray === on) return; set.tray = on; saveSet(); $('tray').checked = on; window.chrome.webview.postMessage('stay:' + (on ? 1 : 0)); }, get on() { return hasCal; }, set on(v) { hasCal = v; } };
})();
