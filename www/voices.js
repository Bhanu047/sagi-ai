'use strict';
// Better listening and voices. They come by themselves, quietly, and only once: English and accents for everyone who has
// a voice, the Indian ones when the owner speaks one of those languages. Everything stays on this computer.
const Extra = (() => {
  const state = { en: '', te: '', tl: '', gm: '', in: '', hq: '', tq: '' }, EAR = { te: 'tl', hi: 'hq', ta: 'tq', mr: 'rq', bn: 'bq', pa: 'pq', gu: 'gq' }, moving = k => /^\d+$/.test(state[k]); let running = false, last = 0;
  const read = async (k, go) => { const r = await fetch('/extra?lang=' + k, { method: go ? 'POST' : 'GET' }), t = await r.text(); if (!r.ok) throw Error(t); return /^(?:ready|missing|\d+|error: .*)$/.test(t) ? t : ''; };
  // One download, to its end. A lost connection goes on where it stopped, the next time.
  async function get(k) {
    state[k] = await read(k); if (state[k] === 'ready') return; if (!moving(k)) state[k] = await read(k, true);
    while (moving(k)) { await new Promise(r => setTimeout(r, 2000)); state[k] = await read(k).catch(() => state[k]); }
    if (state[k] === 'ready') fetch('/hear?lang=', { method: 'POST' }).catch(() => {});
  }
  // The second AI speaks Indian languages like a friend. It is large (6.6 GB) and comes through Ollama, like the first one.
  async function gemma() {
    if (models.includes(INDIAN) || !models.length) return;
    // A computer that got the smaller AI has no room for this large one.
    try { const m = (await (await fetch(API + '/api/tags')).json()).models.find(m => /^sagi(?::latest)?$/.test(m.name)); if (m?.size < 5e9) return; } catch { return; } state.gm = '0';
    try {
      const r = await fetch(API + '/api/pull', { method: 'POST', body: JSON.stringify({ model: INDIAN }) }); if (!r.ok) throw Error(); const rd = r.body.getReader(); while (!(await rd.read()).done); await check();
    } catch { } state.gm = models.includes(INDIAN) ? 'ready' : 'missing';
  }
  async function quietly() {
    if (running || navigator.connection?.saveData || Date.now() - last < 6e5) return; running = true; last = Date.now();
    try {
      if (await (await fetch('/voice')).text() !== 'ready') return; await get('en');
      if (isIndian(set.near)) { await get('in'); await get('te'); for (const [l, k] of Object.entries(EAR)) if (state.te === 'ready' && (set.near === l || (set.tongues?.[l] || 0) >= 2)) await get(k); if ((navigator.deviceMemory || 0) >= 8) await gemma(); }
    } catch { } finally { running = false; }
  }
  async function begin() {
    try { for (const k of ['en', 'te', 'tl', 'in', ...Object.values(EAR), ...WORLD]) state[k] = await read(k); } catch { }
    setTimeout(quietly, 20000); setInterval(quietly, 36e5);
  }
  // Sagi wants to say something in a language that has no voice here yet. It comes once, and she says so.
  const coming = new Set();
  async function voice(k) {
    if (coming.has(k) || state[k] === 'ready') return; coming.add(k); toast('A voice for this language is coming. It takes a few minutes.');
    try { await get(k); if (state[k] === 'ready') toast('The new voice is ready.'); } catch { } if (state[k] !== 'ready') setTimeout(() => coming.delete(k), 3e5);
  }
  // A listener of its own for the language that was asked for. Until it is here, the one for all listens.
  async function hear(l) { try { if (state.te !== 'ready') await get('te'); const k = EAR[l]; if (k && state[k] !== 'ready' && !coming.has(k)) { coming.add(k); await get(k); coming.delete(k); } if (!isIndian(set.near)) await get('in'); } catch { coming.delete(EAR[l]); } }
  // The owner speaks an Indian language for the first time.
  const need = l => { if (isIndian(l) && set.near && state.te !== 'ready' && !running) { last = 0; quietly(); } };
  const fetch1 = k => { if (!coming.has(k)) { coming.add(k); get(k).catch(() => {}).finally(() => coming.delete(k)); } };
  return { fetch: fetch1, begin, need, hear, voice, quietly, state: k => state[k], ready: k => state[k] === 'ready' };
})();
