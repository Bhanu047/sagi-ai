'use strict';
// "When is my interview, in IST?" Times and time zones are worked out here and never by the AI: a wrong hour means a missed interview.
const Dates = (() => {
  // What people call a time zone. Places come from the clock's own list.
  const ABBR = { ist: 'Asia/Kolkata', est: 'America/New_York', edt: 'America/New_York', et: 'America/New_York', eastern: 'America/New_York', cst: 'America/Chicago', cdt: 'America/Chicago', central: 'America/Chicago', mst: 'America/Denver', mdt: 'America/Denver', mountain: 'America/Denver', pst: 'America/Los_Angeles', pdt: 'America/Los_Angeles', pt: 'America/Los_Angeles', pacific: 'America/Los_Angeles', gmt: 'Europe/London', bst: 'Europe/London', utc: 'UTC', cet: 'Europe/Berlin', cest: 'Europe/Berlin', aest: 'Australia/Sydney', aedt: 'Australia/Sydney', jst: 'Asia/Tokyo', sgt: 'Asia/Singapore', gst: 'Asia/Dubai' };
  const NAME = { 'Asia/Kolkata': 'India time (IST)', 'Asia/Calcutta': 'India time (IST)', 'America/New_York': 'New York time', 'America/Chicago': 'Chicago time', 'America/Denver': 'Denver time', 'America/Los_Angeles': 'Los Angeles time', 'Europe/London': 'UK time', 'Europe/Berlin': 'Germany time', 'Australia/Sydney': 'Sydney time', 'Asia/Tokyo': 'Japan time', 'Asia/Singapore': 'Singapore time', 'Asia/Dubai': 'Dubai time', UTC: 'UTC' };
  const mine = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', same = (a, b) => a === b || /Kolkata|Calcutta/.test(a) && /Kolkata|Calcutta/.test(b), label = z => NAME[z] || z.split('/').at(-1).replace(/_/g, ' ') + ' time';
  function zoneOf(text) {
    const t = text.toLowerCase().replace(/[?.!,]/g, ' ').replace(/\s+/g, ' '); let m;
    if (/\bindia\w*(?: standard)? time\b|\bin india\b|\bindian (?:clock|standard)\b/.test(t)) return ABBR.ist;
    if (m = new RegExp('\\b(?:in|to|as|of|the|by|for|with|at) (' + Object.keys(ABBR).join('|') + ')\\b(?! (?:first|last|next))').exec(t) || new RegExp('\\b(ist|est|edt|cst|cdt|mst|pst|pdt|gmt|utc|cet|aest|aedt|jst|sgt)\\b').exec(t) || new RegExp('\\b(eastern|central|mountain|pacific) (?:standard )?time\\b').exec(t)) return ABBR[m[1]];
    if (m = /\b(?:in|to|for) (?:the )?([\p{L} ]{2,20}?) time\b/u.exec(t)) return More.zone(m[1]) || ''; if (/\b(?:my|local|our) time\b/.test(t)) return mine(); return '';
  }
  const f = (d, z, o) => new Date(d).toLocaleString('en-US', { timeZone: z, ...o }), day = (d, z) => f(d, z, { weekday: 'long', month: 'long', day: 'numeric', ...(f(d, z, { year: 'numeric' }) !== f(Date.now(), z, { year: 'numeric' }) ? { year: 'numeric' } : {}) }), clock = (d, z) => f(d, z, { hour: 'numeric', minute: '2-digit' }).replace(':00', '');
  const span = (e, z) => day(e.start, z) + (e.day ? ', all day' : ', ' + clock(e.start, z) + (e.end > e.start ? ' to ' + clock(e.end, z) : ''));
  // One entry in the zone that was asked for, and in the time of this computer.
  const both = (e, z, here = mine()) => e.day ? span(e, here) : same(z, here) ? span(e, here) + ', ' + label(here) : span(e, z) + ', ' + label(z) + '\n   That is ' + span(e, here) + ', ' + label(here);
  // For the AI: every line already has its time zone, and the other zone when one was asked for.
  function lines(list, z = '') { const here = mine(); z ||= here; return 'All times below are finished. Do not convert them and do not change the name of the time zone. Say the zone with every time.\n' + list.map(e => '- ' + e.title + (e.place ? ' (' + e.place.slice(0, 80) + ')' : '') + ': ' + both(e, z, here).replace('\n   That is ', ' = ')).join('\n'); }
  const TALK = /\binterv\w*|\b(?:initial|intro\w*|first|final|recruiter|screening|phone|video|hr|hiring|discovery|technical) (?:call|round|screen\w*|chat|discussion)\b|\bscreening\b|\brecruit\w*|\bassessment\b/i, CALL = /\bcalls?\b/i;
  // The words a person uses find entries with other words: an interview can be called "Initial Call".
  function match(e, words) { const s = e.title + ' ' + e.place; if (!words) return true; const w = words.toLowerCase(); if (/interv/.test(w)) return TALK.test(s) || CALL.test(e.title); if (/\bcalls?\b/.test(w)) return CALL.test(s) || TALK.test(s) || /zoom|teams|meet|webex/i.test(s); return w.split(/\s+/).filter(x => x.length > 1).some(x => s.toLowerCase().includes(x.replace(/s$/, ''))); }
  const refs = e => ((e.title + ' ' + (e.note || '')).match(/\b(?:ref(?:erence)?|job|id|req)\b[ .:#]*(?:no\.?|number)?[ .:#]*([A-Z]{0,4}-?\d{3,10})\b/gi) || []).map(x => x.match(/[A-Z]{0,4}-?\d+$/i)[0]);
  // Two entries at the same moment are often one meeting that was saved twice.
  function group(l) { const o = []; for (const e of l) { const t = o.find(g => !e.day && +g[0].start === +e.start && +g[0].end === +e.end); t ? t.push(e) : o.push([e]); } return o; }
  function answer(l, z, what, when) {
    const here = mine(), g = group(l), one = { interview: 'interview or call', call: 'call', meeting: 'meeting', appointment: 'appointment' }[what] || 'thing', many = what === 'interview' ? 'interviews and calls' : one + 's'; z ||= here;
    if (!g.length) return 'I found no ' + many + ' in your calendar ' + when + '. I looked at the names of the entries, so say another word if it has a different name.';
    return 'You have ' + (g.length === 1 ? 'one ' + one : g.length + ' ' + many) + ' ' + when + ':\n\n' + g.slice(0, 15).map((k, i) => { const [e, ...more] = k, r = refs(e), r2 = more.flatMap(refs).find(x => r.includes(x)); return (i + 1) + '. **' + e.title + '**\n   ' + both(e, z, here) + more.map(x => '\n   Also at this same time: ' + x.title + '.' + (r2 ? ' It has the same number, ' + r2 + ', so it is probably the same one, saved twice.' : ' Is it the same one, saved twice?')).join(''); }).join('\n\n');
  }
  const MONTH = 'january|february|march|april|may|june|july|august|september|october|november|december';
  function span1(t, now = new Date()) {
    const d = (y, m, x = 1) => new Date(y, m, x), y = now.getFullYear(), m = now.getMonth(), t0 = d(y, m, now.getDate()); let k;
    if (/\bnext month\b/.test(t)) return [d(y, m + 1), d(y, m + 2), 'next month']; if (/\bthis month\b/.test(t)) return [t0, d(y, m + 1), 'this month'];
    if (/\btoday\b/.test(t)) return [t0, d(y, m, now.getDate() + 1), 'today']; if (/\btomorrow\b/.test(t)) return [d(y, m, now.getDate() + 1), d(y, m, now.getDate() + 2), 'tomorrow'];
    if (/\bnext week\b/.test(t)) { const a = d(y, m, now.getDate() + ((8 - now.getDay()) % 7 || 7)); return [a, d(a.getFullYear(), a.getMonth(), a.getDate() + 7), 'next week']; } if (/\bthis week\b/.test(t)) return [t0, d(y, m, now.getDate() + 7), 'in the next 7 days'];
    if (k = new RegExp('\\b(?:in|for|of) (' + MONTH + ')\\b').exec(t)) { const i = MONTH.split('|').indexOf(k[1]), yy = i < m ? y + 1 : y; return [i === m ? t0 : d(yy, i), d(yy, i + 1), 'in ' + k[1][0].toUpperCase() + k[1].slice(1)]; }
    return [t0, d(y, m, now.getDate() + 90), 'in the next 3 months'];
  }
  let last = null; // the entries of the last answer, for "tell me in IST"
  function parse(text) {
    const t = text.toLowerCase().replace(/\bcal[ae]n[dt][ae]rs?\b/g, 'calendar').replace(/\binterv\w*/g, x => /(?:er|ed|ing)$/.test(x) && !/ie?s$/.test(x) ? x : 'interview').replace(/\btiu?em?s?\b|\btmie\b/g, 'time').replace(/\s+/g, ' ').trim(); if (t.length > 220) return null; const z = zoneOf(text);
    const about = /\binterview\b/.test(t) ? 'interview' : /\bmeetings?\b/.test(t) ? 'meeting' : /\bappointments?\b/.test(t) ? 'appointment' : /\bcalls?\b/.test(t) ? 'call' : '';
    if (/\b(?:add|create|schedule|book|set up|make|cancel|delete|move|remind|prepare|practice|questions?|tips?|email|mail|write|draft|wear|answer|notes?|pass|crack|ace|tell me about|went|was|were|did)\b|^how (?!many)|\bwhy\b|\bwhat (?:is|are) (?:an? )?(?:interview|meeting|appointment|call)s?$/.test(t)) return null;
    const fresh = last && Date.now() - last.t < 9e5;
    if (fresh && (z && t.split(' ').length < 14 || /\b(?:their|there|them|both|each|these|those|it)\b/.test(t) && /\b(?:time|date|when)\b/.test(t) && t.split(' ').length < 16) && (!about || last.what === about)) return { again: true, zone: z || last.zone };
    if (!about || !(/\bcalendar\b/.test(t) || /\bmy\b|\bi (?:have|got)\b|\bdo i\b|\bhave i\b/.test(t)) || !/\b(?:when|what|which|how many|check|show|list|tell|give|read|find|do i|have i|any|date|time|is there|are there|look)\b/.test(t) && !/\bcalendar\b/.test(t)) return null;
    if (about === 'call' && !/\bcalendar\b|\bi have\b|\bnext\b|\bupcoming\b|\bschedul/.test(t)) return null; return { what: about, text: t, zone: z || (fresh ? last.zone : '') };
  }
  // "What is 8 AM EST in IST?", "Convert 3:30 pm to India time": sums that an AI often gets wrong.
  function convert(text, now = new Date()) {
    const t = text.toLowerCase().replace(/[?.!]+$/, '').replace(/\b([ap])\.m\b\.?/g, '$1m').replace(/\s+/g, ' ').trim(); if (t.length > 90) return null; const m = /(?:^|\s)(\d{1,2})(?::(\d\d))? ?(am|pm)?\b|\b(noon|midnight)\b/.exec(t); if (!m || !(m[3] || m[2] || m[4])) return null;
    if (!/^(?:(?:hey |ok |please |sagi )*)(?:what(?:'s| is| time is| will be)?|convert|change|tell me|how much is|when is|if it is|if it's|\d)/.test(t) || /\b(?:remind|alarm|meeting|interview|call|weather|temperature)\b/.test(t)) return null;
    const Z = s => { s = ' ' + s.replace(/\b(?:what|time|is|it|the|in|to|as|of|right|now|today|tomorrow|convert|tell|me|when|then|will|be|please|if|here|standard|a|and)\b/g, ' ').replace(/[^\p{L} ]/gu, ' ').replace(/\s+/g, ' ').trim() + ' '; const k = s.trim(); return ABBR[k] || k && More.zone(k) || ''; };
    const before = t.slice(0, m.index), after = t.slice(m.index + m[0].length), cut = /^(.*?)\b(?:in|to|into|as)\b(?!.*\b(?:in|to|into|as)\b)(.*)$/.exec(after); let to = '', from = ''; if (cut) { to = Z(cut[2]); from = Z(cut[1]); if (Z(cut[1]) === '' && /[a-z]{2,}/.test(cut[1].replace(/\b(?:time|today|tomorrow|standard|is|in|the)\b/g, ''))) return null; } else { const k = /\bin\b(.*)$/.exec(before); if (k) { to = Z(k[1]); from = Z(after); } } if (!to) return null; from ||= mine(); if (same(from, to)) return null;
    let h = m[4] === 'noon' ? 12 : m[4] ? 0 : +m[1]; const mi = +(m[2] || 0); if (h > 23 || mi > 59 || m[3] && (h > 12 || !h)) return null; if (m[3]) h = h % 12 + (m[3] === 'pm' ? 12 : 0);
    const parts = z => { const o = {}; for (const x of new Intl.DateTimeFormat('en-US', { timeZone: z, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(o.at = parts.at)) o[x.type] = +x.value; return Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute); };
    parts.at = +now; const today = new Date(parts(from)), wall = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + (/\btomorrow\b/.test(t) ? 1 : 0), h, mi); let r = wall; for (let i = 0; i < 2; i++) { parts.at = r; r = wall - (parts(from) - r); }
    parts.at = r; const shift = Math.round((Math.floor(parts(to) / 864e5) - Math.floor(wall / 864e5))); return clock(r, from) + ' ' + label(from) + ' is ' + clock(r, to) + ' ' + label(to) + (shift === 1 ? ', the next day' : shift === -1 ? ', the day before' : '') + '.';
  }
  return { convert, zoneOf, lines, match, answer, group, span1, parse, both, mine, label, keep: x => { last = x; }, get last() { return last; } };
})();
