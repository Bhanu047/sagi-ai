'use strict';
// Sagi's own app: open any of her parts, or change how she looks, when the owner asks.
const SagiApp = (() => {
  const $ = id => document.getElementById(id);
  const PARTS = [
    ['menu', 'your chats', /^(?:chats?|chat list|chat history|history|old chats|conversations)$/],
    ['openTodo', 'your to-do list', /^(?:to-?do(?: list)?|todo|reminders?|tasks?|list)$/],
    ['openMail', 'Email', /^(?:e-?mails?|mail|inbox)$/],
    ['openCal', 'Calendar', /^(?:calendar|schedule|meetings? calendar)$/],
    ['openPc', 'Files and apps', /^(?:files?(?: and apps)?|files tab|documents|pc)$/],
    ['openDaily', 'Daily jobs', /^(?:daily(?: jobs?)?|routines?|jobs that run)$/],
    ['openMeet', 'Meeting notes', /^(?:meeting(?: notes?)?|notes)$/],
    ['openWrite', 'the Writing helper', /^(?:writing(?: helper)?|writer|write)$/],
    ['openJobs', 'the Job helper', /^(?:jobs?(?: helper| search| tracker)?|job applications?|career)$/],
    ['openPhone', 'Phone (scan the code with the Sagi app on your phone)', /^(?:phone|mobile|iphone|android|phone app|scan(?:ner)?|pair(?:ing)?|qr(?: code)?)$/],
    ['openLook', 'Appearance', /^(?:look|looks|appearance|theme|themes|designs?|style|colou?rs?|background|motion)$/],
    ['openMem', 'Settings', /^(?:settings?|setup|options|preferences|memory)$/],
    ['openCore', 'Sagi Core', /^(?:sagi )?core$|^(?:your |the )?(?:brain|sagi core)$/],
    ['openEco', 'Ecosystem', /^(?:eco(?:system)?|sagi ecosystem|connect(?:ions?)?|skills?|plugins?|connectors?|automations?)$/]
  ];
  const HOMES = { centre: /^(?:centre|center|command(?: cent(?:re|er))?|cockpit|default)$/, orbit: /^orbit$/, bento: /^bento$/, hud: /^(?:hud|h u d)$/, spatial: /^(?:spatial|glass)$/, daylight: /^(?:daylight|day light|paper|light)$/, terminal: /^(?:terminal|green|hacker)$/, holo: /^(?:holo(?: table)?|hologram)$/, timeline: /^(?:time ?line)$/ };
  const NAME = { centre: 'Command centre', orbit: 'Orbit', bento: 'Bento', hud: 'HUD', spatial: 'Spatial', daylight: 'Daylight', terminal: 'Terminal', holo: 'Holo Table', timeline: 'Timeline' };
  const word = s => String(s || '').toLowerCase().replace(/\b(?:the|my|your|sagi(?:'s)?|tab|panel|page|app|screen|window|section|design|theme)\b/g, ' ').replace(/[^a-z -]/g, ' ').replace(/\s+/g, ' ').trim();
  const part = s => { const w = word(s) || String(s || '').toLowerCase().trim(); return PARTS.find(p => p[2].test(w)) || PARTS.find(p => p[2].test(String(s || '').toLowerCase().trim())); };
  const home = s => { const w = String(s || '').toLowerCase().replace(/\b(?:the|design|home|theme|style|one)\b/g, ' ').replace(/\s+/g, ' ').trim(); return Object.keys(HOMES).find(k => HOMES[k].test(w)); };
  const radio = (k, v) => { const i = document.querySelector(`#pLook input[name=${k}][value=${v}]`); if (!i) return false; i.checked = true; i.dispatchEvent(new Event('change')); return true; };
  function act(a) {
    const d = home(a.design), b = { soft: 'soft', 'soft light': 'soft', stars: 'stars', star: 'stars', plain: 'plain', flat: 'plain' }[String(a.background || '').toLowerCase().trim()], m = { full: 'full', calm: 'calm', slow: 'calm', still: 'still', none: 'still', off: 'still' }[String(a.motion || '').toLowerCase().trim()];
    const bits = []; if (d) bits.push('the ' + NAME[d] + ' design'); if (b) bits.push(b === 'soft' ? 'the Soft light background' : 'the ' + b[0].toUpperCase() + b.slice(1) + ' background'); if (m) bits.push(m[0].toUpperCase() + m.slice(1) + ' motion');
    if (bits.length) return 'Switching to ' + bits.join(', ');
    const p = part(a.part); if (!p) throw Error('Sagi has no part called "' + (a.part || '') + '". Her parts are: chats, to-do, email, calendar, files, daily jobs, meeting notes, writing helper, job helper, phone, appearance, Sagi Core, Ecosystem and settings.');
    return 'Opening ' + p[1];
  }
  async function run(a) {
    const d = home(a.design), b = { soft: 'soft', 'soft light': 'soft', stars: 'stars', star: 'stars', plain: 'plain', flat: 'plain' }[String(a.background || '').toLowerCase().trim()], m = { full: 'full', calm: 'calm', slow: 'calm', still: 'still', none: 'still', off: 'still' }[String(a.motion || '').toLowerCase().trim()];
    if (d || b || m) { const done = []; if (d && radio('home', d)) done.push('the ' + NAME[d] + ' design'); if (b && radio('sky', b)) done.push((b === 'soft' ? 'Soft light' : b) + ' background'); if (m && radio('motion', m)) done.push(m + ' motion'); return done.length ? 'Done. Sagi now uses ' + done.join(', ') + '.' : 'Not changed.'; }
    const p = part(a.part); if (!p) throw Error('No such part of Sagi.');
    document.querySelectorAll('dialog[open]:not(#cv)').forEach(x => x.close()); $(p[0])?.click(); return 'Opened ' + p[1] + ' on the computer.';
  }
  // "open look", "show me the phone tab", "change the home design to terminal": done at once, no AI needed.
  function direct(t) {
    let m;
    if ((m = /^(?:change|switch|set|make|put|turn|use|pick|choose|go)(?: (?:it|sagi|you|me))?(?: (?:to|back to))?(?: the| my| your)?(?: home)?(?: design| theme| look| style)?(?: (?:to|into|in|as))?(?: the| a)? ([a-z ]+?)(?: home)?(?: design| theme| look| style| one)?$/.exec(t)) && home(m[1])) { const d = home(m[1]); return { name: 'sagi_app', args: { design: d }, reply: 'Done. You now have the ' + NAME[d] + ' design.' }; }
    if (/^(?:change|switch|edit)(?: the| my| your| sagi'?s)? (?:home )?(?:design|theme|look|style)s?$/.test(t)) return { name: 'sagi_app', args: { part: 'look' }, reply: 'Here is Appearance.' };
    if ((m = /^(?:open up|open|show me|show|go to|take me to|bring up|launch|start)(?: up)?(?: the| my| your| sagi'?s)? (.+?)(?: (?:tab|panel|page|screen|section|app|window))?(?: in (?:sagi|the app|this app))?$/.exec(t))) {
      const raw = m[1], p = part(raw); if (!p) return null;
      // Words that name a real program or a website stay with those tools.
      if (/^(?:e-?mails?|mail|inbox|calendar|files?|documents|notes|settings?|pc|list|tasks?|history|write|memory)$/.test(word(raw)) && !/\b(?:tab|panel|page|sagi|section)\b/.test(t)) return null;
      if (/^(?:show|bring)/.test(t) && ['openTodo', 'openMail', 'openCal', 'menu'].includes(p[0]) && !/\b(?:tab|panel|page|section)\b/.test(t)) return null;
      return { name: 'sagi_app', args: { part: raw }, reply: 'Opened ' + p[1] + '.' };
    }
    return null;
  }
  const ABOUT = '\n\nSAGI stands for Smart Adaptive Generative Intelligence. If anyone asks what SAGI means or what Sagi stands for, say: SAGI is Smart Adaptive Generative Intelligence, your private AI assistant.\n\nYour own app, Sagi, has these parts (the owner may call them tabs, apps, panels or pages): Chats (old chats), To-do (list and reminders), Email, Calendar, Files (files and apps on this computer), Daily (jobs Sagi does by herself every day), Meeting (meeting notes), Writing (writing helper), Jobs (job helper and tracker), Phone (put Sagi on the phone: the owner opens Phone on the computer and scans the code with the Sagi app on the phone), Look (nine home designs: Command centre, Orbit, Bento, HUD, Spatial, Daylight, Terminal, Holo Table and Timeline) and Settings. When the owner asks to open one of them, or to change the home design, call sagi_app. Sagi moves less by herself when the animation setting of the computer is off. "Home design" means how Sagi looks, not a house, unless they clearly talk about a room or a house. When they ask what apps or parts you have, list these. Speech can turn "Sagi" into words like Shaggy, Saggy, Sage or Saki: they still mean you.';
  return { act, run, direct, about: () => ABOUT };
})();
