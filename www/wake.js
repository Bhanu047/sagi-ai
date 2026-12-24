'use strict';
// "Hey Sagi" starts a conversation without a click. It works while Sagi is open, also when the window is minimized.
// Sound stays in memory for a few seconds and goes only to Sagi's own speech engine on this computer.
const Wake = (() => {
  // The speech engine writes "Sagi" in many ways: soggy, saag, saugi, sargi...
  const HEY = '(?:(?:a\\W+)?(?:hey+|hei|hello)|a?hei|ihe|rei|hai|hi|high|okay|okey|okei|oke|ok|he|namaste)', NAME = '(?:s[ao][a-z]{0,3}g[a-z]{0,3}|sa g[ie])';
  const CALL = new RegExp('^\\W*(?:' + HEY + '\\W+' + NAME + '|(?:hey?|hei|hai|i)' + NAME + '|a\\W+sagi)\\b\\W*', 'i');
  const NEAR = /^\W*(?:hey|hi|hai|high)\W+(?:saudi|sadi|saddy|soddy|sobby|saad)\W*$/i;
  const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();
  const COMMON = /^(?:hey|hi|hello|yes|no|ok|okay|you|bye|so|oh|thank you|thanks|he|hmm|i|a|the|um|uh)$/;
  // Returns null, or what was said after the name ('' when it was only the name).
  function called(text, learned = []) {
    const m = text.match(CALL); if (m) return text.slice(m[0].length).trim();
    return NEAR.test(text) || learned.includes(norm(text)) ? '' : null;
  }
  // "Bye Sagi", also when the engine writes "Bye bye, soggy", "Okay, by Saag", "Baisagi" or "Bye, Saudi".
  const LEAD = '(?:(?:ok|okay|okey|okei|alright|all right|thank you|thanks|no|well|so|good) )*';
  const BYES = [new RegExp('^' + LEAD + '(?:(?:bye|by|bi|bai|bhai|vai|pai|my) ?)+s[ao][a-z]{0,3}[gdk][a-z]{0,3}$'), new RegExp('^' + LEAD + 'buy s[ao][a-z]{0,2}g(?:i|ie|y|ee|h?i)?$'), /^(?:bye|by|bai) (?:sod|sony|some|saad|sobby)$/, /\b(?:bye|goodbye) s[ao][a-z]{0,3}g[a-z]{0,3}$/];
  const bye = text => { const t = norm(text); return t.split(' ').length <= 12 && !/ soda$| socks$/.test(t) && BYES.some(r => r.test(t)); };
  // With a strong accent the listener sometimes writes a short English word in Russian letters, like "\u0425\u0435\u0439 \u0441\u0430\u0433\u0438" for "Hey Sagi".
  const RU = Object.fromEntries([...'\u0430\u0431\u0432\u0433\u0434\u0435\u0436\u0437\u0438\u0439\u043a\u043b\u043c\u043d\u043e\u043f\u0440\u0441\u0442\u0443\u0444\u0445\u044b\u044d'].map((c, i) => [c, 'abvgdejziiklmnoprstufhie'[i]]));
  const latin = t => t.replace(/[\u0400-\u04ff]/g, c => { const l = RU[c.toLowerCase()] || ''; return c === c.toLowerCase() ? l : l.toUpperCase(); });
  const RATE = 16000;
  let on = null, teach = null, state = '';
  const free = () => on && !conv && !rec && !job && !busy() && !Meeting.on;
  const join = l => { const o = new Float32Array(l.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of l) { o.set(x, i); i += x.length; } return o; };
  const hear = async f => { const r = await fetch('/stt?lang=en', { method: 'POST', body: wav(f) }); if (!r.ok) throw Error(await r.text()); return latin((await r.text()).replace(/\[[^\]]*\]|\([^)]*\)/g, '').trim()); };
  function chime(ctx) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 660; o.frequency.setValueAtTime(880, ctx.currentTime + .09); g.gain.setValueAtTime(.0001, ctx.currentTime); g.gain.exponentialRampToValueAtTime(.12, ctx.currentTime + .02); g.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + .28); o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + .3); }
  async function heard(sound, me) {
    try {
      if (teach) return teach(await hear(sound));
      const head = sound.subarray(0, Math.min(sound.length, 2.4 * RATE)), first = await hear(head);
      if (on !== me || !free() || called(first, set.wakeWords) === null) return;
      const rest = head.length === sound.length ? called(first, set.wakeWords) : called(await hear(sound), set.wakeWords) || '';
      if (on !== me || !free()) return;
      window.chrome?.webview?.postMessage('front'); document.querySelectorAll('dialog[open]').forEach(d => d.close());
      if (rest.replace(/\W/g, '').length < 3) { chime(me.ctx); await wait(320); converse(); } else converse(rest.replace(/^./, c => c.toUpperCase()));
    } catch { /* one missed call is fine */ }
  }
  async function start() {
    if (on) return; const me = on = {};
    try {
      if (await fetch('/voice').then(r => r.text()) !== 'ready') throw Error('Voice is not set up yet. Run the Sagi setup again to download it.');
      me.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      me.ctx = new AudioContext({ sampleRate: RATE }); await me.ctx.audioWorklet.addModule('/ear.js');
      if (on !== me) return end(me);
      const node = new AudioWorkletNode(me.ctx, 'ear', { numberOfOutputs: 0 }); me.ctx.createMediaStreamSource(me.stream).connect(node);
      let before = [], now = null, quiet = 0, loud = 0, floor = .01, working = false;
      node.port.onmessage = ({ data }) => { // a tenth of a second
        let e = 0; for (const x of data) e += x * x; const v = Math.sqrt(e / data.length); floor = Math.min(floor * 1.01 + 1e-6, Math.max(v, .0005));
        const voice = v > Math.max(.006, floor * 3);
        if (!teach && !free()) { now = null; before = []; return; }
        if (!now) { before.push(data); if (before.length > 4) before.shift(); if (voice) { now = before; before = []; quiet = 0; loud = 1; } return; }
        now.push(data); if (voice) { loud++; quiet = 0; } else quiet++;
        if (quiet < 7 && now.length < 120) return;
        const l = now, enough = loud >= 3; now = null; if (!enough || working) return; working = true; heard(join(l), me).finally(() => { working = false; });
      };
      me.stream.getTracks()[0].onended = () => { if (on === me) { end(me); on = null; show(); setTimeout(() => { if (set.wake) start(); }, 5000); } };
      if (me.ctx.state === 'suspended') { const go = () => me.ctx.resume(); addEventListener('pointerdown', go, { once: true }); addEventListener('keydown', go, { once: true }); go(); }
      fetch('/hear?lang=en', { method: 'POST' }).catch(() => {}); show();
    } catch (e) {
      if (on === me) on = null; end(me); show();
      if (state !== 'told') { state = 'told'; toast(e.name === 'NotAllowedError' ? 'Please allow the microphone for Sagi, then turn on "Hey Sagi" again.' : e.name === 'NotFoundError' ? 'No microphone found. Plug one in and try again.' : e.message); }
    }
  }
  const end = me => { me.stream?.getTracks().forEach(t => { t.onended = null; t.stop(); }); me.ctx?.close().catch(() => {}); };
  function stop() { if (on) { end(on); on = null; } teach = null; show(); }
  function show() { $('box').placeholder = on ? 'Message Sagi, or say "Hey Sagi"' : 'Message Sagi'; $('wake').checked = !!set.wake; $('teachRow').hidden = !set.wake; }
  async function lesson() {
    if (conv || rec || job) return toast('Wait for Sagi to finish first.'); if (!on) await start(); if (!on) return;
    hush(); const words = [], t = $('teachT'), b = $('teachB'), over = m => { teach = null; clearTimeout(timer); b.textContent = 'Teach Sagi my voice'; t.textContent = m; };
    if (teach) return over(''); let timer = setTimeout(() => over('I did not hear you. Check the microphone and try again.'), 40000);
    b.textContent = 'Stop'; t.textContent = 'Say "Hey Sagi" now. 1 of 3';
    teach = text => { const w = norm(text); if (w.length < 3) return; words.push(w); if (words.length < 3) { t.textContent = 'Good. Say it again. ' + (words.length + 1) + ' of 3'; return; }
      const good = words.filter(x => x.split(' ').length <= 4 && !COMMON.test(x)); set.wakeWords = [...new Set([...good, ...(set.wakeWords || [])])].slice(0, 12); saveSet(); over(good.length > 1 ? 'Done. Sagi knows how you say it. Try it now.' : 'That was hard to hear. Try once more, a little slower.'); };
  }
  // While Sagi speaks in a conversation, the owner can stop her by voice: "Sagi", "Hey Sagi", "stop", "wait".
  const SAGI = /\b(?:s[ao]+g+h?(?:i|ie|ee|y|ey|e)|sahgi|sagee|saggi|sargi|saki)\b/i, HALT = /\b(?:stop|wait|enough|quiet|pause|hold on|shut up|cancel|aagu|aapu|aagandi|ruko|bas)\b/i;
  function halts(text, saying, learned) {
    const t = norm(text), n = t.split(' ').length; if (!t || n > 7) return false; const s = norm(saying || '');
    if (called(text, learned) !== null || SAGI.test(t)) return !SAGI.test(s) && !/sagi|sah ghee/.test(s);
    const m = HALT.exec(t); return !!m && n <= 5 && !s.includes(m[0].toLowerCase());
  }
  async function guard(me) {
    let stream, ctx; const live = () => conv === me, speaking = () => live() && !rec && (snd || synth?.speaking || queue.length);
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: false } }); ctx = new AudioContext({ sampleRate: RATE }); await ctx.audioWorklet.addModule('/ear.js');
      const node = new AudioWorkletNode(ctx, 'ear', { numberOfOutputs: 0 }); ctx.createMediaStreamSource(stream).connect(node); let last = [], loud = 0, since = 0, floor = .01, working = false;
      node.port.onmessage = ({ data }) => { // a tenth of a second
        if (!speaking()) { last = []; loud = 0; since = 0; return; }
        let e = 0; for (const x of data) e += x * x; const v = Math.sqrt(e / data.length); floor = Math.min(floor * 1.02 + 1e-6, Math.max(v, .0005)); last.push(data); if (last.length > 20) last.shift(); since++; if (v > Math.max(.008, floor * 3)) loud++;
        if (working || loud < 3 || since < 7) return; loud = 0; since = 0; working = true;
        hear(join(last)).then(t => { if (speaking() && halts(t, $('cvSagi').textContent, set.wakeWords)) { hush(); if (!Act.asking) job?.ctl.abort(); chime(ctx); } }).catch(() => {}).finally(() => { working = false; });
      };
      while (live()) await wait(300);
    } catch { } finally { stream?.getTracks().forEach(t => t.stop()); ctx?.close().catch(() => {}); }
  }
  function begin() {
    $('wake').onchange = e => { set.wake = e.target.checked; saveSet(); state = ''; if (set.wake) { Life.tray(true); toast(set.tray ? 'Say "Hey Sagi" any time, also after you close the window' : 'Say "Hey Sagi" any time Sagi is open'); start(); } else stop(); show(); };
    $('teachB').onclick = lesson; show(); if (set.wake) start();
  }
  return { halts, guard, called, bye, latin, begin, show, get on() { return !!on; } };
})();
