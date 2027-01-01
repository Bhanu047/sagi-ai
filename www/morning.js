'use strict';
// The morning call: at the owner's time Sagi speaks first. Weather, plans, reminders and the emails from people.
// Everything comes straight from the calendar, the list and the mailbox. No AI writes it, so nothing is made up.
const Morning = (() => {
  const two = n => String(n).padStart(2, '0'), key = d => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()), LATE = 3 * 36e5;
  const get = () => set.call || { h: 8, mi: 0, days: [0, 1, 2, 3, 4, 5, 6], off: true, last: '' };
  const locked = () => { try { return typeof Lock !== 'undefined' && Lock.on && Lock.on(); } catch { return false; } };
  const clock = (h, mi) => (h % 12 || 12) + (mi ? ':' + two(mi) : '') + (h < 12 ? ' AM' : ' PM');
  const often = c => { const s = [...c.days].sort().join(''); return s === '0123456' ? 'every day' : s === '12345' ? 'Monday to Friday' : s === '06' ? 'on weekends' : 'every ' + c.days.map(d => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d]).join(' and '); };
  // Due from its time until three hours later: a computer that wakes up at 9 still gives the call of 8.
  function due(c, now = new Date()) { if (!c || c.off || c.last === key(now) || !c.days.includes(now.getDay())) return false; const t = new Date(now); t.setHours(c.h, c.mi, 0, 0); return now >= t && now - t < LATE; }
  function save(c) { set.call = c; if (due(c)) c.last = key(new Date()); saveSet(); if (!c.off) Life.tray(true); } // a time that has passed today starts tomorrow
  const list = (l, more) => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + (more ? ', ' : ' and ') + l.at(-1);
  // "Weather for Dallas, Texas...\nNow: 31.2 °F, feels like ..., clear sky, wind ...\nThursday...: clear sky, high 50 °F, low 30 °F, chance ... 2%"
  function weather(text) {
    const l = text.split('\n'), now = /^Now: (-?[\d.]+) \S+, feels like (-?[\d.]+) \S+, (.+?), wind/.exec(l[1] || ''), d = /: (.+?), high (-?[\d.]+) \S+, low (-?[\d.]+) \S+, chance of rain or snow (\d+)%/.exec(l[2] || ''); if (!now) return '';
    const n = x => Math.round(+x), deg = x => (n(x) < 0 ? 'minus ' : '') + Math.abs(n(x)); return 'It is ' + deg(now[1]) + ' degrees outside, ' + now[3] + '.' + (d ? ' Today goes up to ' + deg(d[2]) + (+d[4] >= 30 ? ', with a ' + d[4] + ' percent chance of rain or snow. Take an umbrella' : '') + '.' : '');
  }
  const ROBOT = /no-?reply|do-?not-?reply|newsletter|notification|marketing|mailer|promo|offers?@|deals?@|news@|info@|updates?@|alerts?@|digest|unsubscribe/i;
  // Lines of the mailbox: "id 1-inbox-7 | From: Asha Rao <asha@x.com> | Dinner on Friday"
  function mail(texts) {
    let total = 0; const from = []; for (const t of texts) { total += +(/^(\d+) unread/.exec(t) || [])[1] || 0; for (const m of t.matchAll(/^id \S+ \| From: (.*?) \| (.*)$/gm)) if (!ROBOT.test(m[1])) from.push({ who: m[1].replace(/<[^>]*>/g, '').replace(/["']/g, '').trim() || m[1].replace(/[<>]/g, '').split('@')[0], what: m[2].replace(/\s+/g, ' ').trim().slice(0, 70) }); }
    if (!total) return 'No new email.'; const f = from.slice(0, 3); return 'You have ' + total + (total > 1 ? ' new emails' : ' new email') + '.' + (f.length ? ' ' + (from.length > 3 ? 'The newest from people: ' : 'From people: ') + f.map(x => x.who + ', about "' + x.what + '"').join('. ') + '.' : ' None of the newest looks personal.');
  }
  async function words() {
    const now = new Date(), stop = AbortSignal.timeout ? AbortSignal.timeout(25000) : undefined, safe = async (f, bad) => { try { return await f(); } catch { return bad; } }, h = now.getHours();
    const start = (h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening') + (set.name ? ', ' + set.name : '') + '. It is ' + clock(h, now.getMinutes()) + ' on ' + now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) + '.';
    const boxes = Act.readable(), [w, plan, post] = await Promise.all([
      safe(async () => weather((await More.weather(set.town || '', stop)).text), 'Tell me your town, like "I live in Dallas, Texas", and tomorrow I add the weather.'),
      safe(async () => { const l = await Life.today(stop); return !l ? '' : l.length ? 'You have ' + (l.length > 1 ? l.length + ' things' : 'one thing') + ' in your calendar: ' + list(l.slice(0, 5).map(e => e.title.slice(0, 80) + (e.day ? '' : ' at ' + clock(e.start.getHours(), e.start.getMinutes())))) + '.' : 'Your calendar is free today.'; }, 'I could not read your calendar just now.'),
      boxes.length ? safe(async () => mail(await Promise.all(boxes.map(b => Act.unread(b, stop)))), 'I could not read your email just now.') : '']);
    const end = new Date(now); end.setHours(23, 59, 59, 999); const todo = (set.tasks || []).filter(t => !t.done && !t.bill && t.due && t.due <= end).sort((a, b) => a.due - b.due), late = todo.filter(t => t.due < now).length;
    const rem = todo.length ? 'You have ' + (todo.length > 1 ? todo.length + ' reminders' : 'one reminder') + ' today: ' + list(todo.slice(0, 5).map(t => { const d = new Date(t.due); return t.text.slice(0, 80) + (t.due < now ? '' : ' at ' + clock(d.getHours(), d.getMinutes())); })) + '.' + (late ? ' ' + (late > 1 ? late + ' of them are' : 'One of them is') + ' already late.' : '') : 'No reminders for today.';
    const money = Bills.soon().map(x => x + '.').join(' '); return [start, w, plan, rem, money, post].filter(Boolean).join(' ');
  }
  let running = false;
  async function ring() {
    if (running || locked() || conv || job || rec || Meeting.on) return false; running = true;
    try {
      const t = await words(); if (locked() || conv || job || rec) return false; const typing = $('box').value.trim();
      const chat = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: 'Morning call, ' + new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), m: [{ r: 'user', c: 'Good morning Sagi' }, { r: 'assistant', c: t }], t: Date.now() };
      saveChat(chat); if (document.hidden || !document.hasFocus()) More.notify('Good morning' + (set.name ? ' ' + set.name : '') + '. Your morning call.');
      // Someone is writing: then only the voice, and their words stay where they are.
      if (typing) { list1(); say(t); } else { document.querySelectorAll('dialog[open]').forEach(d => d.close()); open(chat.id); converse(null, t); } return true;
    } finally { running = false; }
  }
  const list1 = () => { try { globalThis.list?.(); } catch { } };
  async function tick() { const c = set.call; if (!due(c) || running || conv || job || rec || Meeting.on) return; if (await ring()) { c.last = key(new Date()); saveSet(); } }
  // "Morning call at 7:30", "call me every weekday morning at 8", "turn off the morning call", "morning call now"
  function order(text) {
    if (/^\W*(?:(?:please|sagi|ok|okay)[ ,]+)*(?:stop|don'?t|do not|no more) call(?:ing|s)?(?: me)?(?: (?:every|each|in the) (?:morning|day))[.! ]*$/i.test(text)) text = 'stop the morning call';
    const t = text.toLowerCase().replace(/[?.! ]+$/, '').replace(/^(?:(?:hey|hi|ok|okay|please|can you|could you|will you|i want you to|i want|sagi|and|so|uh|um)[ ,]+)+/, '').replace(/[ ,]+please$/, ''), C = '(?:morning|wake[- ]?up|daily) (?:phone )?(?:call|calls|briefing|brief|summary|report)', me = '(?:call|speak to|talk to|brief) me (?:every|each) (?:single )?(?:week ?day |day in the )?(?:morning|day|week ?day)s?';
    if (t.length > 110 || /^what(?:'s| is| are)\b/.test(t) || !new RegExp('\\b(?:' + C + '|' + me + ')\\b').test(t) || /\b(?:remind|mom|dad|about|why|how (?:do|does|can))\b/.test(t)) return null; const c = get();
    if (/^(?:stop|cancel|turn off|switch off|disable|delete|remove|no more|end)\b|\boff$/.test(t)) { if (c.off) return 'The morning call is already off.'; save({ ...c, off: true }); return 'Okay. No more morning calls.'; }
    if (/^(?:what time|when|do i have|is (?:the|my|there))\b/.test(t)) return c.off ? 'The morning call is off. Say "Morning call at 8" to turn it on.' : 'Your morning call comes ' + often(c) + ' at ' + clock(c.h, c.mi) + '.';
    const digits = /\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|noon|half|quarter)\b/.test(t); if (!digits && (/\bnow$/.test(t) || new RegExp('^(?:(?:start|give me|do|play|run|test|try)(?: the| my| a)? )?' + C + '$').test(t))) { setTimeout(ring, 900); return 'One moment.'; }
    const r = More.repeats((/\b(?:every|each|daily)\b|on week/.test(t.replace(/daily (?=call|brief|summ|rep)/, '')) ? '' : 'every day ') + t.replace(/\b(?:to|for) (?=\d|half|quarter|six|seven|eight|nine|ten|five)/, 'at ').replace(/\bmornings?\b(?! at)/, ' ').replace(/\bevery +(?=at\b|$)/, 'every day ')); const d = r?.rep, days = d?.d || c.days;
    let h = digits && d && d.h != null ? d.h : c.h, mi = digits && d && d.h != null ? d.mi : c.mi; if (digits && h >= 12 && !/\b(?:p\.?m|noon|evening|night|afternoon|1[2-9]|2[0-3])\b/.test(t)) h -= 12;
    const n = { h, mi, days: /\b(?:every|each|week)/.test(t) ? days : c.off ? [0, 1, 2, 3, 4, 5, 6] : c.days, off: false, last: '' }; save(n); return 'Okay. I will call you ' + often(n) + ' at ' + clock(h, mi) + ', with the weather, your calendar, your reminders and your email. Keep the computer awake, Sagi open or waiting near the clock, and the sound on.';
  }
  function draw() { const c = get(); $('mcOn').checked = !c.off; $('mcAt').value = two(c.h) + ':' + two(c.mi); const s = [...c.days].sort().join(''); $('mcDays').value = s === '12345' ? 'work' : s === '06' ? 'end' : 'all'; $('mcMore').hidden = c.off; }
  function begin() {
    const ch = () => { const [h, mi] = ($('mcAt').value || '08:00').split(':').map(Number); save({ h, mi, days: { all: [0, 1, 2, 3, 4, 5, 6], work: [1, 2, 3, 4, 5], end: [6, 0] }[$('mcDays').value], off: !$('mcOn').checked, last: '' }); draw(); };
    $('mcOn').onchange = $('mcAt').onchange = $('mcDays').onchange = ch; $('mcTry').onclick = () => { if (job || conv) return toast('Wait for Sagi to finish first.'); $('pDaily').close(); ring(); };
    setInterval(tick, 15000); setTimeout(tick, 8000);
  }
  return { begin, due, order, words, weather, mail, draw, set: (h, mi, days) => save({ h, mi, days, off: false, last: '' }) };
})();
