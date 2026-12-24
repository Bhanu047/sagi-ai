'use strict';
// Bills, important dates and spending. "My rent is 1,450 dollars on the 1st", "My passport ends in March 2027",
// "I spent 40 dollars on food". Sagi only remembers and warns. She never pays, and keeps no card or account numbers.
const Bills = (() => {
  const MONTH = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'], two = n => String(n).padStart(2, '0'), key = d => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()), day0 = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate()), at = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
  const M = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)', mon = s => MONTH.findIndex(m => m.startsWith(s.slice(0, 3).toLowerCase()));
  const ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30, last: 31 };
  const CUR = { '$': '$', dollar: '$', usd: '$', buck: '$', '\u20b9': '\u20b9', rupee: '\u20b9', rs: '\u20b9', inr: '\u20b9', '\u20ac': '\u20ac', euro: '\u20ac', eur: '\u20ac', '\u00a3': '\u00a3', pound: '\u00a3', gbp: '\u00a3' };
  const money = (a, c) => c + (Number.isInteger(a) ? a.toLocaleString('en-US') : a.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const cap = s => s.replace(/^./u, c => c.toUpperCase()), data = () => { if (!Array.isArray(set.bills)) set.bills = []; if (!Array.isArray(set.spent)) set.spent = []; return set.bills; };
  const usual = () => data().map(b => b.cur).concat(set.spent.map(s => s.cur)).filter(Boolean).at(-1) || (/-IN\b/.test(globalThis.navigator?.language || '') ? '\u20b9' : /-GB\b/.test(globalThis.navigator?.language || '') ? '\u00a3' : '$');
  const sums = l => { const o = {}; for (const x of l) if (x.a) o[x.cur] = Math.round(((o[x.cur] || 0) + x.a) * 100) / 100; return Object.entries(o).map(([c, a]) => money(a, c)).join(' and '); };
  // Finds "1,450 dollars" or "$40.50" and gives back what is left of the sentence.
  function amount(t) {
    const m = /(\$|\u20b9|\u20ac|\u00a3|\brs\.? ?)\s*(\d[\d,]*(?:\.\d{1,2})?)( ?(?:k|lakhs?))?\b|\b(\d[\d,]*(?:\.\d{1,2})?)( ?(?:k|lakhs?|thousand|hundred))? ?(dollars?|usd|bucks?|rupees?|rs|inr|euros?|eur|pounds?|gbp|\u20ac|\u20b9)(?![a-z])(?: and (\d{1,2}) cents)?/i.exec(t); if (!m) return null;
    const big = (m[3] || m[5] || '').trim().toLowerCase(), a = +(m[2] || m[4]).replace(/,/g, '') * (/^k|thousand/.test(big) ? 1e3 : /^lakh/.test(big) ? 1e5 : /^hundred/.test(big) ? 100 : 1) + (+m[7] || 0) / 100, c = (m[1] || m[6]).trim().toLowerCase().replace(/\.$/, '').replace(/s$/, x => /^rs/i.test(m[1] || m[6]) ? 's' : '');
    return a > 0 && a < 1e10 ? { a, cur: CUR[c] || CUR[c.replace(/s$/, '')] || usual(), rest: (t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length)).replace(/\s+/g, ' ') } : null;
  }
  const real = (y, m, d) => { const x = new Date(y, m, d); return x.getMonth() === m && x.getDate() === d ? x : null; };
  // A calendar date with or without the year. "March 2027" is the last day of that month.
  function date(t, now = new Date()) {
    let m, d = null; const next = (mo, dd) => { let x = real(now.getFullYear(), mo, dd); if (!x || x < day0(now)) x = real(now.getFullYear() + 1, mo, dd); return x; }, cut = m => (t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length)).replace(/\s+/g, ' ');
    if (m = new RegExp('\\b(?:on |by )?(?:the )?' + M + '\\.? (?:the )?(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,? (20\\d\\d))?', 'i').exec(t)) d = m[3] ? real(+m[3], mon(m[1]), +m[2]) : next(mon(m[1]), +m[2]);
    else if (m = new RegExp('\\b(?:on |by )?(?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ' + M + '\\b(?:,? (20\\d\\d))?', 'i').exec(t)) d = m[3] ? real(+m[3], mon(m[2]), +m[1]) : next(mon(m[2]), +m[1]);
    else if (m = new RegExp('\\b(?:in |at the end of |by )?' + M + ',? (?:of )?(20\\d\\d)\\b', 'i').exec(t)) d = new Date(+m[2], mon(m[1]) + 1, 0);
    else if (m = /\b(20\d\d)-(\d{1,2})-(\d{1,2})\b/.exec(t)) d = real(+m[1], +m[2] - 1, +m[3]);
    else if (m = /\b(?:on )?(\d{1,2})[\/.](\d{1,2})[\/.]((?:20)?\d\d)\b/.exec(t)) { const us = +m[2] > 12 || +m[1] <= 12 && !/-(?!US\b)[A-Z]{2}\b/.test(globalThis.navigator?.language || 'en-US'); d = real(+m[3] < 100 ? 2000 + +m[3] : +m[3], (us ? +m[1] : +m[2]) - 1, us ? +m[2] : +m[1]); }
    else if (m = new RegExp('\\b(?:in |at the end of )' + M + '\\b', 'i').exec(t)) { d = new Date(now.getFullYear(), mon(m[1]) + 1, 0); if (d < day0(now)) d = new Date(now.getFullYear() + 1, mon(m[1]) + 1, 0); }
    else if (m = /\b(?:in|after) (\d{1,3}|a|one|two|three|four|five|six) (day|week|month|year)s?\b/i.exec(t)) { const n = +m[1] || { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 }[m[1].toLowerCase()], u = m[2].toLowerCase()[0]; d = day0(now); u === 'd' ? d.setDate(d.getDate() + n) : u === 'w' ? d.setDate(d.getDate() + 7 * n) : u === 'm' ? d.setMonth(d.getMonth() + n) : d.setFullYear(d.getFullYear() + n); }
    else if (m = /\btomorrow\b/i.exec(t)) { d = day0(now); d.setDate(d.getDate() + 1); }
    return d ? { d, rest: cut(m) } : null;
  }
  function monthly(t) { const o = Object.keys(ORD).join('|'), m = new RegExp('\\b(?:(?:due |paid )?(?:every|each) month )?(?:due )?(?:on |by )(?:the )?(?:(\\d{1,2})(?:st|nd|rd|th)|(' + o + ')(?: day)?)\\b(?: (?:day )?of (?:every|each|the) month| every month| each month)?|\\b(\\d{1,2})(?:st|nd|rd|th) of (?:every|each|the) month\\b', 'i').exec(t); if (!m) return null; const d = +(m[1] || m[3]) || ORD[m[2].toLowerCase()]; return d >= 1 && d <= 31 ? { day: d, rest: (t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length)).replace(/\s+/g, ' ') } : null; }
  // The next day it has to be paid. An unpaid one stays for ten days, as late.
  function due(b, now = new Date()) {
    if (b.date) { let d = at(b.date); if (b.rep === 'year') { const late = day0(now); late.setDate(late.getDate() - 10); while (d < late || b.paid && b.paid >= key(d)) d = new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()); } return b.paid && b.paid >= key(d) ? null : d; }
    const late = day0(now); late.setDate(late.getDate() - 10); for (let i = -1; i < 4; i++) { const y = now.getFullYear(), m = now.getMonth() + i, last = new Date(y, m + 1, 0).getDate(), d = new Date(y, m, Math.min(b.day, last)); if (d >= late && !(b.paid && b.paid >= key(d)) && key(d) >= b.from) return d; } return null;
  }
  const left = (d, now = new Date()) => Math.round((day0(d) - day0(now)) / 864e5), inDays = n => n < -1 ? -n + ' days late' : n === -1 ? 'one day late' : n === 0 ? 'today' : n === 1 ? 'tomorrow' : 'in ' + n + ' days';
  const nice = d => d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
  const line = (b, d = due(b)) => !d ? '' : b.kind === 'end' ? 'Your ' + b.name + (left(d) < 0 ? ' ended on ' + nice(d) : ' ends ' + (left(d) < 2 ? inDays(left(d)) : inDays(left(d)) + ', on ' + nice(d))) : cap(b.name) + (b.a ? ', ' + money(b.a, b.cur) + ',' : '') + ' is ' + (left(d) < 0 ? inDays(left(d)) : 'due ' + inDays(left(d)));
  const WARN = { end: [90, 30, 7, 1, 0], bill: [3, 0] };
  // Warnings become normal reminders at 9 in the morning, so they also come when the window is closed.
  // All of them are planned at once. They do not fill the to-do list: the bills have their own place there.
  function warn(now = new Date()) {
    const T = set.tasks ||= [], n0 = T.length; set.tasks = T.filter(t => !(t.bill && (t.done || t.fired) && t.due < now - 864e5)); let any = set.tasks.length !== n0;
    for (const b of data()) {
      const d = due(b, now); if (!d || b.told === key(d)) continue; forget(b); b.told = key(d); any = true;
      for (const s of WARN[b.kind]) { const when = new Date(d); when.setDate(when.getDate() - s); when.setHours(9, 0, 0, 0); if (when <= now) continue; More.addT(b.kind === 'end' ? 'Your ' + b.name + ' ends ' + inDays(s) + (s > 1 ? ', on ' + nice(d) : '') : cap(b.name) + (b.a ? ', ' + money(b.a, b.cur) + ',' : '') + ' is due ' + inDays(s), +when).bill = b.id; }
    }
    if (any) { saveSet(); More.sync?.(); }
  }
  const soon = (days = 3) => data().map(b => [b, due(b)]).filter(([b, d]) => d && left(d) <= (b.kind === 'end' ? 30 : days)).sort((x, y) => x[1] - y[1]).map(([b, d]) => line(b, d)).slice(0, 4);
  const same = (n, x) => { n = n.toLowerCase(); x = x.toLowerCase(); return n === x || n.includes(x) || x.includes(n); }, clean = s => s.replace(/\b(?:my|our|the|a|an|bill|bills|payment|payments|is|are|costs?|of|for|due|every month|each month|a month|per month|monthly|and|that|it|to|i pay|i have to pay|pay|remember|please|add|new|on|date|expiry|expiration)\b/gi, ' ').replace(/[^\p{L}\p{M}\p{N}&' -]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 50), find = n => { n = clean(n); return n ? data().find(b => b.name.toLowerCase() === n.toLowerCase()) || data().find(b => same(b.name, n)) : null; };
  function put(b) { const l = data(), i = l.findIndex(x => x.name.toLowerCase() === b.name.toLowerCase() && x.kind === b.kind); if (i >= 0) { forget(l[i]); b.id = l[i].id; b.paid = l[i].paid; l[i] = b; } else l.push(b); saveSet(); warn(); }
  const forget = b => { set.tasks = (set.tasks || []).filter(t => t.bill !== b.id); };
  function addBill(name, a, cur, when) { const b = { id: 'b' + fid(), kind: 'bill', name, a: a || 0, cur: cur || usual(), from: key(day0()), ...when }; put(b); const d = due(b); return 'Saved: ' + b.name + (a ? ', ' + money(a, b.cur) : '') + ', ' + (b.day ? 'every month on the ' + nth(b.day) : (b.rep === 'year' ? 'every year on ' : 'on ') + nice(d || at(b.date))) + '. I will warn you 3 days before, and on the day.'; }
  function addEnd(name, d) { put({ id: 'b' + fid(), kind: 'end', name, date: key(d) }); const n = left(d); return 'Saved: your ' + name + ' ends on ' + nice(d) + (n < 0 ? '. That is already over.' : '. I will warn you ' + (n > 90 ? '90, 30 and 7 days before.' : n > 30 ? '30 and 7 days before.' : n > 7 ? '7 days before, and the day before.' : 'again before that day.')); }
  const nth = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  function paid(b) { const d = due(b); b.paid = key(d || day0()); b.told = ''; forget(b); if (b.a) set.spent.push({ t: Date.now(), a: b.a, cur: b.cur, what: b.name }); saveSet(); warn(); const n = due(b); return 'Good. ' + cap(b.name) + ' is paid' + (n ? '. The next one is on ' + nice(n) + '.' : '.'); }
  function spend(a, cur, what) { set.spent.push({ t: Date.now(), a, cur, what: what.slice(0, 60) }); set.spent = set.spent.slice(-5000); saveSet(); const d = new Date(); return 'Saved: ' + money(a, cur) + ' for ' + what + '. This month you spent ' + sums(period('month')[0]) + '.'; }
  function period(t) { const n = day0(), f = new Date(n); let w = 'this month', to = Infinity; if (/\btoday\b/.test(t)) w = 'today'; else if (/\byesterday\b/.test(t)) { w = 'yesterday'; f.setDate(f.getDate() - 1); to = +n; } else if (/\bweek\b/.test(t)) { w = 'in the last 7 days'; f.setDate(f.getDate() - 6); } else if (/\blast month\b/.test(t)) { w = 'last month'; f.setDate(1); to = +f; f.setMonth(f.getMonth() - 1); } else if (/\byear\b/.test(t)) { w = 'this year'; f.setMonth(0, 1); } else f.setDate(1); return [set.spent.filter(s => s.t >= +f && s.t < to), w]; }
  const listText = () => { const l = data().map(b => [b, due(b)]).filter(x => x[1]).sort((x, y) => x[1] - y[1]), b = l.filter(([x]) => x.kind === 'bill'), e = l.filter(([x]) => x.kind === 'end'), m = sums(data().filter(x => x.kind === 'bill' && x.day)); return !l.length ? 'You have no bills or dates yet. Say "My rent is 1,450 dollars on the 1st" or "My passport ends in March 2027".' : (b.length ? 'Your bills:\n\n' + b.map(([x, d]) => '- ' + line(x, d) + (left(d) > 1 ? ', on ' + nice(d) : '')).join('\n') + (m ? '\n\nEvery month that is ' + m + '.' : '') : '') + (e.length ? (b.length ? '\n\n' : '') + 'Important dates:\n\n' + e.map(([x, d]) => '- ' + line(x, d)).join('\n') : ''); };
  const BILL = /\b(?:bills?|rent|due|loan|mortgage|emi|insurance|subscription|membership|electricity|electric|internet|wi-?fi|phone|mobile|water|gas|credit card|tuition|fees?|tax(?:es)?|netflix|spotify|prime|premium|payment|instal?lment|i (?:have to |need to )?pay)\b/;
  function order(text) {
    let t = text.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[?.! ]+$/, '').replace(/^(?:(?:hey|hi|ok|okay|please|can you|could you|will you|and|so|uh|um|sagi|yes|remember that|remember|save that|note that)[ ,:]+)+/, '').replace(/[ ,]+(?:please|sagi)$/, ''), m; if (t.length > 160 || /\b(?:remind me|set a|alarm|timer)\b/.test(t)) return null; data();
    // Questions
    if (/^(?:what|which|show|list|tell me|do i have|are there|any|when are)\b.*\b(?:bills?|payments?)\b(?!.*\b(?:email|mail|file|pdf|gates|clinton)\b)/.test(t) && !/\bhow\b|^what(?:'s| is) an?\b/.test(t)) return listText();
    if (/^(?:what|which|show|list|tell me)\b.*\b(?:expir\w+|ends? soon|run(?:s|ning)? out|important dates|documents? end)\b/.test(t) && t.length < 60) return listText();
    if (/^how much\b.*\bbills?\b/.test(t)) { const s = sums(data().filter(x => x.kind === 'bill' && x.day)); return s ? 'Your monthly bills are ' + s + '.' : 'You have no monthly bills with an amount yet.'; }
    if (m = /^(?:how much|what) (?:money )?(?:did|have|do) i (?:already )?(?:spend|spent|pay|paid)(?: money)?(.*)$/.exec(t)) { const [l, w] = period(m[1]), on = (/\b(?:on|for|at) (?!this|last|the last|today|my)([\p{L}\p{M} ]{2,30}?)(?: (?:this|last|today|yesterday|in|so far).*)?$/u.exec(m[1]) || [])[1], k = on ? l.filter(s => same(s.what, on)) : l; if (!k.length) return on ? 'I have nothing saved for ' + on + ' ' + w + '.' : 'You have not told me about any spending ' + w + '. Say "I spent 40 dollars on food".'; const by = {}; for (const s of k) (by[s.what.toLowerCase()] ||= []).push(s); const top = Object.entries(by).map(([n, x]) => [n, x, x.reduce((q, y) => q + y.a, 0)]).sort((x, y) => y[2] - x[2]).slice(0, 6); return 'You spent ' + sums(k) + (on ? ' on ' + on : '') + ' ' + w + '.' + (!on && top.length > 1 ? '\n\n' + top.map(([n, x]) => '- ' + cap(n) + ': ' + sums(x)).join('\n') : ''); }
    if (m = /^(?:when|what day|what date) (?:does|do|is|will|are)(?: my| the| our)? (.{2,40}?) (?:expires?|expiring|end(?:s|ing)?|run out|due|to be renewed)$/.exec(t) || /^when do i (?:have to |need to )?(?:pay|renew) (?:my |the |our )?(.{2,40})$/.exec(t)) { const b = find(m[1]); return b ? (due(b) ? line(b) + (b.kind === 'bill' && left(due(b)) > 1 ? ', on ' + nice(due(b)) : '') + '.' : cap(b.name) + ' is already paid.') : null; }
    if (/^(?:what|which|how|why|when|who|where|is|are|does|do|did|can|should|if)\b/.test(t)) return null;
    // "Delete the internet bill"
    if (m = /^(?:delete|remove|cancel|forget|stop)(?: the| my| our)? (.{2,40}?)(?: bill| payment| date| from (?:my |the )?(?:bills?|dates|list of bills))$/.exec(t)) { const b = find(m[1]); if (b) { set.bills = set.bills.filter(x => x !== b); forget(b); saveSet(); return 'Okay. I removed ' + b.name + '.'; } if (!/\b(?:email|mail|file|photo|message|reminder|about)\b/.test(m[1]) && /bill|payment$/.test(t)) return 'I have no bill called ' + m[1] + '.'; return null; }
    if (/^(?:delete|remove|undo|cancel) (?:the |my )?last (?:spending|expense|purchase)$/.test(t) && set.spent.length) { const s = set.spent.pop(); saveSet(); return 'Okay. I removed ' + money(s.a, s.cur) + ' for ' + s.what + '.'; }
    // "I paid the rent", "I spent 40 dollars on food"
    const sum = amount(t);
    if (/^(?:i |we )?(?:have |just |already )*(?:spent|spend|paid|bought)\b/.test(t) || /^add .*\b(?:to|as) (?:my )?(?:spending|expenses?)$/.test(t)) {
      if (sum) { const r = sum.rest.replace(/ (?:to|as|in) (?:my )?(?:spending|expenses?)$/, ''); const w = (/\b(?:on|for|at|of) (?:the |my |some )?(.{2,50})$/.exec(r) || [])[1] || clean(r.replace(/^(?:i |we )?(?:have |just |already )*(?:spent|spend|paid|bought|add)\b/, '')), what = (w || 'other').replace(/\b(?:today|yesterday|just now|now)\b/g, '').trim() || 'other', b = /\bpaid\b/.test(t) && data().find(x => x.kind === 'bill' && same(x.name, what)); if (b) { b.a = sum.a; b.cur = sum.cur; return paid(b); } return spend(sum.a, sum.cur, what); }
      if (m = /\bpaid (?:for )?(?:the |my |our )?(.{2,40}?)(?: bill)?(?: today| already| now| yesterday)?$/.exec(t)) { const b = find(m[1]); return b ? b.kind === 'bill' ? paid(b) : null : /\bbill$/.test(t) ? 'I have no bill called ' + m[1] + '. Say "My ' + m[1] + ' is 60 dollars on the 15th", and I keep it.' : null; } return null;
    }
    if (m = /^(?:mark )?(?:the |my )?(.{2,40}?)(?: bill)? (?:is|as|was) (?:already )?paid$/.exec(t)) { const b = find(m[1]); return b?.kind === 'bill' ? paid(b) : null; }
    // "My passport ends in March 2027"
    if (m = /^(?:my|our) (.{2,40}?) (?:expires?|ends?|runs out|will (?:expire|end)|is (?:valid|good) (?:until|till|to|up to)|is expiring|is going to expire|needs? (?:to be )?(?:renewed|renewal|renewing)|(?:expiry|expiration) date is)\b ?(.*)$/.exec(t)) { if (/\b(?:movie|show|meeting|class|contract negotiation|song|game|day|match|shift)\b/.test(m[1]) && !/\binsurance|contract|lease|visa\b/.test(m[1])) return null; const d = date(m[2]); if (!d) return m[2] ? null : 'On which date? For example: "My ' + m[1] + ' ends on June 5, 2027."'; return addEnd(m[1].replace(/ (?:date|card)$/, x => x === ' card' ? x : ''), d.d); }
    // "My rent is 1,450 dollars on the 1st"
    if (BILL.test(t) && !/\b(?:salary|income|paycheck|get paid|email|mail|send|write|search|open|find|play)\b/.test(t) && /^(?:add|new|my|our|the|i (?:have to |need to )?pay|[\p{L} -]{3,30}\b(?:is|bill))/u.test(t)) {
      let r = sum ? sum.rest : t; const every = /\b(?:every|each|a|per) month\b|\bmonthly\b/.test(r), year = /\b(?:every|each|a|per) year\b|\byearly\b|\bannual/.test(r), mo = monthly(r), d = mo ? null : date(r); if (!sum && !mo && !d) return null; if (!sum && !(/\bdue\b/.test(t) && BILL.test(t.replace(/\bdue\b/g, ''))) && !/\bbill\b/.test(t)) return null;
      r = (mo || d || { rest: r }).rest.replace(/\b(?:every|each|a|per) (?:month|year)\b|\b(?:monthly|yearly|annual(?:ly)?)\b/g, ' '); const name = clean(r); if (!name || name.split(' ').length > 5) return null;
      if (!mo && !d) return 'On which day is it due? Say it together, like "My ' + name + ' is ' + money(sum.a, sum.cur) + ' on the 1st".';
      return addBill(name, sum?.a, sum?.cur, mo ? { day: mo.day } : every ? { day: d.d.getDate() } : { date: key(d.d), ...(year ? { rep: 'year' } : {}) });
    }
    return null;
  }
  if (typeof Act !== 'undefined') Act.T.bills = {
    about: 'The owner\'s bills, spending and important dates (passport, visa, insurance). Save them, mark a bill as paid, or read them. You cannot pay anything.',
    args: { action: { type: 'string', enum: ['read', 'add_bill', 'paid', 'add_date', 'spent', 'remove'] }, name: Act.kit.str('For example rent, passport or food'), amount: { type: 'number' }, currency: Act.kit.str('Like dollars or rupees'), when: Act.kit.str('In English: "on the 1st" for every month, or "June 5 2027"') }, must: ['action'],
    async plan(a) {
      const n = String(a.name || '').trim(), A = +a.amount || 0, cur = CUR[String(a.currency || '').toLowerCase().replace(/s$/, '')] || usual(), w = String(a.when || ''), go = f => ({ quiet: true, doing: 'One moment...', done: '', run: async () => f() }); data();
      if (a.action === 'read') return go(() => listText() + (set.spent.length ? '\n\nSpent this month: ' + (sums(period('month')[0]) || 'nothing') : '')); if (!n) throw Error('What is it called? Ask the owner.'); const b = data().find(x => same(x.name, n));
      if (a.action === 'paid') { if (!b) throw Error('There is no bill called ' + n + '.'); return go(() => paid(b)); } if (a.action === 'remove') { if (!b) throw Error('There is nothing called ' + n + '.'); return go(() => { set.bills = set.bills.filter(x => x !== b); forget(b); saveSet(); return 'Removed ' + b.name + '.'; }); }
      if (a.action === 'spent') { if (!A) throw Error('How much? Ask the owner.'); return go(() => spend(A, cur, n)); }
      const mo = a.action === 'add_bill' && monthly(/^(?:on|by|every)/i.test(w) ? w : 'on the ' + w.replace(/^the /i, '')), d = mo ? null : date(w); if (!mo && !d) throw Error('Which day? Ask the owner.'); return go(() => a.action === 'add_date' ? addEnd(n, d.d) : addBill(n, A, cur, mo ? { day: mo.day } : { date: key(d.d) }));
    }
  };
  function draw() {
    const u = $('billList'); u.textContent = ''; const l = data().map(b => [b, due(b)]).sort((x, y) => (x[1] || 9e15) - (y[1] || 9e15));
    for (const [b, d] of l) { const li = el('li'), t = el('div'), x = el('button', '', 'Remove'); t.append(el('span', '', cap(b.name) + (b.a ? ', ' + money(b.a, b.cur) : '')), el('small', '', !d ? 'Paid' : (b.kind === 'end' ? 'Ends ' : 'Due ') + inDays(left(d)) + ', ' + nice(d))); if (b.kind === 'bill' && d) { const p = el('button', '', 'Paid'); p.setAttribute('aria-label', 'Paid: ' + b.name); p.onclick = () => { toast(paid(b)); draw(); }; t.append(p, ' '); } x.setAttribute('aria-label', 'Remove ' + b.name); x.onclick = () => { set.bills = set.bills.filter(k => k !== b); forget(b); saveSet(); More.sync(); draw(); toast('Removed', 'Undo', () => { b.told = ''; set.bills.push(b); warn(); draw(); }); }; t.append(x); li.append(t); u.append(li); }
    const s = sums(period('month')[0]); $('billSum').textContent = s ? 'You spent ' + s + ' this month.' : ''; $('billSum').hidden = !s;
  }
  function begin() { data(); warn(); setInterval(warn, 36e5); }
  return { begin, order, amount, date, monthly, due, line, soon, draw, warn, listText };
})();
