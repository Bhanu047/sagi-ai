'use strict';
// Routines: "movie mode" does several small things at once. The owner makes their own by saying it:
// "When I say party mode, set the volume to 80 and play dance music."
const Routine = (() => {
  const { str, need } = Act.kit;
  const READY = {
    movie: ['set brightness to 40', 'set volume to 60', 'dark mode'],
    work: ['set brightness to 80', 'set volume to 30', 'light mode'],
    study: ['set volume to 20', 'set a timer for 25 minutes'],
    gaming: ['set brightness to 100', 'set volume to 70'],
    sleep: ['set brightness to 10', 'set volume to 10', 'dark mode']
  };
  const all = () => ({ ...READY, ...(set.routines || {}) }), names = () => Object.keys(all()).filter(k => all()[k]?.length);
  const key = s => String(s || '').toLowerCase().replace(/^(?:the|my|a|an) /, '').replace(/ (?:mode|routine|time)$/, '').replace(/[^\p{L}\p{M}\p{N} ]/gu, '').trim().slice(0, 40);
  const VERB = '(?:set|turn|open|close|play|start|stop|pause|make|put|lock|mute|unmute|dark|light|type|take|remind|tell|read|show|search|increase|decrease|raise|lower|dim|volume|brightness)';
  const split = s => s.split(new RegExp('\\s*[,;.]+\\s*(?:and then |then |and |also )*|\\s+(?:and then|then|and also)\\s+|\\s+and\\s+(?=' + VERB + '\\b)', 'i')).map(x => x.trim().replace(/^(?:please|also) /i, '')).filter(x => x.length > 2).slice(0, 10);
  const list = () => 'Your routines:\n\n' + names().map(k => '- **' + k + ' mode**: ' + all()[k].join(', ')).join('\n') + '\n\nMake a new one by saying: "When I say party mode, set the volume to 80 and play dance music."';
  const save = (n, steps) => { set.routines = { ...(set.routines || {}), [n]: steps }; saveSet(); };
  // One step: first what Sagi does by herself, then music, apps and websites.
  function step(s) {
    const d = Quick.direct(s); if (d && d.name !== 'run_routine') return { name: d.name || 'control_pc', args: d.args };
    let m = /^(?:play|put on) (.+)$/i.exec(s); if (m) return { name: 'control_pc', args: { action: 'play_music', music: m[1].replace(/^(?:some|the) /i, '') } };
    if (m = /^(?:open|start|launch) (?:the |my )?(.+?)(?: app| website)?$/i.exec(s)) { const SITE = { youtube: 'https://www.youtube.com', netflix: 'https://www.netflix.com', gmail: 'https://mail.google.com', github: 'https://github.com', 'prime video': 'https://www.primevideo.com', hotstar: 'https://www.hotstar.com', linkedin: 'https://www.linkedin.com' }, u = SITE[m[1].toLowerCase()] || (/^[\w-]+(?:\.[\w-]+)+$/.test(m[1]) ? 'https://' + m[1] : ''); return u ? { name: 'open_website', args: { url: u } } : { name: 'open_app', args: { name: m[1] } }; }
    return null;
  }
  Act.T.run_routine = {
    about: 'Start, make, change or delete a routine ("movie mode", "work mode"): several small things at once. Ready ones: movie, work, study, gaming, sleep.',
    args: { action: { type: 'string', enum: ['start', 'save', 'delete', 'list'] }, name: str('For example movie'), steps: { type: 'array', items: { type: 'string' }, description: 'For save: short English orders, like "set volume to 60" or "open Spotify"' } }, must: ['action'],
    async plan(a, x) {
      if (a.action === 'list') return { quiet: true, doing: 'One moment...', done: 'Your routines', run: async () => list() };
      const n = key(need(a.name, 'name')), l = all()[n];
      if (a.action === 'delete') { if (!l) throw Error('There is no routine called ' + n + '.'); return { quiet: true, doing: 'One moment...', done: 'Removed ' + n + ' mode', run: async () => { save(n, []); return 'Okay. ' + n.replace(/^./u, c => c.toUpperCase()) + ' mode is gone.'; } }; }
      if (a.action === 'save') { const s = (Array.isArray(a.steps) ? a.steps : split(String(a.steps || ''))).map(String).filter(Boolean).slice(0, 10); if (!s.length) throw Error('What should happen? Ask the owner.'); return { quiet: true, doing: 'Saving...', done: 'Saved ' + n + ' mode', run: async () => { save(n, s); return 'Saved. Say "' + n + ' mode" and I do this: ' + s.join(', ') + '.'; } }; }
      if (!l?.length) throw Error('There is no routine called ' + n + '. There are: ' + names().join(', ') + '.');
      return { quiet: true, doing: 'Starting ' + n + ' mode...', done: n.replace(/^./u, c => c.toUpperCase()) + ' mode', run: async () => {
        const good = [], bad = [];
        for (const s of l) {
          const p = step(s); if (!p) { const r = More.local(s); if (r) good.push(s); else bad.push(s + ' (I do not know how)'); continue; }
          const t = { acts: [] }, r = await Act.run(p.name, p.args, x.m || t, { ...x, text: s }), e = (x.m || t).acts.at(-1); if (e.no) bad.push(s + ': ' + r.replace(/^It did not work: /, '').replace(/ If another tool[\s\S]*/, '')); else good.push(s);
        }
        return n.replace(/^./u, c => c.toUpperCase()) + ' mode is on' + (good.length ? ': ' + good.map(s => s.replace(/^set (?:the )?/i, '')).join(', ') : '') + '.' + (bad.length ? ' This did not work: ' + bad.join('; ') : '');
      } };
    }
  };
  // "Movie mode", "start my work routine", "when I say party mode, ..."
  function match(t) {
    let m; const N = names().map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), go = args => ({ name: 'run_routine', args, reply: '' });
    if (/^(?:what|which|show|list|tell me)(?: me)?(?: are)?(?: all)?(?: my| your| the)? (?:routines|modes)(?: (?:do you|do i|are there|can you).*)?$/.test(t)) return go({ action: 'list' });
    if (m = /^when(?:ever)? i say (.{2,40}?)(?:,| then | please | you (?:should|must|will|have to) | i want you to )\s*(.+)$/.exec(t) || new RegExp('^when(?:ever)? i say (.{2,40}? (?:mode|routine|time)) (.+)$').exec(t) || /^(?:make|create|add|save|change|set up) (?:a |an |the |my )?(.{2,40}?) (?:mode|routine)(?: to|:|,| that| which| with)+ (.+)$/.exec(t)) { const s = split(m[2]); return s.length && key(m[1]) ? go({ action: 'save', name: m[1], steps: s }) : null; }
    if (m = new RegExp('^(?:delete|remove|forget) (?:the |my )?(' + N + ') (?:mode|routine)$').exec(t)) return go({ action: 'delete', name: m[1] });
    if (m = new RegExp('^(?:(?:start|turn on|switch to|switch on|activate|run|set|go to|go into|enable|begin|put on|its|it is|it\'s)(?: the| my| a)? )?(' + N + ') (?:mode|routine)(?: on)?$').exec(t)) return go({ action: 'start', name: m[1] });
    // A name of their own also works without "mode".
    if ((set.routines || {})[key(t)]?.length && !READY[key(t)]) return go({ action: 'start', name: key(t) });
    return null;
  }
  return { match, split, key, step, list };
})();
