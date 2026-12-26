'use strict';
// News, results, prices and searches: the app starts looking by itself. Small AIs said "Let me check that for you" and then did nothing.
// The AI only gets the real results and answers from them.
const Look = (() => {
  const web = q => ({ function: { name: 'web_search', arguments: { query: q.replace(/\s+/g, ' ').trim().slice(0, 200) } } }), date = (n = 0) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }); };
  const OWN = /\b(?:my|mine|e-?mails?|mails?|inbox|chats?|reminders?|calendar|files?|folders?|this (?:page|text|document)|code|list)\b/;
  function first(text) {
    const t = Typo.fix(text).toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[?.! ]+$/, ''); let m; if (!t || t.length > 160 || /\n/.test(text.trim())) return null;
    if (m = /^(?:find|locate|look for|search for|where is|where's|where are|where did i (?:save|put)) (?:me )?my (.{2,50})$/.exec(t)) { const w = m[1].replace(/\b(?:the|file|files|document|documents|on (?:my|this) (?:computer|pc|laptop|mac)|here|please)\b/g, ' ').replace(/\s+/g, ' ').trim(); if (w && (/\b(?:files?|documents?|pdf|folder|photos?|pictures?|on (?:my|this) (?:computer|pc|laptop|mac))\b/.test(m[1]) || /^(?:latest |newest |old |new )?(?:resume|cv|cover letter|passport|visa|offer letter|contract|invoice|tax(?:es)?|payslips?|pay ?stubs?|certificates?|transcripts?|thesis|presentation|report|bank statements?|w-?2|lease)\b/.test(w))) return { function: { name: 'find_files', arguments: { words: w } } }; return null; }
    if (OWN.test(t)) return null;
    if (m = /^(?:(?:what(?:'s| is| are)|whats|tell me|read(?: me)?|give me|show me|any|get me) )?(?:the |some )?(?:(?:latest|today's|new|top|breaking|current|recent) )*(?:news|headlines)(?: (?:headlines|updates?))?(?: (?:today|now|this morning|right now))?(?: (?:about|on|in|from|of|for) (.{2,60}?))?(?: today| now| right now| please)?$/.exec(t)) return web((m[1] ? m[1] + ' ' : 'top ') + 'news ' + date());
    if (m = /^(?:tell me |what(?:'s| is) )?(?:the )?(?:latest |today's )?([\p{L} ]{3,30}) news(?: today| now)?$/u.exec(t)) { if (!/\b(?:fake|good|bad|the|is|are|write|read|make|how|why|who|hacker)\b/.test(m[1])) return web(m[1] + ' news ' + date()); }
    if (m = /^(?:search|google|look up|look for|find out)(?: (?:the web|the internet|online|on the internet|on google|google))?(?: for| about)? (.{3,120}?)(?: online| on the internet| on the web| on google)?$/.exec(t)) { if (!/^(?:it|that|this|them|algorithms?|engines?|trees?)\b/.test(m[1])) return web(m[1]); return null; }
    if (/^who won\b.*\b(?:yesterday|today|last night|tonight|this (?:week|month|year)|last (?:match|game|race))\b|^(?:what(?:'s| is| was) the )?(?:score|result)s? (?:of|in|for) .*\b(?:match|game|race|yesterday|today|last night)\b|^(?:what(?:'s| is| was) the )?.{2,40}\b(?:score|results?)(?: today| now| yesterday| last night)$/.test(t)) return web(t + ' ' + date(/\byesterday|last night\b/.test(t) ? -1 : 0));
    if (/^(?:what(?:'s| is) (?:the )?)?(?:price of (?:gold|silver|bitcoin|oil|gas|petrol|diesel|[\w ]{2,25} (?:stock|shares?))|(?:gold|silver|bitcoin|oil|gas|petrol|diesel) (?:price|rate)|[\w ]{2,25} (?:stock|share) price)(?: (?:today|now|right now|in [\w ]{2,25}))*$/.test(t)) return web(t.replace(/^what(?:'s| is) (?:the )?/, '') + ' ' + date());
    if (/^who(?:'s| is) (?:the )?(?:current |new |present )?(?:president|prime minister|chief minister|king|queen|ceo|governor|mayor|chancellor|pope)\b.{0,50}$/.test(t)) return web(t.replace(/^who(?:'s| is) (?:the )?/, 'current ').replace(/current current/, 'current'));
    return null;
  }
  return { first };
})();
