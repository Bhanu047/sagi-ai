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
await step('free space', async () => { const r = await act('space'); assert.equal(r.s, 200, r.t); assert.ok(r.j.free > 1e6 && r.j.all > r.j.free, r.t); return r.t; });
await step('close a program', async () => { const b = await act('window', { name: 'No such program 42', kind: 'close' }); assert.equal(b.s, 400); assert.equal((await act('window', { name: 'x', kind: 'format' })).s, 400); if (WIN) { spawn('charmap.exe', { detached: true, stdio: 'ignore' }).unref(); await nap(4); const m = await act('window', { name: 'character map', kind: 'minimize' }); assert.equal(m.s, 200, m.t); const r = await act('window', { name: 'character map', kind: 'close' }); assert.equal(r.s, 200, r.t); await nap(2); assert.equal((await act('window', { name: 'character map', kind: 'close' })).s, 400); return r.t; } if (/Accessibility/.test(b.t)) return b.t; execSync('open -a TextEdit'); await nap(4); const r = await act('window', { name: 'textedit', kind: 'close' }); return r.s + ' ' + r.t; });
if (WIN) try { execSync('taskkill /im notepad.exe /f', { stdio: 'ignore' }); } catch { }
await step('the words of a YouTube video', async () => { const r = await act('captions', { url: 'dQw4w9WgXcQ' }), b = await act('captions', { url: 'http://localhost/' }); assert.equal(b.s, 400); if (r.s !== 200) { assert.match(r.t, /YouTube|captions/); return 'YouTube said no to this computer: ' + r.t; } assert.ok(r.j.lines.length > 5); return r.j.title + ', ' + r.j.lines.length + ' lines, ' + r.j.lang + ', ' + JSON.stringify(r.j.lines.slice(0, 3)); });
await step('pictures from Wikimedia', async () => { let l; for (let i = 0; i < 4 && !l?.query; i++) { if (i) await nap(5); l = await (await fetch('https://commons.wikimedia.org/w/api.php?origin=*&format=json&action=query&generator=search&gsrnamespace=6&gsrlimit=5&prop=imageinfo&iiprop=url%7Cmime%7Csize&iiurlwidth=480&gsrsearch=' + encodeURIComponent('filetype:bitmap Taj Mahal'), { headers: { 'User-Agent': 'SagiAI-test/1 (https://github.com/Bhanu047/sagi-ai)' } })).json().catch(() => null); } if (!l?.query) return 'Wikimedia did not answer this computer'; const p = Object.values(l.query.pages).find(p => /jpeg/.test(p.imageinfo[0].mime)).imageinfo[0]; console.log('     ' + p.thumburl + ' ' + p.url); const r = await act('savepic', { url: p.thumburl, name: 'Sagi test: picture?' }), b = await act('savepic', { url: 'https://example.com/a.png', name: 'x' }); assert.equal(b.s, 400); if (r.s !== 200) { assert.match(r.t, /could not be downloaded/); return r.t; } const f = r.j.path.replace(/^~/, os.homedir()), n = fs.statSync(f).size; fs.unlinkSync(f); assert.ok(n > 5000); return r.j.path + ' ' + n; });
await step('smart home', async () => { // a small stand-in for Home Assistant
  const http = await import('node:http'), KEY = 'test-key-1234567890-abcdefgh', got = []; const s = http.createServer((q, r) => { let b = ''; q.on('data', x => b += x).on('end', () => { if (q.headers.authorization !== 'Bearer ' + KEY) { r.statusCode = 401; return r.end(); } if (q.method === 'POST') got.push(q.url + ' ' + b); r.setHeader('Content-Type', 'application/json'); r.end(q.url === '/api/states' ? JSON.stringify([{ entity_id: 'light.kitchen', state: 'off', attributes: { friendly_name: 'Küche' } }]) : '[]'); }); }); await new Promise(r => s.listen(18123, '127.0.0.1', r)); const url = 'http://127.0.0.1:18123';
  try {
    assert.equal((await act('home')).s, 400); for (const u of ['http://example.com:8123', 'http://8.8.8.8:8123', 'file:///etc/passwd', url + '/x?y=1', 'http://a:b@192.168.1.2:8123']) assert.equal((await act('homeadd', { url: u, password: KEY })).s, 400, u);
    const bad = await act('homeadd', { url, password: 'wrong-key-1234567890-abc' }); assert.equal(bad.s, 400); assert.match(bad.t, /does not accept/); const a = await act('homeadd', { url: url + '/', password: KEY }); assert.equal(a.s, 200, a.t); assert.equal((await act('homehas')).j.ok, true); assert.equal((await act('home')).j[0].attributes.friendly_name, 'Küche');
    for (const [name, kind, count] of [['light.kitchen', 'turn_on', 40], ['light.kitchen', 'turn_off'], ['climate.main', 'set_temperature', 72], ['media_player.tv', 'volume_set', 30], ['lock.front', 'lock']]) assert.equal((await act('homedo', { name, kind, count: count || 0 })).s, 200, name); assert.equal(got.join('\n').replace(/"entity_id":"[^"]*",?/g, '').replace(/,}/g, '}'), '/api/services/light/turn_on {"brightness_pct":40}\n/api/services/light/turn_off {}\n/api/services/climate/set_temperature {"temperature":72}\n/api/services/media_player/volume_set {"volume_level":0.3}\n/api/services/lock/lock {}');
    for (const [name, kind] of [['lock.front', 'unlock'], ['light.x","y":"z', 'turn_on'], ['shell_command.x', 'turn_on'], ['light.kitchen', 'toggle/../x'], ['light.kitchen', '']]) assert.equal((await act('homedo', { name, kind })).s, 400, kind);
    await act('homedel'); assert.equal((await act('homehas')).j.ok, false); return '5 orders, 5 refused';
  } finally { s.close(); }
});
// The whole PC: keys, mouse, closing many programs, switches, one program's volume.
// A test computer may have no Wi-Fi, no sound or no permission; then a clear sentence is the right answer.
const clear = /Accessibility|did not allow|no Wi-Fi|no Bluetooth|did not switch|let Sagi|only you|not playing|No program is playing|no speakers|needs|Wayland|one volume for all apps|is not open|did not change/;
const okOr = async (op, body) => { const r = await act(op, body); if (r.s !== 200) assert.match(r.t, clear, op + ' ' + JSON.stringify(body) + ': ' + r.t); return op + ' ' + r.s + ' ' + r.t.slice(0, 90); };
await step('shortcuts that are no keys, or only for the owner, are refused', async () => { for (const k of ['ctrl+alt+delete', 'ctrl+banana', '', 'rm -rf', 'ctrl+ctrl+t']) { const r = await act('press', { kind: k }); assert.equal(r.s, 400, k); } return '5 refused'; });
await step('press a key', () => okOr('press', { kind: 'end', name: WIN ? 'notepad' : 'TextEdit' }));
await step('scroll the mouse', () => okOr('mouse', { kind: 'scroll_down', count: 1 }));
await step('mouse orders that do not exist are refused', async () => { assert.equal((await act('mouse', { kind: 'wiggle' })).s, 400); });
await step('list what "close everything" would close, without closing', async () => { const r = await act('closeall', { name: 'nothing here' }); if (r.s !== 200) { assert.match(r.t, clear); return r.t; } assert.ok(Array.isArray(r.j.items)); assert.ok(!r.j.items.some(w => /^(?:cmd|powershell|pwsh|windowsterminal|terminal|iterm2?)$/i.test(w.app)), 'a terminal is on the list'); return r.j.items.length + ' open: ' + r.j.items.map(w => w.app).join(', ').slice(0, 80); });
await step('closing ids that were not listed closes nothing', async () => { const r = await act('closeall', { name: '', words: '123456789' }); if (r.s !== 200) { assert.match(r.t, clear); return r.t; } assert.equal(r.j.closed, 0); });
await step('volume of one program', () => okOr('appvol', { name: 'spotify', kind: 'down' }));
await step('Wi-Fi on', () => okOr('switch', { kind: 'wifi_on' }));
await step('dark mode on and off again', async () => (await okOr('switch', { kind: 'dark_on' })) + ' / ' + (await okOr('switch', { kind: 'dark_off' })));
await step('switches that do not exist are refused', async () => { assert.equal((await act('switch', { kind: 'fly' })).s, 400); });
await step('wallpaper: only a picture, never a protected place', async () => {
  const d = path.join(os.homedir(), 'Pictures'), f = path.join(d, 'Sagi wallpaper test.png'); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(f, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
  assert.equal((await act('switch', { kind: 'wallpaper', path: WIN ? 'C:/Windows/win.ini' : '/etc/passwd' })).s, 400); assert.equal((await act('switch', { kind: 'wallpaper', path: 'Pictures/none.png' })).s, 400);
  return okOr('switch', { kind: 'wallpaper', path: 'Pictures/Sagi wallpaper test.png' });
});
