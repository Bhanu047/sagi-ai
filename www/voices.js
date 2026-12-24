'use strict';
// Better listening and voices. They come by themselves, quietly, and only once: English and accents for everyone who has
// a voice, the Indian ones when the owner speaks one of those languages. Everything stays on this computer.
const Extra = (() => {
  const state = { en: '', te: '', tl: '', gm: '' }, moving = k => /^\d+$/.test(state[k]); let running = false, last = 0;
  const read = async (k, go) => { const r = await fetch('/extra?lang=' + k, { method: go ? 'POST' : 'GET' }), t = await r.text(); if (!r.ok) throw Error(t); return /^(?:ready|missing|\d+|error: .*)$/.test(t) ? t : ''; };
  // One download, to its end. A lost connection goes on where it stopped, the next time.
  async function get(k) {
    state[k] = await read(k); if (state[k] === 'ready') return; if (!moving(k)) state[k] = await read(k, true);
    while (moving(k)) { await new Promise(r => setTimeout(r, 2000)); state[k] = await read(k).catch(() => state[k]); }
    if (state[k] === 'ready') fetch('/hear?lang=', { method: 'POST' }).catch(() => {});
  }
  // The second AI speaks Indian languages like a friend. It is large (6.6 GB) and comes through Ollama, like the first one.
  async function gemma() {
    if (models.includes(INDIAN) || !models.length) return; state.gm = '0';
    try {
      const r = await fetch(API + '/api/pull', { method: 'POST', body: JSON.stringify({ model: INDIAN }) }); if (!r.ok) throw Error(); const rd = r.body.getReader(); while (!(await rd.read()).done); await check();
    } catch { } state.gm = models.includes(INDIAN) ? 'ready' : 'missing';
  }
  async function quietly() {
    if (running || navigator.connection?.saveData || Date.now() - last < 6e5) return; running = true; last = Date.now();
    try {
      if (await (await fetch('/voice')).text() !== 'ready') return; await get('en');
      if (isIndian(set.near)) { await get('te'); if (set.near === 'te' && state.te === 'ready') await get('tl'); if ((navigator.deviceMemory || 0) >= 8) await gemma(); }
    } catch { } finally { running = false; }
  }
  async function begin() {
    try { for (const k of ['en', 'te', 'tl']) state[k] = await read(k); } catch { }
    setTimeout(quietly, 20000); setInterval(quietly, 36e5);
  }
  // The owner speaks an Indian language for the first time.
  const need = l => { if (isIndian(l) && set.near && state.te !== 'ready' && !running) { last = 0; quietly(); } };
  return { begin, need, quietly, state: k => state[k], ready: k => state[k] === 'ready' };
})();
