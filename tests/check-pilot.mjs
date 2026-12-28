// Checks Sagi Pilot on Windows with Notepad: she reads the window, types, saves, opens a menu, asks before a risky press,
// refuses a terminal, and stops when Esc is pressed twice. The helper must be running.   node tests/check-pilot.mjs
import assert from 'node:assert/strict';
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const B = 'http://localhost:8765', nap = s => new Promise(r => setTimeout(r, s * 1000));
let turn = 'test-' + Date.now();
const act = async (op, body = {}) => { const r = await fetch(B + '/act?op=' + op, { method: 'POST', headers: { Origin: B }, body: JSON.stringify({ turn, ...body }) }), t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { } return { s: r.status, t, j }; };
const step = async (name, f) => { try { console.log('ok   ' + name + ': ' + (await f() || '')); } catch (e) { console.log('FAIL ' + name + '\n     ' + e.message); process.exitCode = 1; } };
const find = (look, re) => { const l = look.j.text.split('\n').find(x => re.test(x)); assert.ok(l, 'not seen: ' + re + '\n' + look.j.text.slice(0, 1500)); return +l.split('.')[0]; };
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/ping')).ok) break; } catch { } await nap(.5); }

const d = path.join(os.homedir(), 'Documents'), f = path.join(d, 'sagi-pilot-test.txt'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(f, '');
spawn('notepad.exe', [f], { detached: true, stdio: 'ignore' }).unref(); await nap(5);
let look;
await step('reads the window: its menus and the text box', async () => {
  look = await act('pilot_look', { name: 'sagi-pilot-test' }); assert.equal(look.s, 200, look.t);
  console.log(look.j.text.split('\n').slice(0, 25).map(l => '     ' + l).join('\n')); find(look, /"File"/); return look.j.count + ' things';
});
await step('types into the text box, in any language, and saves', async () => {
  const box = find(look, /^\d+\. (?:edit|document)\b/); const text = 'Shopping: milk, eggs, నమస్తే';
  const r = await act('pilot_do', { number: box, kind: 'type', text }); assert.equal(r.s, 200, r.t);
  const s = await act('pilot_do', { number: 0, kind: 'key', text: 'save' }); assert.equal(s.s, 200, s.t); await nap(2);
  const got = fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''); assert.match(got, /Shopping: milk, eggs, నమస్తే/); return JSON.stringify(got);
});
await step('opens a menu, and sees what is in it', async () => {
  look = await act('pilot_look', { name: 'sagi-pilot-test' }); const edit = find(look, /menu item "Edit"/);
  const r = await act('pilot_do', { number: edit, kind: 'click' }); assert.equal(r.s, 200, r.t); await nap(1);
  look = await act('pilot_look', { name: '' }); assert.equal(look.s, 200, look.t); assert.match(look.j.text, /Open menu:\s*\n\s*\d+\. menu item/, 'the open menu was not seen:\n' + look.j.text.slice(0, 900)); return r.j.did + ', and sees: ' + look.j.text.split('Open menu:')[1].split('\n').slice(1, 6).map(x => x.trim()).join(' | ');
});
await step('a risky press needs the owner\'s Yes', async () => {
  const l = look.j.text.split('\n').find(x => /"(?:Delete|Replace|Remove)/i.test(x) && !/not active/.test(x));
  if (!l) { await act('pilot_do', { number: 0, kind: 'key', text: 'escape' }); return 'no risky item in this Notepad menu: ' + look.j.text.split('\n').slice(0, 12).join(' | '); }
  const n = +l.split('.')[0], w = await act('pilot_what', { number: n }); assert.equal(w.j.risky, true, w.t);
  const r = await act('pilot_do', { number: n, kind: 'click' }); assert.equal(r.s, 400); assert.match(r.t, /NEEDS_YES/);
  await act('pilot_do', { number: 0, kind: 'key', text: 'escape' }); return w.j.name;
});
await step('never works in a terminal', async () => {
  spawn('cmd.exe', ['/c', 'start', 'cmd.exe', '/k', 'title Shell window'], { detached: true, stdio: 'ignore' }).unref(); await nap(3);
  const r = await act('pilot_look', { name: 'Shell window' }); assert.equal(r.s, 400, r.t); assert.match(r.t, /does not work in/); return r.t;
});
await step('Esc pressed twice stops this request, and the next request works again', async () => {
  look = await act('pilot_look', { name: 'sagi-pilot-test' }); assert.equal(look.s, 200, look.t);
  execSync('powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait(\'{ESC}\'); Start-Sleep -Milliseconds 250; [System.Windows.Forms.SendKeys]::SendWait(\'{ESC}\')"'); await nap(1);
  const r = await act('pilot_look', { name: 'sagi-pilot-test' }); assert.equal(r.s, 400, r.t); assert.match(r.t, /stopped/);
  turn = 'test-next-' + Date.now(); const n = await act('pilot_look', { name: 'sagi-pilot-test' }); assert.equal(n.s, 200, n.t); return r.t;
});
await step('a number that is not there is refused', async () => { const r = await act('pilot_do', { number: 999, kind: 'click' }); assert.equal(r.s, 400); return r.t; });
try { execSync('taskkill /im notepad.exe /f', { stdio: 'ignore' }); execSync('taskkill /fi "WINDOWTITLE eq Shell window*" /f', { stdio: 'ignore' }); } catch { }
