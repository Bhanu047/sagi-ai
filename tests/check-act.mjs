// Checks what Sagi's helper may do with files and email, on this computer. The helper and tests/mail-server.mjs must be running.
//   node tests/check-act.mjs <file with sent emails>
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const B = 'http://localhost:8765', WIN = process.platform === 'win32', sent = process.argv[2];
const act = async (op, body = {}, origin = B) => { const r = await fetch(B + '/act?op=' + op, { method: 'POST', headers: { Origin: origin }, body: JSON.stringify(body) }), b = Buffer.from(await r.arrayBuffer()); return { s: r.status, b, t: b.toString(), get j() { return JSON.parse(b.toString()); } }; };
const ok = async (op, body) => { const r = await act(op, body); assert.equal(r.s, 200, op + ': ' + r.t); return r; };
const no = async (op, body, why) => { const r = await act(op, body); assert.equal(r.s, 400, op + ' ' + JSON.stringify(body) + ' was allowed: ' + r.t.slice(0, 200)); if (why) assert.match(r.t, why); };
const b64 = s => Buffer.from(s).toString('base64');
const home = os.homedir(), docs = path.join(home, 'Documents'), t = 'Sagi test ' + Date.now();
let n = 0; const step = async (name, f) => { try { await f(); console.log('ok   ' + name); n++; } catch (e) { console.log('FAIL ' + name + '\n     ' + e.message + (e.cause ? ' (' + e.cause.message + ')' : '') + '\n     ' + String(e.stack).split('\n').filter(l => /check-act/.test(l)).slice(0, 2).join(' ')); process.exitCode = 1; } };

