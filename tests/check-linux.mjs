// Checks Sagi's orders for a Linux Mint XFCE desktop: her window, apps, typing, closing, the Trash, screenshots.
// The helper must be running, on a desktop (DISPLAY).   node tests/check-linux.mjs
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const B = 'http://localhost:8765', nap = s => new Promise(r => setTimeout(r, s * 1000));
const act = async (op, body = {}) => { const r = await fetch(B + '/act?op=' + op, { method: 'POST', headers: { Origin: B }, body: JSON.stringify(body) }), t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { } return { s: r.status, t, j }; };
const step = async (name, f) => { try { console.log('ok   ' + name + ': ' + (await f() || '')); } catch (e) { console.log('FAIL ' + name + '\n     ' + e.message); process.exitCode = 1; } };
const windows = () => execSync('wmctrl -lx').toString();
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/ping')).ok) break; } catch { } await nap(.5); }

await step('Sagi is a window of her own, with her own name for the panel', async () => { const w = windows(); assert.match(w, /SagiAI/); return w.split('\n').find(l => /SagiAI/.test(l)); });
await step('open an app from the menu by its name', async () => {
  const r = await act('app', { name: 'mousepad' }); assert.equal(r.s, 200, r.t); await nap(4); assert.match(windows(), /mousepad/i); return r.t;
});
await step('type into another app, in any language, and save', async () => {
  const d = path.join(os.homedir(), 'Documents'), f = path.join(d, 'sagi-type-test.txt'), text = 'Hello from Sagi, నమస్తే 5+5=10'; fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(f, '');
  execSync(`wmctrl -c mousepad || true; sleep 1; (mousepad "${f}" >/dev/null 2>&1 &)`); await nap(5);
  const r = await act('type', { words: text, name: 'sagi-type-test', kind: 'save' }); assert.equal(r.s, 200, r.t); await nap(2);
  const got = fs.readFileSync(f, 'utf8'); assert.match(got, /Hello from Sagi, నమస్తే 5\+5=10/); return JSON.stringify(got);
});
await step('never types into a terminal', async () => { const r = await act('type', { words: 'rm -rf ~', name: 'terminal' }); assert.equal(r.s, 400); return r.t; });
await step('close a program like its X button', async () => {
  const r = await act('window', { name: 'mousepad', kind: 'close' }); assert.equal(r.s, 200, r.t); await nap(2);
  const b = await act('window', { name: 'No such program 42', kind: 'close' }); assert.equal(b.s, 400); assert.match(b.t, /not open/); return r.t;
});
await step('Sagi never closes herself', async () => { const r = await act('window', { name: 'Sagi', kind: 'close' }); assert.equal(r.s, 400, r.t); assert.match(windows(), /SagiAI/); return r.t; });
await step('deleted files go to the Trash, where they can be brought back', async () => {
  const f = path.join(os.homedir(), 'Documents', 'sagi-trash-test.txt'); fs.writeFileSync(f, 'bring me back');
  const r = await act('trash', { path: f }); assert.equal(r.s, 200, r.t); assert.ok(!fs.existsSync(f));
  assert.ok(fs.existsSync(path.join(os.homedir(), '.local/share/Trash/files/sagi-trash-test.txt')), 'not in the Trash'); return r.t;
});
await step('screenshot', async () => { const r = await act('control', { kind: 'screenshot' }); assert.equal(r.s, 200, r.t); assert.ok(fs.statSync(r.j.path).size > 5000); return r.j.path; });
await step('shutting down can be stopped', async () => { const a = await act('control', { kind: 'shut_down' }), b = await act('control', { kind: 'cancel_shut_down' }); assert.equal(a.s, 200, a.t); assert.equal(b.s, 200, b.t); return 'ok'; });
await step('a missing program is named, with how to install it', async () => { const r = await act('control', { kind: 'set_brightness', count: 51 }); if (r.s !== 200) assert.match(r.t, /sudo apt install|does not let/); return r.s + ' ' + r.t; });
await step('start with the computer, and stop again', async () => {
  const on = await fetch(B + '/startup', { method: 'POST', headers: { Origin: B }, body: 'on' }); assert.equal(on.status, 200, await on.text());
  const f = path.join(os.homedir(), '.config/autostart/sagi-ai.desktop'); assert.match(fs.readFileSync(f, 'utf8'), /sagi-helper" -background/);
  const off = await fetch(B + '/startup', { method: 'POST', headers: { Origin: B }, body: 'off' }); assert.equal(off.status, 200); assert.ok(!fs.existsSync(f)); return 'ok';
});
