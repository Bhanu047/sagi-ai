'use strict';
// The second sentence. People say "Remind me tomorrow at 9 to call Mom" and then "make it 10", "cancel it", "and eggs too".
// Sagi remembers for ten minutes what the last thing was, so that these short sentences do not go to an AI that only guesses.
const Follow = (() => {
  let last = null; const LIFE = 6e5;
  const live = k => last && Date.now() - last.t < LIFE && (!k || last.k === k) ? last : null, set1 = (k, o) => { last = { k, t: Date.now(), ...o }; };
  const norm = s => s.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[?.!]+$/, '').replace(/^(?:(?:hey|hi|ok|okay|please|can you|could you|will you|and|so|then|oh|sorry|actually|wait|i mean|uh|um|sagi|no|yes|yeah|now)[ ,.]+)+/, '').replace(/[ ,]+(?:please|instead|now|sagi|too|also|as well)$/, '').replace(/\s+/g, ' ').trim();
  const DAY = /\b(?:today|tomorrow|tonight|(?:mon|tues|wednes|thurs|fri|satur|sun)day|week ?end|week|month|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december)\b|\d\/\d|\b\d{1,2}(?:st|nd|rd|th)\b/, CLOCK = /\b\d{1,2}(?::\d\d)?\b(?!(?:st|nd|rd|th|\/))|\b(?:noon|midnight|morning|afternoon|evening|night|half|quarter)\b/;
  const task = id => (set.tasks || []).find(t => t.id === id && !t.done);
  // "11", "to 5 pm", "monday", "tomorrow at 10": a new time for something that has one already keeps what was not said.
  function retime(x, words) {
    let w = words.replace(/^(?:to|at|for|on|by) /, '').trim(); if (!w || w.length > 40) return null; const day = DAY.test(w), clock = CLOCK.test(w.replace(/\b\d{1,2}(?:st|nd|rd|th)\b|\d+\/\d+(?:\/\d+)?|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d{1,2}\b/g, '')) || /\b(?:in|after) \w+ (?:min|hour|day|week)/.test(words); if (!day && !clock) return null;
    const r = More.when(/^\d/.test(w) && !day ? 'at ' + w : (/^(?:in|after)\b/.test(words) ? words : w.replace(/(^| )(\d{1,2}(?::\d\d)?(?: ?[ap]\.?m\.?)?)$/, (m, a, b) => /\b(?:at|by)$/.test(w.slice(0, w.length - m.length)) || /(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*$/.test(w.slice(0, w.length - m.length)) ? m : a + 'at ' + b))); if (!r.at || /[a-z]{3,}/i.test(r.rest.replace(/\b(?:at|on|the|to|for|by|o'clock)\b/gi, ''))) return null; let d = new Date(r.at); const old = x.due ? new Date(x.due) : null;
    if (x.rep) { if (day || !clock || x.rep.every) return 'This one comes again and again. Please say it new, like "Remind me every day at 9 to ' + x.text[0].toLowerCase() + x.text.slice(1) + '", and cancel the old one.'; x.rep = { ...x.rep, h: d.getHours(), mi: d.getMinutes() }; d = new Date(More.again(x.rep)); }
    else if (old && day && !clock) d.setHours(old.getHours(), old.getMinutes(), 0, 0); else if (old && clock && !day && !/\b(?:in|after) /.test(words)) { const k = new Date(old); k.setHours(d.getHours(), d.getMinutes(), 0, 0); if (/^(?:Wake up|Alarm)$/.test(x.text) && !/[ap]\.?m|morning|evening|night|afternoon/.test(w) && old.getHours() < 12 && k.getHours() >= 12) k.setHours(k.getHours() - 12); if (k > Date.now()) d = k; }
    if (d <= Date.now()) return 'That time has already passed. Please give me a new time.'; x.due = +d; x.fired = false; saveSet(); More.sync(); set1('task', { id: x.id });
    return 'Okay. ' + (/^(?:Wake up|Alarm)$/.test(x.text) ? 'The alarm is now ' : '"' + x.text + '" is now ') + (x.rep ? More.often(x.rep) : More.at(d)) + '.';
  }
  function before(text) {
    const t = norm(text), raw = text.trim(); let m; if (!t || t.length > 90) return null;
    // By its name: "Move the mom reminder to 5 pm"
    if (m = /^(?:(?:change|move|reschedule|push|shift|postpone)(?: my| the)?|set (?:my|the)) (.{2,40}?)(?: (?:reminder|alarm|task|timer))? to (.+)$/.exec(t)) { const named = /\b(?:reminder|alarm|task)\b/.test(t), l = /^(?:it|that|this|(?:the )?(?:reminder|alarm|time))$/.test(m[1]) ? null : named ? (/^(?:reminder|alarm)$/.test(m[1]) ? (set.tasks || []).filter(x => !x.done && !x.bill && x.due) : More.find(m[1])) : null; if (l?.length === 1) { const r = retime(l[0], m[2]); if (r) return r; } if (named && l && l.length > 1) return 'You have ' + l.length + ' like that:\n\n' + l.map(x => '- ' + x.text + (x.due ? ', ' + More.at(x.due) : '')).join('\n') + '\n\nSay which one, with its name.'; if (named && l && !l.length || named && l === null && !live('task')) return 'I found nothing like that on your list.'; }
    if ((m = /^(?:i (?:bought|got|have)|bought|got) (?:the )?(.{2,30})$/.exec(t)) && !/\d/.test(m[1])) { const l = (set.tasks || []).filter(x => !x.done && !x.due && !x.bill && x.text.toLowerCase().split(/\W+/).includes(m[1].split(' ').at(-1))); if (l.length === 1) return More.drop(m[1], '', false, false).replace(/^Okay\. I removed /, 'Good. I took off '); }
    // What was just removed comes back; nothing else goes away. Only something that was just added is taken away by "undo".
    if (/^(?:undo(?: (?:it|that))?|bring (?:it|them) back)$/.test(t)) {
      if (live('gone')) { const l = (set.tasks || []).filter(k => last.ids.includes(k.id)); if (l.length) { for (const y of l) { y.done = false; if (y.due && y.due > Date.now()) y.fired = false; } saveSet(); More.sync(); set1('task', { id: l[0].id }); return l.length === 1 ? 'Okay. It is back: ' + l[0].text + (l[0].due ? ', ' + (l[0].rep ? More.often(l[0].rep) : More.at(l[0].due)) : '') + '.' : 'Okay. All ' + l.length + ' are back.'; } }
      const r = Bills.order(t); if (r) return r; if (live() && !last.added) return 'I do not know what to undo. Say it like "Cancel the bank reminder".';
    }
    const x = live(); if (!x) return null; const DEL = /^(?:cancel|delete|remove|drop|undo|scratch)(?: (?:it|that|this|the last one))?$|^never ?mind(?: that| it)?$/, FIX = /^(?:(?:change|move|make|set|shift|put|push|reschedule) (?:it|that|this|the (?:time|reminder|alarm|amount))(?: to| at| for| on)?|it(?:'s| is| was)|make|to|at|on) (.+)$/;
    if (/^(?:that(?:'s| is) (?:wrong|not right|not correct)|wrong|not (?:right|that))$/.test(t) || /^\W*no\W*$/i.test(raw)) return { task: 'What should I change? Say "Make it 5 PM", or "Cancel it".', bill: 'What should I change? Say "Make it 1,500 dollars", or "Delete it".', spent: 'What should I change? Say "It was 45", or "Delete it".', list: 'What should I change? Say "Remove the last one".' }[x.k] || null;
    if (x.k === 'task') {
      const y = task(x.id); if (y) {
        const timer = /^Your timer is done: /.test(y.text);
        if (DEL.test(t)) { y.done = true; saveSet(); More.sync(); set1('gone', { ids: [y.id] }); return timer ? 'Okay. I cancelled the timer for ' + y.text.replace(/^Your timer is done: /, '') + '.' : 'Okay. I cancelled "' + y.text + '"' + (y.due ? ', ' + (y.rep ? More.often(y.rep) : More.at(y.due)) : '') + '.'; }
        if (timer) { if (m = /^(?:add |give me )?(\d+|a|one|two|three|five|ten) (?:more )?(minutes?|mins?|seconds?|hours?)(?: more)?$/.exec(t)) { const n = +m[1] || { a: 1 }[m[1]] || More.num(m[1]) || 1; y.due += n * (m[2][0] === 'h' ? 36e5 : m[2][0] === 's' ? 1e3 : 6e4); saveSet(); More.sync(); return 'Okay. ' + Math.max(1, Math.round((y.due - Date.now()) / 6e4)) + ' minutes left now.'; } }
        else { const w = (FIX.exec(t) || [])[1] || (/^(?:tomorrow|today|tonight|next|this|(?:mon|tues|wednes|thurs|fri|satur|sun)day|\d|in \d|in an?|at|on|noon|morning)/.test(t) ? t : ''), r = w && retime(y, w); if (r) return r; }
      } }
    if (x.k === 'list') {
      if ((m = /^(?:and|also|plus|add|add also|one more|then)? ?(?:some |the )?([\p{L}][\p{L}\p{M} ]{1,30})$/u.exec(t)) && /^\W*(?:and|also|plus|add)\b/i.test(raw) && t.split(' ').length < 5 && !/\b(?:what|how|tell|remind|cancel|then|it|that|is|are|was|were|we|i|he|she|they|you|went|do|did|make|say|write|show|give|open|play|why|when|who|where|not|never)\b|^(?:in|on|at|to|for|if|so|now|with)\b/.test(t.replace(/^(?:and|also|plus|add) /, ''))) { const w = m[1].replace(/^(?:and|also|plus|add) /, ''), y = w.replace(/^./u, c => c.toUpperCase()), n = More.addT(y); set1('list', { id: n.id, added: true }); return 'Added to your list: ' + y + '.'; }
      if (/^(?:remove|delete|cancel|undo|take off)(?: (?:it|that|the last(?: one)?))?$/.test(t)) { const y = task(x.id) || (set.tasks || []).filter(k => !k.done && !k.due && !k.bill).at(-1); if (y) { y.done = true; saveSet(); More.sync(); const p = (set.tasks || []).filter(k => !k.done && !k.due && !k.bill).at(-1); set1('list', { id: p?.id }); return 'Okay. I removed ' + y.text.toLowerCase() + '.'; } } }
    if (x.k === 'bill') { const b = (set.bills || []).find(k => k.id === x.id); if (b) {
      if (DEL.test(t)) { const r = Bills.order(b.kind === 'bill' ? 'delete the ' + b.name + ' bill' : 'delete the ' + b.name + ' date'); if (r) return r; }
      if (/^i (?:have |just |already )*paid (?:it|that)(?: today| already)?$|^(?:it's|it is) paid$/.test(t)) return Bills.order('i paid the ' + b.name); if (/^when is (?:it|that|the next one)(?: due)?(?: next| again)?$|^how (?:many days|long)(?: until| till)?(?: then| that| it)?$/.test(t)) return Bills.line(b) ? Bills.line(b) + '.' : 'It is paid.';
      const w = (FIX.exec(t) || [])[1]; if (w) { const r = Bills.change(b, w); if (r) return r; } } }
    if (x.k === 'spent') {
      const y = (set.spent || []).find(k => k.t === x.at); if (y && DEL.test(t)) return x.asked ? 'Which one? Say it like "Remove the ' + y.a + ' dollars for ' + y.what.toLowerCase() + '".' : Bills.order('remove the last spending'); if (y && (m = /^(?:(?:it (?:was|is)|make it|change it to|i meant)|it's) ?([^ ]{0,2}[\d,]+(?:\.\d+)?)(?: ?(?:dollars?|rupees?|euros?|pounds?|bucks|usd|rs))?$/.exec(t))) { const n = +(/^\D{0,2}([\d,]+(?:\.\d+)?)/.exec(m[1]) || [])[1]?.replace(/,/g, ''); if (n > 0) { y.a = n; saveSet(); return Bills.order('how much did i spend today').replace(/^You spent (.*?) today\.[\s\S]*/, 'Okay, I changed it. Today you spent $1.'); } }
      if (m = /^(?:how much |what about |and )?(?:in total )?(this month|last month|today|yesterday|this week|last week|this year)$/.exec(t)) { set1('spent', { at: x.at }); return Bills.order('how much did i spend ' + m[1]); } if (m = /^(?:how much|what about) (?:on|for) (.{2,30})$/.exec(t)) return Bills.order('how much did i spend on ' + m[1]); }
    if (x.k === 'zone' && (m = /^(?:what about|how about|in|what time in)(?: in)? ([\p{L} ]{2,30})$/u.exec(t))) { const r = More.exact('what time is it in ' + m[1]); if (r) return r; }
    if (x.k === 'sum' && (m = /^(?:(plus|minus|times|multiplied by|divided by|add|subtract|[+*\/x-]) ?)(-?[\d.,]+)$/.exec(t))) { const o = { add: 'plus', subtract: 'minus', x: 'times' }[m[1]] || m[1], r = More.exact(String(x.v) + ' ' + o + ' ' + m[2]); if (r) return r; }
    if (x.k === 'unit' && (m = /^(?:what about |how about )?(-?[\d.,]+)(?: ?([\p{L} ]+))?$/u.exec(t))) return Handy.order(m[1] + ' ' + (m[2] || x.from) + ' in ' + x.to);
    return null;
  }
  // "Text him that I am late", "and tomorrow?": the short words become the full ones.
  function expand(text) {
    const t = norm(text), x = live(); let m; if (!x || t.length > 200) return text;
    if (x.k === 'person' && /^(?:text|call|message|whatsapp|send|phone|ring)\b/.test(t)) return text.replace(/\b(?:him|her|them)\b/i, x.name); if (x.k === 'person' && (m = /^\W*(?:(?:please|and|ok|okay)[ ,]+)*tell (?:him|her|them)(?: that)? (.+)$/i.exec(text))) return 'text ' + x.name + ' that ' + m[1];
    if (x.k === 'weather' && t.length < 50) { if (m = /^(?:what about |how about )?(today|tomorrow)$/.exec(t)) return 'weather ' + m[1] + (x.place ? ' in ' + x.place : ''); if (m = /^(?:(?:what|how) about (?:in |for )?|in |for )(?!the |this |next |monday|tuesday|wednesday|thursday|friday|saturday|sunday|my |it\b|that|you|me\b|him|her|them|a |an |i |we )([\p{L} ,]{3,30})$/u.exec(t)) return 'weather' + (x.day === 'tomorrow' ? ' tomorrow' : '') + ' in ' + m[1]; }
    return text;
  }
  const snap = () => ({ o: new Set((set.tasks || []).filter(x => !x.done).map(x => x.id)), t: new Set((set.tasks || []).map(x => x.id)), b: JSON.stringify((set.bills || []).map(b => [b.id, b.a, b.day, b.date, b.paid])), s: (set.spent || []).length });
  // What was the last thing? Seen from what changed, not from the words.
  function after(text, r, was) {
    if (!r) { if (last) last.miss = (last.miss || 0) + 1; if (last?.miss > 1) last = null; return; } const n = (set.tasks || []).filter(x => !was.t.has(x.id) && !x.bill), l = norm(text), shut = (set.tasks || []).filter(x => x.done && was.o.has(x.id) && !x.bill); let m; if (/ Say "Undo" to bring /.test(r)) { last = null; return; }
    if (shut.length && !n.length) return last?.k === 'list' && shut.length === 1 && !shut[0].due && last.id !== undefined && /^(?:remove|delete|cancel|take off)(?: (?:it|that|the last(?: one)?))?$/.test(l) ? void 0 : set1('gone', { ids: shut.map(x => x.id) });
    if (n.length) return set1(n.at(-1).due ? 'task' : /\blist\b/.test(l) || last?.k === 'list' ? 'list' : 'task', { id: n.at(-1).id, added: true });
    if ((set.spent || []).length > was.s && !/\bpaid\b/.test(r)) { Bills.settle(); return set1('spent', { at: set.spent.at(-1).t, added: true }); } const now = JSON.stringify((set.bills || []).map(b => [b.id, b.a, b.day, b.date, b.paid])); if (now !== was.b && set.bills?.length) { const old = JSON.parse(was.b), c = set.bills.filter(b => !old.some(o => JSON.stringify(o) === JSON.stringify(JSON.parse(JSON.stringify([b.id, b.a, b.day, b.date, b.paid])))))[0]; if (c) return set1('bill', { id: c.id }); }
    if (/^You spent |^You have not told me about any spending|^I have nothing saved for/.test(r)) return set1('spent', { at: last?.k === 'spent' ? last.at : 0, asked: true }); if (/^In .{2,40} it is \d/.test(r)) return set1('zone', {}); if (m = /^(-?[\d,]+(?:\.\d+)?)\.$/.exec(r)) return set1('sum', { v: +m[1].replace(/,/g, '') });
    if (m = /^-?[\d,.]+ (.+?) is -?[\d,.]+ (.+?)\.$/.exec(r)) return set1('unit', { from: m[1], to: m[2].replace(/^degrees /, '') }); if (m = /^Saved: ([\p{L} ]+), \+\d/u.exec(r)) return set1('person', { name: m[1].toLowerCase() });
    if (/^Here is your list/.test(r)) return last?.k === 'list' ? void (last.t = Date.now()) : set1('list', {}); if (last) last.t = Math.max(last.t, Date.now() - LIFE / 2);
  }
  const did = d => { if (!d) return; if (d.name === 'weather_now') set1('weather', { place: d.args.place, day: d.args.day }); else if (d.name === 'send_message' || d.name === 'call_person') set1('person', { name: d.args.to }); };
  return { before, after, snap, expand, did, get last() { return last; }, clear() { last = null; } };
})();
