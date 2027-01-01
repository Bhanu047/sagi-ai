'use strict';
// Sagi speaks up by herself: a meeting that starts soon, and an email from somebody the owner is waiting for.
// "Tell me when Raj emails me", "Warn me 15 minutes before meetings". Only reading; no AI decides, so nothing is made up.
const Alert = (() => {
  const get = () => set.alert ||= { before: 10, people: [], all: false, told: [], top: {} };
  const list = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l.at(-1), cap = s => s.replace(/(^|[\s-])\p{L}/gu, c => c.toUpperCase());
  const ROBOT = /no-?reply|do-?not-?reply|newsletter|notif|marketing|mailer|promo|offers?@|deals?@|news@|info@|updates?@|alerts?@|digest|unsubscribe|support@|hello@|team@|billing@/i;
  const URGENT = /\b(?:urgent|asap|important|interview|offer letter|deadline|today|tomorrow|emergency|action (?:required|needed)|final notice|overdue|appointment)\b/i;
  const locked = () => { try { return typeof Lock !== 'undefined' && Lock.on && Lock.on(); } catch { return false; } };
  const online = p => !p || /https?:|zoom|meet\.google|teams|webex|online|phone|call/i.test(p);
  // Which meetings need a word now? One with a real place needs time for the way there.
  function meetings(events, a = get(), now = Date.now()) {
    if (!a.before) return []; const o = []; for (const e of events || []) { if (e.day) continue; const k = +e.start + '|' + e.title.slice(0, 40), go = !online(e.place), m = Math.round((e.start - now) / 6e4); if (m < 0 || m > (go ? Math.max(30, a.before) : a.before) || a.told.includes(k)) continue;
      o.push([k, (m < 1 ? 'Now: ' : 'In ' + m + (m === 1 ? ' minute: ' : ' minutes: ')) + e.title.slice(0, 100) + (go ? ', at ' + e.place.split(/[,\n]/)[0].slice(0, 60) + '. Time to go.' : '.')]); } return o;
  }
  // Lines of the mailbox: "id 1-inbox-77 | From: Raj Rao <raj@x.com> | Dinner". Gives what is worth saying, and the newest number.
  function mails(text, top, a = get()) {
    const o = []; let max = top || 0; for (const m of text.matchAll(/^id \S+-(\d+) \| From: (.*?) \| (.*)$/gm)) { const n = +m[1]; max = Math.max(max, n); if (!top || n <= top) continue; const from = m[2], low = from.toLowerCase(), who = from.replace(/<[^>]*>/g, '').replace(/["']/g, '').trim() || from.replace(/[<>]/g, '');
      const known = a.people.some(p => p.split(' ').every(w => low.includes(w))); if (known || a.all && !ROBOT.test(from) && URGENT.test(m[3])) o.push((known ? '' : 'It looks important. ') + who.slice(0, 60) + ' sent you an email: ' + m[3].slice(0, 100) + '.'); } return { say: o.slice(0, 3), top: max };
  }
  const waitsFor = t => /^(?:he|she|they|it|someone|anyone|somebody|i|you|the|a|an)$/.test(t);
  function order(text) {
    const t = text.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[?.! ]+$/, '').replace(/^(?:(?:hey|hi|ok|okay|please|can you|could you|will you|and|sagi)[ ,]+)+/, '').replace(/[ ,]+please$/, ''), a = get(); let m; if (t.length > 130) return null;
    const TELL = '(?:tell|let|notify|alert|inform|warn|ping)(?: me)?(?: know)?', box = () => Act.readable().length ? '' : ' Connect your email first: press Email on the left.';
    if (m = new RegExp('^' + TELL + ' (?:when|if|as soon as|once|whenever) (?:i (?:get|receive|have) (?:an? |any )?(?:new )?(?:e-?mail|mail|message)s? from (.{2,50})|(.{2,50}?) (?:e-?mails?|writes?|mails?|replies|reply|answers|sends)(?: to)?(?: me)?(?: (?:back|an? (?:e-?mail|mail|message)))?)$').exec(t)) {
      const n = (m[1] || m[2]).replace(/^(?:my|the) /, '').replace(/'s$/, '').trim(); if (waitsFor(n)) return null; if (!a.people.includes(n)) a.people.push(n); saveSet(); return 'Okay. I tell you when ' + cap(n) + ' sends an email.' + (box() || ' I look every five minutes.'); }
    if (new RegExp('^' + TELL + ' (?:about|when i get|if i get|of) (?:an? |any |all )?(?:new )?(?:important|urgent) (?:e-?mails?|mails?)$').test(t)) { a.all = true; saveSet(); return 'Okay. When a person sends you something that looks important, I tell you.' + (box() || ' I look every five minutes.'); }
    if (m = /^(?:stop|don't|do not|no longer) (?:telling|tell|alerting|alert|notifying|notify|watching|watch)(?: me)?(?: (?:about|for|when))? (.{2,60})$/.exec(t)) { const w = m[1]; if (/important|urgent/.test(w) && /mail/.test(w)) { a.all = false; saveSet(); return 'Okay. No more messages about important emails.'; } if (/^(?:my )?(?:meetings?|calendar|appointments?)$/.test(w)) { a.before = 0; saveSet(); return 'Okay. No more warnings before meetings.'; }
      const p = a.people.find(p => w.includes(p)); if (p) { a.people = a.people.filter(x => x !== p); saveSet(); return 'Okay. I no longer watch for emails from ' + cap(p) + '.'; } return null; }
    if (m = /^(?:warn|remind|tell|alert|notify) me (?:(\d{1,3}|half an?|an?|one|five|ten|fifteen|twenty|thirty) (minutes?|mins?|hours?) )?before (?:(?:all|every|each|my|any) )*(?:meetings?|appointments?|events?|calls?)$/.exec(t)) { const n = { 'half a': .5, 'half an': .5, a: 1, an: 1, one: 1, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30 }[m[1]] ?? +(m[1] || 10); a.before = Math.min(180, Math.max(1, Math.round(n * (/^h/.test(m[2] || '') ? 60 : 1)))); saveSet(); return 'Okay. I warn you ' + a.before + (a.before === 1 ? ' minute' : ' minutes') + ' before every meeting in your calendar.' + (Life.on ? '' : ' Connect your calendar first: press Calendar on the left.'); }
    if (/^(?:who|what) (?:do|are) you (?:watch(?:ing)?|look(?:ing)?|wait(?:ing)?)(?: (?:for|out for))?$|^what do you tell me about$/.test(t)) return (a.people.length ? 'I tell you when ' + list(a.people.map(cap)) + (a.people.length > 1 ? ' send' : ' sends') + ' an email. ' : '') + (a.all ? 'I also tell you about emails that look important. ' : '') + (a.before ? 'I warn you ' + a.before + ' minutes before a meeting.' : 'I do not warn you before meetings.');
    return null;
  }
  // Shown on the desktop, and said aloud when nobody is talking. At night only shown.
  function tell(l) { if (locked()) return; const t = l.join(' '); More.notify(t); toast(t); const h = new Date().getHours(); if (!conv && !job && !rec && !Meeting.on && h >= 7 && h < 22) say(t); }
  let last = 0, busy1 = false;
  async function tick() {
    if (busy1 || locked()) return; busy1 = true; const a = get();
    try {
      const l = Life.on && a.before ? meetings(await Life.today().catch(() => null)) : [], o = l.map(x => x[1]);
      let tops = null, checked = false;
      if ((a.people.length || a.all) && Date.now() - last > 29e4) {
        tops = {};
        for (const b of Act.readable()) try { const r = mails(await Act.unread(b), a.top[b.email]); tops[b.email] = r.top || 1; o.push(...r.say); } catch { }
        checked = true;
      }
      // The app can lock while this waits for email or calendar. Do not mark anything as told then.
      if (locked()) return;
      if (checked) { last = Date.now(); Object.assign(a.top, tops); }
      for (const [k] of l) a.told.push(k); a.told = a.told.slice(-60);
      if (l.length || o.length) { saveSet(); } if (o.length) tell(o);
    } catch { } finally { busy1 = false; }
  }
  function begin() { get(); setInterval(tick, 60000); setTimeout(tick, 15000); }
  return { begin, order, meetings, mails, tick };
})();
