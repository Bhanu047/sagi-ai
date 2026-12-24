// Checks the orders for the computer itself: brightness, shutting down (and stopping that), screenshots, settings, typing.
// The helper must be running.   node tests/check-pc.mjs
import assert from 'node:assert/strict';
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const B = 'http://localhost:8765', WIN = process.platform === 'win32', nap = s => new Promise(r => setTimeout(r, s * 1000));
const act = async (op, body = {}) => { const r = await fetch(B + '/act?op=' + op, { method: 'POST', headers: { Origin: B }, body: JSON.stringify(body) }), t = await r.text(); return { s: r.status, t, get j() { return JSON.parse(t); } }; };
const step = async (name, f) => { try { console.log('ok   ' + name + ': ' + (await f() || '')); } catch (e) { console.log('FAIL ' + name + '\n     ' + e.message); process.exitCode = 1; } };
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/ping')).ok) break; } catch { } await nap(.5); }
// These computers have no real screen, so "not possible" is a good answer too. It has to be said in clear words.
await step('brightness', async () => { const r = await act('control', { kind: 'set_brightness', count: 61 }); if (r.s !== 200) assert.match(r.t, /does not let programs|did not allow/); return r.s + ' ' + r.t; });
await step('shutting down can be stopped', async () => { const a = await act('control', { kind: 'shut_down' }), b = await act('control', { kind: 'cancel_shut_down' }); assert.equal(a.s, 200, a.t); assert.equal(b.s, 200, b.t); const c = await act('control', { kind: 'cancel_shut_down' }); assert.equal(c.s, 400); return c.t; });
await step('screenshot', async () => { const r = await act('control', { kind: 'screenshot' }); if (r.s !== 200 && !WIN) { assert.match(r.t, /Screen Recording/); return r.t; } assert.equal(r.s, 200, r.t); const f = r.j.path.replace(/^~/, os.homedir()), n = fs.statSync(f).size; assert.ok(n > 1000); fs.unlinkSync(f); return r.j.path + ' ' + n; });
await step('settings', async () => { const r = await act('settings', { name: 'display' }), b = await act('settings', { name: 'calc.exe' }); assert.equal(b.s, 400); return r.s + ' ' + r.t; });
await step('type into another program', async () => {
  const d = path.join(os.homedir(), 'Documents', 'Sagi type test'), f = path.join(d, 'note.txt'), text = 'Hello from Sagi, నమస్తే 5+5=10\nSecond line'; fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(f, '');
  if (WIN) spawn('notepad.exe', [f], { detached: true, stdio: 'ignore' }).unref(); else execSync(`open -a TextEdit "${f}"`); await nap(6);
  const r = await act('type', { words: text, name: WIN ? 'notepad' : 'TextEdit', kind: 'save' }); console.log('     ' + r.s + ' ' + r.t); if (r.s !== 200 && !WIN) { assert.match(r.t, /Accessibility/); return r.t; } assert.equal(r.s, 200, r.t); await nap(4);
  const got = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n').replace(/^\uFEFF/, ''); if (WIN) assert.equal(got, text); else assert.match(got, /Hello from Sagi, నమస్తే/);
  const last = await act('type', { words: ' and more', name: '' }); console.log('     without a name: ' + last.s + ' ' + last.t); return JSON.stringify(got);
});
await step('never into a command window', async () => { if (WIN) { spawn('cmd.exe', ['/c', 'start', 'cmd.exe', '/k', 'title Shell window'], { detached: true, stdio: 'ignore' }).unref(); await nap(4); } const r = await act('type', { words: 'echo no', name: WIN ? 'Shell window' : 'Terminal', kind: 'enter' }); assert.equal(r.s, 400, r.t); assert.match(r.t, /For your safety/); return r.t; });
await step('unknown keys and windows', async () => { const a = await act('type', { kind: 'delete_all', name: WIN ? 'notepad' : 'TextEdit' }), b = await act('type', { words: 'x', name: 'No such program 42' }); assert.equal(a.s, 400); assert.equal(b.s, 400); return b.t; });
if (WIN) try { execSync('taskkill /im notepad.exe /f', { stdio: 'ignore' }); } catch { }
await step('the words of a YouTube video', async () => { const r = await act('captions', { url: 'dQw4w9WgXcQ' }), b = await act('captions', { url: 'http://localhost/' }); assert.equal(b.s, 400); if (r.s !== 200) { assert.match(r.t, /YouTube|captions/); return 'YouTube said no to this computer: ' + r.t; } assert.ok(r.j.lines.length > 5); return r.j.title + ', ' + r.j.lines.length + ' lines, ' + r.j.lang + ', ' + JSON.stringify(r.j.lines.slice(0, 3)); });
await step('pictures from Wikimedia', async () => { let l; for (let i = 0; i < 4 && !l?.query; i++) { if (i) await nap(5); l = await (await fetch('https://commons.wikimedia.org/w/api.php?origin=*&format=json&action=query&generator=search&gsrnamespace=6&gsrlimit=5&prop=imageinfo&iiprop=url%7Cmime%7Csize&iiurlwidth=480&gsrsearch=' + encodeURIComponent('filetype:bitmap Taj Mahal'), { headers: { 'User-Agent': 'SagiAI-test/1 (https://github.com/Bhanu047/sagi-ai)' } })).json().catch(() => null); } if (!l?.query) return 'Wikimedia did not answer this computer'; const p = Object.values(l.query.pages).find(p => /jpeg/.test(p.imageinfo[0].mime)).imageinfo[0]; console.log('     ' + p.thumburl + ' ' + p.url); const r = await act('savepic', { url: p.thumburl, name: 'Sagi test: picture?' }), b = await act('savepic', { url: 'https://example.com/a.png', name: 'x' }); assert.equal(b.s, 400); if (r.s !== 200) { assert.match(r.t, /could not be downloaded/); return r.t; } const f = r.j.path.replace(/^~/, os.homedir()), n = fs.statSync(f).size; fs.unlinkSync(f); assert.ok(n > 5000); return r.j.path + ' ' + n; });
