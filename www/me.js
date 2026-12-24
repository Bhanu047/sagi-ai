'use strict';
// Sagi knows the owner's voice. "Learn my voice", then four sentences. After that email, files, the calendar and old chats open by
// voice only for the owner. The voice stays on this computer as a list of numbers. It is a help, not a lock: a good recording can
// fool it, so sending and deleting still ask for a Yes, and typing always works.
const Me = (() => {
  const LIMIT = .42, NEED = 4, PRIVATE = /^(?:find_files|read_file|open_file|move_file|delete_file|list_emails|read_email|send_email|send_message|call_person|delete_email|read_calendar|day_summary|search_chats|look_at_screen|bills)$/;
  let got = null, last = null, sure = 0; // got: sentences while learning. last: how much the last sentence sounded like the owner, or null
  const unit = v => { const n = Math.hypot(...v) || 1; return v.map(x => x / n); }, like = (a, b) => a.reduce((s, x, i) => s + x * (b[i] || 0), 0), mean = l => unit(l[0].map((_, i) => l.reduce((s, v) => s + v[i], 0)));
  const on = () => Array.isArray(set.me) && set.me.length > 50, name = () => set.name || 'the owner';
  async function who(wav) { const r = await fetch('/who', { method: 'POST', body: wav }), t = await r.text(); if (!r.ok) throw Error(t); const v = t.split(',').map(Number); if (v.length < 50 || v.some(x => !isFinite(x))) throw Error('No result.'); return unit(v); }
  // Every spoken sentence comes by here while it is needed. Under 1.2 seconds nobody can tell, so the last sure answer counts for a moment.
  async function hear(wav) {
    if (!conv || !on() && !got) return; const sec = (wav.byteLength - 44) / 32000;
    if (sec < 1.2) { if (!got && Date.now() - sure > 6e4) last = null; return; }
    try { const v = await who(wav); if (got) { got.now = v; return; } last = like(v, set.me); if (last >= LIMIT) sure = Date.now(); if (last >= .6) { set.me = unit(set.me.map((x, i) => x * .97 + v[i] * .03)).map(x => +x.toFixed(4)); saveSet(); } } catch { last = null; }
  }
  const other = () => !!conv && on() && last !== null && last < LIMIT;
  const blocks = n => other() && PRIVATE.test(n);
  const NO = 'That did not sound like you. I open private things by voice only for the owner. Please say it again, a little longer, or type it.';
  const ready = async () => { if (await (await fetch('/extra?lang=me')).text().catch(() => '') === 'ready') return true; Extra.fetch('me'); return false; };
  const ASK = ['Tell me what you did today.', 'Tell me about a place that you like.', 'Say what you want to eat tonight, and why.', 'Now count from one to ten.'];
  function order(text) {
    const t = text.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[?.! ]+$/, '').replace(/^(?:(?:hey|hi|ok|okay|please|can you|could you|will you|i want you to|sagi)[ ,]+)+/, '');
    if (got && conv) {
      if (/^(?:stop|cancel|never mind|no)$/.test(t)) { got = null; return 'Okay. I stopped learning your voice.'; }
      if (got.now) { got.l.push(got.now); got.now = null; } else return 'That was too short. Please say a longer sentence.';
      if (got.l.length < NEED) return 'Good. ' + ASK[got.l.length];
      const l = got.l, m = mean(l), worst = Math.min(...l.map(v => like(v, m))); got = null; if (worst < .5) return 'The sentences did not sound like one person. Please try again in a quiet room: say "Learn my voice".';
      set.me = m.map(x => +x.toFixed(4)); saveSet(); last = 1; sure = Date.now(); return 'Thank you' + (set.name ? ', ' + set.name : '') + '. I know your voice now. Email, files, your calendar and old chats open by voice only for you. Say "Forget my voice" to turn it off.';
    }
    if (/^(?:learn|remember|save|train|recognize|recognise|register|teach you|get to know) my voice(?: again| now)?$/.test(t)) {
      const first = 'I need four sentences from you, in a quiet place. ' + ASK[0]; ready().then(ok => { if (!ok) return toast('Sagi is getting ready to tell voices apart (30 MB). Say "Learn my voice" again in a minute.'); got = { l: [], now: null }; if (!conv) converse(null, first); });
      return conv ? first : 'I need four sentences from you, in a quiet place. Talk to me now.';
    }
    if (/^(?:forget|delete|remove|erase) my voice(?: ?print)?$/.test(t)) { if (!on()) return 'I have not learned your voice.'; if (other()) return NO; delete set.me; last = null; saveSet(); return 'Okay. I forgot your voice. Everyone who talks to me can ask for everything now.'; }
    if (/^(?:do you (?:know|recognize|recognise) (?:me|my voice)|(?:is|does) (?:this|that|it) (?:me|sound like me)|who is (?:speaking|talking)|am i the owner)$/.test(t)) return !on() ? 'Not yet. Say "Learn my voice", and I do.' : !conv ? 'I know your voice. I check it when you talk to me.' : last === null ? 'That was too short to tell.' : last >= LIMIT ? 'Yes, that sounds like ' + name() + '.' : 'That does not sound like ' + name() + '.';
    return null;
  }
  return { order, hear, blocks, other, NO, get on() { return on(); }, get learning() { return !!got; }, test: { mean, like, unit, set: x => { last = x; } } };
})();
