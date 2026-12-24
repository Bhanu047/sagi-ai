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
for (const k of ['en', 'te', 'tl', 'in', 'de', 'hq', 'tq', 'rq', 'bq', 'pq', 'gq']) {
  let s = await (await go('/extra?lang=' + k)).text(), seen = ''; const t = Date.now();
  while (/^\d+$/.test(s) && Date.now() - t < 9e5) { seen = s; await wait(1000); s = await (await fetch(B + '/extra?lang=' + k)).text(); assert.equal(await (await fetch(B + '/ping')).text(), 'sagi-ok'); }
  assert.equal(s, 'ready', k + ' stopped at ' + seen); console.log(`downloaded ${k} in ${Math.round((Date.now() - t) / 1000)} s`);
}
await talk('after', { en: .15, hi: .4, te: .4 });
for (const [lang, text] of [['de', 'Guten Morgen, wie kann ich dir heute helfen?'], ['kn', 'ನಮಸ್ಕಾರ, ನಾನು ಕನ್ನಡದಲ್ಲಿ ಮಾತನಾಡುತ್ತೇನೆ'], ['ml', 'നമസ്കാരം, ഞാൻ മലയാളത്തിൽ സംസാരിക്കുന്നു'], ['ta', 'வணக்கம், நான் தமிழில் பேசுகிறேன்']]) { const t = Date.now(), r = await go(`/tts?sid=2&speed=76&lang=${lang}`, text), b = await r.arrayBuffer(); assert.equal(r.status, 200, Buffer.from(b).toString()); const v = new DataView(b), x = new Int16Array(b.slice(44)); let e = 0; for (const y of x) e = Math.max(e, Math.abs(y)); console.log(`voice ${lang}: ${(x.length / v.getUint32(24, true)).toFixed(1)} s, loudest ${e}, made in ${Date.now() - t} ms`); assert.ok(x.length > 20000 && e > 3000, 'no sound'); }
await talk('again', { en: .15, te: .4 });
// Sagi follows the speaker: the language changes with every sentence, and nobody tells her which one it is.
const auto = [['ta', 2, 'உனக்கு தமிழ் தெரியுமா, தமிழ்ல பேசு'], ['kn', 2, 'ನಿಮಗೆ ಕನ್ನಡ ಗೊತ್ತಾ, ಕನ್ನಡದಲ್ಲಿ ಮಾತಾಡಿ'], ['ml', 2, 'നിങ്ങൾക്ക് മലയാളം അറിയാമോ'], ['ta', 2, 'எனக்கு ஒரு பாட்டு போடு, இன்னைக்கு வானிலை எப்படி இருக்கு'], ['hi', 31, 'मुझे क्या बात करना है, तेरे को मेरे बारे में क्या पता है'], ['hi', 31, 'तुम क्या कर रहे हो?'], ['te', 2, 'సరే, నిన్ను చేసింది ఎవరు?'], ['te', 2, 'సో తెలుగులో మాట్లాడుదాం ఇంకా'], ['te', 2, 'అటజని కాంచె భూమిసురుడంబర చుంబి శిరస్సరజ్ఝరీ పటల ముహుర్ముహుర్లుఠ దభంగ తరంగ మృదంగ నిస్వన స్ఫుట నటనానుకూల పరిఫుల్ల కలాప కలాపిజాలమున్'], ['en', 2, 'What should I cook for dinner tonight?'], ['te', 2, 'నమస్కారం, ఈ రోజు వాతావరణం చాలా బాగుంది.'], ['en', 31, 'Set a reminder in one minute to drink some water.'], ['te', 2, 'నాకు ఒక పాట పెట్టు.'], ['te', 2, 'మీ పేరు ఏమిటి?'], ['en', 32, 'Can you speak?'], ['te', 2, 'రేపు ఉదయం నాకు గుర్తు చేయి.'], ['en', 2, 'Open Brave browser.']]; let good = 0;
await go('/hear?lang=');
// The owner asked for Kannada: then every sentence is Kannada, and a clear Telugu one is still Telugu.
for (const [lang, near, text] of [['mr', 'mr,te', 'मला मराठीत सांग, आज हवामान कसं आहे'], ['mr', 'te', 'तुला मराठी येते का, मला मराठीत सांग'], ['bn', 'bn,te', 'আজ আবহাওয়া খুব ভালো'], ['pa', 'pa,te', 'ਅੱਜ ਮੌਸਮ ਬਹੁਤ ਵਧੀਆ ਹੈ'], ['kn', 'kn,te', 'ಸದಾ ಕನ್ನಡ ಮೂವಿಗಳು ಬೆಸ್ಟ್ ಕೊಡುತ್ತವೆ'], ['kn', 'kn,te', 'ಇದು ಒಳ್ಳೆಯ ಸಿನಿಮಾ'], ['te', 'kn,te', 'నాకు తెలుగులో చెప్పండి'], ['kn', 'te,kn', 'ಬೆಂಗಳೂರಿನಲ್ಲಿ ಮಳೆ ಬರುತ್ತಿದೆ']]) {
  const b = await (await go(`/tts?sid=2&speed=85&lang=${lang}`, text)).arrayBuffer(), h = await go('/stt?lang=&near=' + near, slow(b)); console.log(`asked ${near} ${lang}: ${h.headers.get('x-sagi-lang') === lang ? 'ok' : 'WRONG ' + h.headers.get('x-sagi-lang')}: ${text} => ${await h.text()}`);
}
// Silence and room noise are not words, in no language.
for (const [name, f] of [['silence', () => 0], ['soft noise', () => (Math.random() - .5) * 400], ['fan', i => Math.sin(i / 21) * 700 + (Math.random() - .5) * 700], ['loud noise', () => (Math.random() - .5) * 6000]]) {
  const n = 32000, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(f(i)), 44 + i * 2);
  const w = JSON.parse(await (await go('/stt?lang=&near=te', b)).text().then(t => /^\s*\{/.test(t) ? t : JSON.stringify({ text: t }))).text.trim(); console.log(`asked ${name}: ${w ? 'WRONG ' + w : 'ok, no words'}`); assert.ok(w.split(/\s+/).length < 3, w);
}
for (const [lang, sid, text] of auto) {
  const b = await (await go(`/tts?sid=${sid}&speed=95&lang=${lang}`, text)).arrayBuffer(), t = Date.now(), h = await go('/stt?lang=&near=te', slow(b)), words = await h.text(), got = h.headers.get('x-sagi-lang'); good += got === lang;
  console.log(`follow ${lang}: ${got === lang ? 'ok' : 'WRONG ' + got}, ${Date.now() - t} ms, ${(b.byteLength / 44100).toFixed(1)} s of speech: ${words}`); assert.equal(h.status, 200, words);
}
console.log(good + ' of ' + auto.length + ' languages right'); assert.ok(good >= auto.length - 3);