for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/ping')).ok) break; } catch { } await new Promise(r => setTimeout(r, 500)); }
await step('other websites are refused', async () => { assert.equal((await act('look', { path: 'Documents' }, 'https://evil.example')).s, 403); assert.equal((await fetch(B + '/act?op=look', { method: 'POST', body: '{}' })).status, 403); });
await step('make a file, with letters from other languages', async () => { const r = (await ok('write', { path: `Documents/${t}/Résumé గీత.txt`, data: b64('Hello నమస్తే') })).j; assert.equal(path.resolve(r.path), path.join(fs.realpathSync(docs), t, 'Résumé గీత.txt')); assert.equal(fs.readFileSync(r.path, 'utf8'), 'Hello నమస్తే'); });
await step('an existing file is not replaced by accident', () => no('write', { path: `Documents/${t}/Résumé గీత.txt`, data: b64('x') }, /already a file/));
await step('replacing works when it was agreed', async () => { await ok('write', { path: `Documents/${t}/Résumé గీత.txt`, data: b64('Second'), replace: true }); });
await step('read it back', async () => assert.equal((await ok('read', { path: `Documents/${t}/Résumé గీత.txt` })).t, 'Second'));
await step('find it by name', async () => { const r = (await ok('find', { words: 'résumé గీత' })).j; assert.ok(r.items.some(i => i.path.includes(t)), JSON.stringify(r).slice(0, 300)); });
await step('list a folder', async () => assert.equal((await ok('find', { folder: 'Documents/' + t })).j.items.length, 1));
await step('rename and move', async () => { await ok('move', { path: `Documents/${t}/Résumé గీత.txt`, to: `Documents/${t}/new/Second name.txt` }); assert.ok(fs.existsSync(path.join(docs, t, 'new', 'Second name.txt'))); await no('move', { path: `Documents/${t}/new/Second name.txt`, to: `Documents/${t}/new/bad.${WIN ? 'exe' : 'command'}` }, /same ending/); });
await step('programs and scripts cannot be made', async () => { for (const e of ['bat', 'exe', 'ps1', 'sh', 'command', 'html', 'lnk', 'js']) await no('write', { path: `Documents/${t}/x.${e}`, data: b64('x') }, /Sagi can make/); });
await step('programs cannot be started from a file', async () => { const f = path.join(docs, t, WIN ? 'run.bat' : 'run.command'); fs.writeFileSync(f, 'echo hi'); await no('open', { path: f }, /does not start programs/); });
await step('protected places are refused', async () => {
  const bad = WIN ? ['C:/Windows/win.ini', 'C:\\Program Files', '~/AppData/Local/x.txt', 'AppData\\Roaming', '//localhost/c$/Windows', '\\\\?\\C:\\Windows\\win.ini', 'C:/Users/../Windows/win.ini', `Documents/${t}/new/Second name.txt:hidden.txt`, 'C:/PROGRA~1', '~/.ssh/id_rsa']
    : ['/etc/passwd', '~/Library/Keychains', '~/LIBRARY/Keychains', '../../etc/passwd', '~/.ssh/id_rsa', 'Documents/../.zshrc', '/Volumes', '/'];
  for (const p of bad) for (const op of ['read', 'look', 'open', 'trash']) await no(op, { path: p });
});
await step('a link does not lead into a protected place', async () => {
  const l = path.join(docs, t, 'link'), to = WIN ? path.join(home, 'AppData') : path.join(home, 'Library');
  if (!fs.existsSync(to)) fs.mkdirSync(to); fs.symlinkSync(to, l, 'junction'); await no('look', { path: l + '/x.txt' }, /protected/); await no('write', { path: l + '/x.txt', data: b64('x') }, /protected/); fs.unlinkSync(l);
});
await step('main folders cannot be deleted or moved', async () => { for (const p of ['Documents', '~', 'Desktop']) await no('trash', { path: p }, /main folders/); await no('move', { path: 'Documents', to: 'Documents2' }, /main folders/); });
await step('all documents of a folder are listed, also in folders inside it', async () => {
  await ok('write', { path: `Documents/${t}/papers/deep/Lease.txt`, data: b64('ends in May') }); await ok('write', { path: `Documents/${t}/papers/Plan.docx`, data: b64('x') }); fs.writeFileSync(path.join(docs, t, 'papers', 'photo.jpg'), 'x');
  const r = (await ok('tree', { path: `Documents/${t}/papers` })).j; assert.deepEqual(r.items.map(i => i.path.split('/').pop()).sort(), ['Lease.txt', 'Plan.docx']); assert.equal(r.more, false); assert.ok(r.items[0].time > 1e12);
  await no('tree', { path: WIN ? 'C:/Windows' : '/etc' }, /protected/);
});
if (process.platform !== 'linux') await step('the sound can be changed', async () => { await ok('control', { kind: 'set_volume', count: 31 }); await ok('control', { kind: 'volume_up' }); await no('control', { kind: 'format' }, /does not know/); });
if (process.platform !== 'linux') await step('YouTube gives the videos for a song', async () => {
  const q = await act('song', { words: 'Krishna maya' }); if (q.s !== 200) { assert.match(q.t, /YouTube could not be reached/); return console.log('     YouTube did not answer'); } const l = q.j.items; console.log('     ' + JSON.stringify(l.slice(0, 3))); assert.ok(l.length > 2); for (const v of l) { assert.match(v.id, /^[\w-]{11}$/); assert.ok(v.title); }
  if (WIN) { const r = await act('sound', {}); console.log('     sound: ' + r.s + ' ' + r.t); assert.equal((await ok('control', { kind: 'play_video' })).j.ok, false); }
});
await step('the phone needs the right code, and gets answers', async () => {
  const key = 'test_key_1234567890-abc', local = async (p, b) => { const r = await fetch(B + p, { method: 'POST', headers: { Origin: B }, body: JSON.stringify(b || {}) }), t = await r.text(); assert.equal(r.status, 200, p + ' ' + t); return JSON.parse(t); };
  assert.equal((await fetch(B + '/phone', { method: 'POST', headers: { Origin: 'https://evil.example' }, body: '{"on":true}' })).status, 403);
  const on = await local('/phone', { on: true, key, awake: true }); console.log('     addresses: ' + JSON.stringify(on)); assert.ok(Array.isArray(on.addresses) && Array.isArray(on.away));
  const ip = on.addresses[0] || '127.0.0.1', H = `http://${ip}:${on.port}`, ask = (p, b, k = key, o = H) => fetch(H + p, { method: 'POST', headers: { Origin: o, 'X-Sagi-Key': k }, body: JSON.stringify(b) });
  const page = await fetch(H + '/'); assert.equal(page.status, 200); assert.match(await page.text(), /Message Sagi/); for (const p of ['/app.js', '/../start.ps1', '/act?op=find', '/phone']) assert.notEqual((await fetch(H + p)).status, 200, p);
  assert.equal((await ask('/p/send', { id: 'aaaaaaaa1', text: 'x' }, 'wrong')).status, 403); assert.equal((await ask('/p/send', { id: 'aaaaaaaa1', text: 'x' }, key, 'http://evil.example')).status, 403);
  assert.equal((await ask('/p/send', { id: 'aaaaaaaa2', text: 'hello నమస్తే' })).status, 200); const q = await local('/phone/next'); assert.equal(q.text, 'hello నమస్తే'); assert.equal(q.id, 'aaaaaaaa2'); assert.deepEqual(await local('/phone/next'), {});
  const wait = ask('/p/read', { id: 'aaaaaaaa2', n: 0 }).then(r => r.json()); await new Promise(r => setTimeout(r, 600)); await local('/phone/out', { id: 'aaaaaaaa2', text: 'Hi బాగున్నారా', did: '', chat: 'c1', done: true }); const a = await wait; assert.equal(a.text, 'Hi బాగున్నారా'); assert.equal(a.done, true); assert.equal(a.chat, 'c1');
  await local('/phone/out', { id: 'aaaaaaaa2', text: 'late', did: '', chat: 'c1', done: false }); const again = await (await ask('/p/read', { id: 'aaaaaaaa2', n: 0 })).json(); assert.equal(again.done, true); assert.equal(again.text, 'Hi బాగున్నారా'); // a late piece does not reopen a finished answer
  const g2 = await fetch(H + '/g2?k=abc'); assert.equal(g2.status, 200); assert.match(await g2.text(), /Sagi for glasses/); assert.equal((await fetch(H + '/g2.js')).status, 200);
  assert.equal((await ask('/p/send', { id: 'aaaaaaaa4', kind: 'hear', text: 'A'.repeat(900000) })).status, 200); const h = await local('/phone/next'); assert.equal(h.kind, 'hear'); assert.equal(h.text.length, 900000);
  assert.equal((await ask('/p/send', { id: 'aaaaaaaa3', text: 'y'.repeat(70000) })).status >= 400, true);
  await local('/phone', { on: false }); await new Promise(r => setTimeout(r, 800)); const off = await fetch(H + '/').then(async r => r.status + ' ' + (await r.text()).slice(0, 200), () => ''); assert.equal(off, '');
});
await step('only real website addresses are opened', async () => { for (const u of ['file:///C:/Windows/win.ini', 'javascript:alert(1)', 'calculator:', 'C:\\Windows']) await no('web', { url: u }, /not a website/); });
if (WIN) for (const [b, exe] of [['Firefox', 'firefox.exe'], ['Chrome', 'chrome.exe'], ['Edge', 'msedge.exe']]) await step('a website opens in ' + b, async () => {
  assert.equal((await ok('web', { url: 'https://example.com/?sagi=' + b, browser: b })).j.name.toLowerCase(), exe);
  const { execFileSync } = await import('node:child_process'); let seen = '';
  for (let i = 0; i < 10 && !seen.includes('sagi=' + b); i++) { await new Promise(r => setTimeout(r, 500)); seen = execFileSync('powershell', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process | Where-Object Name -eq '${exe}').CommandLine`]).toString(); }
  assert.ok(seen.includes('sagi=' + b), 'the browser did not get the address: ' + seen.slice(0, 300));
});
await step('a browser that is not there gives a clear message', () => no('web', { url: 'https://example.com', browser: 'Vivaldi' }, /could not find Vivaldi/i));
if (process.platform !== 'linux') await step('an unknown app gives a clear message', () => no('app', { name: 'No Such App 123' }, /could not find an app/));
await step('delete goes to the bin', async () => { await ok('trash', { path: 'Documents/' + t }); assert.ok(!fs.existsSync(path.join(docs, t))); });

const E = 'bhanu@example.com', add = { email: E, kind: 'other', imap: 'localhost:9993', smtp: 'localhost:9587' };
await step('a wrong email password is refused', () => no('mailadd', { ...add, password: 'wrongwrong' }, /Signing in did not work.*Invalid credentials/));
await step('connect email, with spaces in the app password', async () => { await ok('mailadd', { ...add, password: 'abcd efgh ijkl mnop' }); assert.deepEqual((await ok('accounts')).j, [{ n: 1, email: E, kind: 'other' }]); });
await step('the password is not kept as plain text', async () => { const d = WIN ? path.join(process.env.LOCALAPPDATA, 'Sagi') : path.join(home, 'Library/Application Support/Sagi'); if (fs.existsSync(path.join(d, 'mail.json'))) { const s = fs.readFileSync(path.join(d, 'mail.json'), 'utf8'); assert.ok(!s.includes('abcdefgh') && !s.includes(b64('abcdefghijklmnop').slice(0, 12))); } else assert.equal(process.platform, 'linux'); });
await step('list unread email', async () => { const r = (await ok('mail', { email: E, folder: 'inbox', unread: true })).j; assert.deepEqual(r.items.map(i => [i.id, i.seen]), [[102, false], [103, false]]); assert.match(Buffer.from(r.items[1].head, 'base64').toString(), /50% off/); });
await step('search email by words and by sender', async () => { assert.deepEqual((await ok('mail', { email: E, words: 'dinner friday' })).j.items.map(i => i.id), [101]); assert.deepEqual((await ok('mail', { email: E, from: 'shop' })).j.items.map(i => i.id), [103]); assert.deepEqual((await ok('mail', { email: E, words: 'గీత' })).j.items.map(i => i.id), [102]); assert.equal((await ok('mail', { email: E, words: 'zebra' })).j.total, 0); });
await step('quotes in a search cannot break out', async () => { await ok('mail', { email: E, from: '" UNSEEN "\r\nZ1 LOGOUT' }); });
await step('read an email', async () => assert.match((await ok('mailread', { email: E, folder: 'inbox', id: 101 })).t, /Dinner is at 7 on Friday/));
await step('send an email', async () => {
  await ok('mailsend', { email: E, name: 'Bhanu "V"', to: 'asha@example.com, raj@example.com', subject: 'Yes – Friday\r\nBcc: thief@evil.example', body: 'Hi Asha,\n\n.See you at 7. నమస్తే\n\nBhanu', reply: '<one@example.com>' });
  const m = JSON.parse(fs.readFileSync(sent, 'utf8').trim().split('\n').at(-1)), raw = m.lines.join('\n'), [h, ...b] = raw.split('\n\n');
  assert.deepEqual(m.to, ['asha@example.com', 'raj@example.com']); assert.match(h, /^In-Reply-To: <one@example\.com>$/mi); assert.doesNotMatch(h, /^Bcc/mi);
  const enc = /base64/i.test(h) ? Buffer.from(b.join(''), 'base64').toString() : Buffer.from(b.join('\n\n').replace(/=\n/g, '').replace(/=([0-9A-F]{2})/g, (_, x) => String.fromCharCode(parseInt(x, 16))), 'latin1').toString();
  assert.match(enc.replace(/\r/g, ''), /^Hi Asha,\n\n\.See you at 7\. నమస్తే\n\nBhanu/);
});
await step('bad addresses are refused', async () => { for (const to of ['', 'asha', 'a@b', 'x@example.com\r\nRCPT TO:<y@example.com>']) await no('mailsend', { email: E, to, subject: 's', body: 'b' }); });
await step('delete an email', async () => { await ok('mailtrash', { email: E, folder: 'inbox', id: 103 }); assert.deepEqual((await ok('mail', { email: E })).j.items.map(i => i.id), [101, 102]); });
await step('disconnect email', async () => { await ok('maildel', { email: E }); assert.deepEqual((await ok('accounts')).j, []); await no('mail', { email: E }, /not connected/); });
await step('a wrong calendar address is refused', async () => { await no('caladd', { url: 'http://localhost:9994/secret/basic.ics' }, /not a calendar address/); await no('caladd', { url: 'https://localhost:9994/other' }, /could not be opened/); assert.equal((await ok('calhas')).j.ok, false); });
await step('connect and read a calendar', async () => { await ok('caladd', { url: 'webcal://localhost:9994/secret/basic.ics' }); assert.equal((await ok('calhas')).j.ok, true); assert.match((await ok('cal')).t, /SUMMARY:Call the dentist/); });
await step('the calendar address is not kept as plain text', async () => { const f = WIN ? path.join(process.env.LOCALAPPDATA, 'Sagi', 'calendar.json') : path.join(home, 'Library/Application Support/Sagi/calendar.on'); if (fs.existsSync(f)) assert.ok(!/secret|localhost|c2VjcmV0/.test(fs.readFileSync(f, 'utf8'))); });
await step('disconnect the calendar', async () => { await ok('caldel'); assert.equal((await ok('calhas')).j.ok, false); await no('cal', {}, /No calendar/); });
if (WIN) await step('a picture of the screen', async () => { const b = (await ok('screen')).b; assert.equal(b.subarray(1, 4).toString(), 'PNG'); assert.ok(b.readUInt32BE(16) >= 800, 'width ' + b.readUInt32BE(16)); });
await step('automatic backups are saved, listed and read back', async () => {
  const payload = JSON.stringify({ sagi: 1, chats: [] }), r = (await ok('backup', { data: payload })).j; assert.equal(r.ok, true); assert.match(r.name, /^Sagi backup \d{4}-\d{2}-\d{2}\.json$/);
  const l = (await ok('backuplist')).j; assert.ok(l.some(x => x.name === r.name && x.size === payload.length), JSON.stringify(l));
  assert.equal((await ok('backupread', { name: r.name })).t, payload);
  await no('backup', { data: 'not json' }, /not valid/); await no('backupread', { name: '../mail.json' }, /not a backup name/);
});
console.log(process.exitCode ? 'Some checks failed.' : `All ${n} file and email checks passed.`);
