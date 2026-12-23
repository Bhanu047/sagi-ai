// Downloads the extra listeners and voices through Sagi's helper, then lets Sagi speak and listen to herself in three languages.
//   node tests/check-voices.mjs
import assert from 'node:assert/strict';
const B = 'http://localhost:8765', go = (p, body = '') => fetch(B + p, { method: 'POST', headers: { Origin: B }, body });
const wait = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/ping')).ok) break; } catch { } await wait(500); }
assert.equal((await fetch(B + '/extra?lang=en', { method: 'POST', headers: { Origin: 'https://evil.example' } })).status, 403);
assert.equal((await go('/extra?lang=xx')).status, 500);
const samples = [['en', 2, 'Hello, your meeting with the bank is at five today.'], ['hi', 31, 'नमस्ते, आज मौसम बहुत अच्छा है।'], ['te', 2, 'నమస్కారం, ఈ రోజు వాతావరణం చాలా బాగుంది.']];
// A WAV file at any speed -> the 16 kHz WAV that the page sends.
function slow(b) {
  const v = new DataView(b), r = v.getUint32(24, true), x = new Int16Array(b.slice(44)), n = Math.floor(x.length * 16000 / r), o = new ArrayBuffer(44 + n * 2), d = new DataView(o);
  new Uint8Array(o).set(new Uint8Array(b, 0, 44)); d.setUint32(4, 36 + n * 2, true); d.setUint32(24, 16000, true); d.setUint32(28, 32000, true); d.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { const p = i * r / 16000, k = Math.floor(p), f = p - k; d.setInt16(44 + i * 2, Math.round((x[k] || 0) * (1 - f) + (x[k + 1] || 0) * f), true); }
  return o;
}
const norm = s => [...s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '')];
const wrong = (a, b) => { a = norm(a); b = norm(b); let d = b.map((_, i) => i + 1); a.forEach((x, i) => { let p = i, q = i + 1; d = d.map((v, j) => { const c = Math.min(v + 1, q + 1, p + (x !== b[j])); p = v; return q = c; }); }); return (d.at(-1) ?? a.length) / a.length; };
async function talk(name, limit) {
  for (const [lang, sid, text] of samples) {
    if (!limit[lang]) continue;
    let t = Date.now(); const r = await go(`/tts?sid=${sid}&speed=95&lang=${lang}`, text), b = await r.arrayBuffer(); assert.equal(r.status, 200, Buffer.from(b).toString()); const a = Date.now() - t; t = Date.now();
    const h = await go('/stt?lang=' + lang, slow(b)), words = await h.text(); assert.equal(h.status, 200, words); const w = wrong(text, words);
    console.log(`${name} ${lang}: spoke in ${a} ms, understood in ${Date.now() - t} ms, ${Math.round(w * 100)}% different: ${words}`); assert.ok(w <= limit[lang], 'too different');
  }
}
await talk('before', { en: .15, hi: .5 });
for (const k of ['en', 'te']) {
  let s = await (await go('/extra?lang=' + k)).text(), seen = ''; const t = Date.now();
  while (/^\d+$/.test(s) && Date.now() - t < 9e5) { seen = s; await wait(1000); s = await (await fetch(B + '/extra?lang=' + k)).text(); assert.equal(await (await fetch(B + '/ping')).text(), 'sagi-ok'); }
  assert.equal(s, 'ready', k + ' stopped at ' + seen); console.log(`downloaded ${k} in ${Math.round((Date.now() - t) / 1000)} s`);
}
await talk('after', { en: .15, hi: .4, te: .4 });
await talk('again', { en: .15, te: .4 });
