'use strict';
// "What are the newest files in my Downloads?" The list has numbers, and "3" opens number 3 of exactly this list.
// An AI that kept the list in its head opened the wrong one, a passport, and asked the same question again and again.
const Found = (() => {
  const { str } = Act.kit, LIFE = 9e5; let last = null, own = null; const live = () => last && Date.now() - last.t < LIFE ? last : null;
  const NUM = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const FOLDER = '(downloads?|documents?|desktop|pictures|photos|videos|music)', dir = w => ({ download: 'Downloads', document: 'Documents', photos: 'Pictures' })[w] || w[0].toUpperCase() + w.slice(1);
  const KIND = [[/\bpdfs?\b/, 'pdf'], [/\b(?:word (?:files?|documents?)|docx?)\b/, 'docx?'], [/\b(?:excel|spreadsheets?|xlsx?)\b/, 'xlsx?|csv'], [/\b(?:photos?|pictures?|images?|screenshots?)\b/, 'jpe?g|png|heic|webp|gif'], [/\bvideos?\b/, 'mp4|mov|mkv|avi'], [/\bzips?\b/, 'zip']];
  const norm = s => s.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[?!]+|\.(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
  // Which number does a short answer mean? "3", "number 3", "open the third one", "the last one"
  const nth = (t, n) => { const m = /^(?:(?:open|read|show|see|i want|give|what(?:'s| is)(?: in)?|summari[sz]e|tell me about|the|me|up|file|number|no|#|yes|to) ?)*(\d{1,2}|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|one|two|three|four|five|six|seven|eight|nine|ten|last)(?:st|nd|rd|th)?(?: one| file| document)?(?: file)?$/.exec(t); return m ? (m[1] === 'last' ? n : +(NUM[m[1]] || m[1])) : 0; };
  const READ = /^(?:read|summari[sz]e|what(?:'s| is) in|what does .* say|tell me (?:about|what))\b/;
  // Was the list the last thing on the screen? Only then "yes" and a lonely "3" belong to it.
  const fresh = () => { const p = typeof cur !== 'undefined' && cur?.m?.filter(m => m.r === 'assistant' && m.c).at(-1); return !p || !!p.acts?.some(e => e.n === 'my_files'); };
  function after(t) {
    const x = live(); if (!x?.items.length) return null; const n = x.items.length, f = fresh(); let i = f || /\b(?:file|number|one|open|read)\b/.test(t) ? nth(t, n) : 0;
    if (!i && f && /^(?:(?:yes|yeah|yep|sure|please|ok|okay|go ahead|open(?: it| that| this)?|read(?: it| that| this)?|summari[sz]e(?: it| that)?)(?: please)?)$/.test(t) && !(x.at && !/\b(?:open|read|summari[sz]e)\b/.test(t))) i = x.at || (n === 1 ? 1 : -1);
    if (!i) { const m = /^(?:open|read|show(?: me)?|summari[sz]e|what(?:'s| is) in) (?:the |my )?(.{2,50}?)(?: (?:file|one|document|pdf))?$/.exec(t); if (m) { const w = m[1].split(' ').filter(k => k.length > 2 && !/^(?:the|file|one|latest|newest|last)$/.test(k)), l = w.length ? x.items.map((e, k) => [e, k + 1]).filter(([e]) => w.every(k => base(e.path).toLowerCase().split(/[^\p{L}\p{N}]+/u).includes(k))) : []; if (l.length === 1) i = l[0][1]; } }
    return i ? { i, read: READ.test(t) } : null;
  }
  function parse(text) {
    const t = norm(Typo.spoken(text)); if (!t || t.length > 140) return null; const a = after(t); let m; if (a) return a.read && a.i > 0 && a.i <= live().items.length ? { what: 'read', n: a.i } : { what: 'open', n: a.i };
    if (/\b(?:e-?mails?|mails?|delete|remove|move|rename|copy|send|upload|convert|create|make|write|how|why|clean|every|when i)\b/.test(t)) return null; const kind = (KIND.find(k => k[0].test(t.replace(/\b(?:in|from) (?:my |the )?(?:pictures|photos|videos)(?: folder)?\b/, ''))) || [])[1] || '';
    if (/^open (?:up )?(?:the |my )?(?:last|latest|newest|most recent) (?:file|download|document|pdf|thing)(?: (?:that )?i(?:'ve| have)? (?:just )?downloaded| (?:in|from) (?:my |the )?downloads?(?: folder)?)?$/.test(t)) return { what: 'list', folder: 'Downloads', kind, first: true };
    if (/^(?:what|which)(?: files?| did| have)*(?: did| have)? i (?:just )?download(?:ed)?(?: (?:last|recently|today|lately|this week))?$|^(?:show(?: me)? |list |what are |see )?(?:my |the )?(?:latest|newest|recent|last) (?:downloads?|downloaded files?)$/.test(t)) return { what: 'list', folder: 'Downloads', kind };
    if ((m = new RegExp("^(?:what|which|show|list|see|tell me|give me|check|look|do i have|is there|are there|any|newest|latest|recent|files?|pdfs?)\\b.*\\b(?:in|on|from|of|inside)\\b(?: my| the)? " + FOLDER + "(?: folder)?(?: (?:today|now|right now))?$").exec(t)) && /\b(?:files?|what(?:'s| is)|documents?|pdfs?|photos?|pictures?|images?|screenshots?|videos?|things?|stuff|items?|look|check|excel|word)\b/.test(t)) return { what: 'list', folder: dir(m[1]), kind };
    if (m = /^(?:find|locate|look for|search for|where is|where's|where are|where did i (?:save|put)) (?:me )?(?:my |the )(.{2,50})$/.exec(t)) { const w = m[1].replace(/\b(?:the|files?|documents?|on (?:my|this) (?:computer|pc|laptop|mac)|here)\b/g, ' ').replace(/\s+/g, ' ').trim(); if (w && (/\b(?:files?|documents?|pdf|folder|photos?|pictures?|on (?:my|this) (?:computer|pc|laptop|mac))\b/.test(m[1]) || /^(?:latest |newest |old |new )?(?:resume|cv|cover letter|passport|visa|offer letter|contract|invoice|tax(?:es)?|payslips?|pay ?stubs?|certificates?|transcripts?|thesis|presentation|report|bank statements?|w-?2|lease)\b/.test(w))) return { what: 'list', words: w.replace(/^(?:latest|newest|old|new) /, ''), kind: '' }; }
    return null;
  }
  const direct = text => { const a = parse(text); if (!a || a.what === 'read') return null; own = a; return { name: 'my_files', args: a, reply: '' }; };
  // "Read number 2": the file itself goes to the AI, which then tells what is in it.
  const first = text => { const a = parse(text); return a?.what === 'read' ? { function: { name: 'read_file', arguments: { path: last.items[a.n - 1].path } } } : null; };
  const base = p => p.split(/[\\/]/).filter(Boolean).pop() || p, size = n => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB', safe = s => s.replace(/([*_`<>[\]|#~])/g, m => m === '_' ? '\\_' : ' ');
  async function open(n, sig) { const e = last.items[n - 1]; await Act.kit.call('open', { path: e.path }, sig); last.at = n; last.t = Date.now(); return 'I opened number ' + n + ': **' + safe(base(e.path)) + '**.'; }
  async function list(a, sig) {
    const r = await Act.kit.json('find', { words: a.words || '', folder: a.folder || '' }, sig), k = a.kind && new RegExp('\\.(?:' + a.kind + ')$', 'i'); let l = r.items.filter(e => !k || k.test(e.path)); if (a.first) l = l.filter(e => e.kind !== 'folder'); const more = l.length > 8; l = l.slice(0, 8);
    last = { t: Date.now(), items: l, at: 0 }; if (typeof Mail !== 'undefined') Mail.last = null; const where = a.folder ? 'in your ' + a.folder + ' folder' : 'with "' + a.words + '" in the name';
    if (!l.length) return last.say = 'I found no ' + (a.kind === 'pdf' ? 'PDF ' : '') + 'files ' + where + (r.late ? ', but I did not have the time to look everywhere' : '') + '.'; if (a.first) return open(1, sig);
    return last.say = (l.length === 1 ? 'I found one ' : (a.folder || more ? 'The newest ' : 'I found ') + l.length + ' ') + (l.length === 1 ? 'file ' : 'files ') + where + ':\n\n' + l.map((e, i) => (i + 1) + '. **' + safe(base(e.path)) + '** (' + (e.kind === 'folder' ? 'folder' : size(e.size)) + ', ' + new Date(e.time).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(new Date(e.time).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }) + ')').join('\n') + '\n\n' + (l.length === 1 ? 'Say "Open it" or "Read it".' : 'Say a number to open it, or "Read number 1" to hear what is in it.');
  }
  const CUT = '\n\n---\n', pack = s => Act.kit.OUTSIDE + 'Paths: ' + (last?.items || []).map((e, i) => (i + 1) + ' = ' + e.path).join(' ; ') + CUT + s;
  Act.T.my_files = {
    about: 'Show the owner a numbered list of the newest files in a folder, or files with a word in the name. The app shows the list itself.', args: { folder: str('For example Downloads'), words: str('Words from the file name') },
    async plan(a) {
      const quiet = !!a && a === own; own = null; a = { what: 'list', ...a }; const x = live();
      if (a.what === 'open') { const n = x?.items.length || 0, e = x?.items[a.n - 1]; if (!e) return { quiet: true, ask: 'Open it?', rows: [], done: '', run: async () => a.n === -1 ? 'Which one? Say the number, from 1 to ' + n + '.' : 'The list has only ' + n + (n === 1 ? ' file.' : ' files.') + ' Say a number from 1 to ' + n + '.' }; const runs = /\.(?:exe|msi|bat|cmd|ps1|scr|com|vbs|jse?|wsf|jar|reg|lnk|dmg|pkg|app|sh|command)$/i.test(e.path); // a program always needs a Yes: a wrong number must not start one
        return { quiet: quiet && !runs, ask: runs ? 'Start this program?' : 'Open this file?', rows: [['File', e.path]], yes: 'Yes, open it', safe: !runs, doing: 'Opening...', done: 'Opened ' + base(e.path), run: async (_, sig) => pack(await open(a.n, sig)) }; }
      if (!a.words && !a.folder) a.folder = 'Downloads'; return { quiet, ask: 'Look for files?', rows: [a.words && ['Words', a.words], ['Where', a.folder || 'Your main folders']], yes: 'Yes, look', safe: true, doing: 'Looking for files...', done: 'Looked ' + (a.folder ? 'in ' + a.folder : 'for ' + a.words), run: async (_, sig) => pack(await list(a, sig)) };
    }
  };
  return { direct, first, parse, get last() { return last; }, set last(v) { last = v; } };
})();
