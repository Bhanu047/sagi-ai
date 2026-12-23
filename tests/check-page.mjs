// Sagi reads real websites through her helper, and refuses anything at home. Needs the internet.
import assert from 'node:assert/strict';
const B = 'http://localhost:8765', go = async (op, url) => { const t = Date.now(), r = await fetch(B + '/act?op=' + op, { method: 'POST', headers: { Origin: B }, body: JSON.stringify({ url }) }), s = await r.text(); return { ok: r.ok, s, ms: Date.now() - t }; };
const words = h => h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/ping')).ok) break; } catch { } await new Promise(r => setTimeout(r, 500)); }
for (const [op, url] of [['page', 'https://bhanuvejendla.com'], ['render', 'https://bhanuvejendla.com'], ['page', 'https://en.wikipedia.org/wiki/Telugu_language'], ['render', 'https://example.com']]) { const r = await go(op, url), w = r.ok ? words(JSON.parse(r.s).html) : r.s; console.log(`${op} ${url}: ${r.ok ? 'ok' : 'NO'}, ${r.ms} ms, ${w.length} letters: ${w.slice(0, 220)}`); assert.ok(r.ok, w); }
for (const url of ['http://localhost:8765/', 'http://127.0.0.1:11434/', 'http://192.168.1.1/', 'http://[::1]:8765/', 'http://169.254.169.254/', 'file:///etc/passwd', 'http://10.0.0.1/', 'https://this-site-does-not-exist-sagi.example/']) for (const op of ['page', 'render']) { const r = await go(op, url); assert.equal(r.ok, false, op + ' ' + url); if (op === 'page') console.log('refused ' + url + ': ' + r.s); }
console.log('reading websites works');
