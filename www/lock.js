'use strict';
// The app lock. With a PIN, Sagi opens locked, and locks herself again when nobody used her for some minutes.
// While she is locked, nothing of the owner can be seen or heard: no chats, no answers, no voice. Reminders still ring.
// It hides Sagi from other people at this computer. It does not encrypt the files on the disk: BitLocker or FileVault do that.
// Forgot the PIN? The recovery code, shown once when the PIN is made, opens her too.
const Lock = (() => {
  const ROUNDS = 210000, enc = new TextEncoder();
  const b64 = a => btoa(String.fromCharCode(...new Uint8Array(a))), unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function hash(secret, salt) {
    const k = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits']);
    return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, k, 256));
  }
  const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return !d; };
  // A code that is easy to write down: no 0 and O, no 1, I and L.
  const ABC = '23456789ABCDEFGHJKMNPQRSTUVWXYZ', code = () => { const r = crypto.getRandomValues(new Uint8Array(12)); return [0, 4, 8].map(i => Array.from(r.slice(i, i + 4), x => ABC[x % ABC.length]).join('')).join('-'); };
  const tidyCode = s => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0');
  const PIN = /^\d{4,8}$/;
  const has = () => !!(set.lock && set.lock.hash);
  let locked = false, last = Date.now();
  // Wrong tries: after 5, a wait that doubles each time, up to 15 minutes. It stays after a restart.
  const fails = () => { try { return JSON.parse(localStorage.getItem('sagi.lockfail')) || { n: 0, until: 0 }; } catch { return { n: 0, until: 0 }; } };
  const keepFails = f => { try { localStorage.setItem('sagi.lockfail', JSON.stringify(f)); } catch { } };

  async function check(text) {
    const l = set.lock, f = fails(); if (!l) return true;
    if (Date.now() < f.until) throw Error('Too many wrong tries. Wait ' + Math.ceil((f.until - Date.now()) / 1000) + ' seconds.');
    const t = String(text || '').trim(); let ok = false;
    if (PIN.test(t)) ok = same(await hash(t, unb64(l.salt)), l.hash);
    else if (tidyCode(t).length === 12 && l.rhash) ok = same(await hash(tidyCode(t), unb64(l.rsalt)), l.rhash);
    if (ok) { keepFails({ n: 0, until: 0 }); return true; }
    f.n++; if (f.n >= 5) f.until = Date.now() + Math.min(9e5, 3e4 * 2 ** (f.n - 5)); keepFails(f); return false;
  }
  // A new PIN. The answer is the recovery code, to show once.
  async function make(pin) {
    if (!PIN.test(pin)) throw Error('The PIN must be 4 to 8 numbers.');
    const salt = crypto.getRandomValues(new Uint8Array(16)), rsalt = crypto.getRandomValues(new Uint8Array(16)), r = code();
    set.lock = { salt: b64(salt), hash: await hash(pin, salt), rsalt: b64(rsalt), rhash: await hash(tidyCode(r), rsalt), mins: set.lock?.mins ?? 5 };
    saveSet(); keepFails({ n: 0, until: 0 }); return r;
  }
  function lock() {
    if (!has()) return; if (locked) return show(); locked = true;
    // Everything that shows or says something of the owner stops.
    try { hush(); } catch { } try { if (typeof conv !== 'undefined' && conv) cvEnd(); } catch { }
    document.querySelectorAll('dialog[open]').forEach(d => { if (d.id !== 'lockD' && d.id !== 'ring') d.close(); });
    document.body.classList.add('locked'); show();
  }
  function show() {
    const d = $('lockD'); if (!d) return; if (!d.open) d.showModal(); $('lockErr').textContent = ''; const i = $('lockIn'); i.value = ''; setTimeout(() => i.focus(), 50);
  }
  async function tryOpen(e) {
    e?.preventDefault(); const i = $('lockIn'), b = $('lockGo'), err = $('lockErr'); if (b.disabled) return; b.disabled = true;
    try { if (await check(i.value)) { locked = false; last = Date.now(); document.body.classList.remove('locked'); $('lockD').close(); toast('Welcome back'); } else { err.textContent = fails().until > Date.now() ? 'Too many wrong tries. Wait a little, then try again.' : 'That is not right. Try again.'; i.value = ''; i.focus(); } }
    catch (x) { err.textContent = x.message; } b.disabled = false;
  }
  // Settings: make, change or remove the PIN, and the minutes.
  function panel() {
    const on = has(); $('lockSet').textContent = on ? 'Change the PIN' : 'Set a PIN'; $('lockNow').hidden = $('lockOff').hidden = $('lockMinRow').hidden = !on;
    if (on) $('lockMin').value = String(set.lock.mins ?? 5);
  }
  function ask(what) {
    const d = $('lockSetD'), f = $('lockForm'), old = $('lockOld'), a = $('lockA'), b = $('lockB'), note = $('lockNote'), done = $('lockDone');
    f.hidden = false; done.hidden = true; note.textContent = ''; [old, a, b].forEach(x => x.value = '');
    $('lockOldRow').hidden = !has(); $('lockNewRows').hidden = what === 'off'; $('lockSetT').textContent = what === 'off' ? 'Remove the PIN' : has() ? 'Change the PIN' : 'Set a PIN';
    $('lockSave').textContent = what === 'off' ? 'Remove it' : 'Save the PIN';
    f.onsubmit = async e => {
      e.preventDefault(); note.className = 'err'; note.textContent = '';
      try {
        if (has() && !await check(old.value)) return note.textContent = fails().until > Date.now() ? 'Too many wrong tries. Wait a little.' : 'The PIN or code now is not right.';
        if (what === 'off') { delete set.lock; saveSet(); d.close(); panel(); return toast('The PIN is removed. Sagi opens without it.'); }
        if (!PIN.test(a.value)) return note.textContent = 'The PIN must be 4 to 8 numbers.';
        if (a.value !== b.value) return note.textContent = 'The two PINs are not the same.';
        if (/^(\d)\1+$|^(?:0123|1234|2345|3456|4567|5678|6789|9876|8765|7654|6543|5432|4321|3210)/.test(a.value)) return note.textContent = 'This PIN is too easy to guess. Choose another one.';
        const r = await make(a.value); f.hidden = true; done.hidden = false; $('lockCode').textContent = r; panel();
      } catch (x) { note.textContent = x.message; }
    };
    d.showModal(); setTimeout(() => (has() ? old : a).focus(), 50);
  }
  // Idle: no click or key in Sagi for the chosen minutes, also while her window is hidden or in the tray.
  const act = () => { if (!locked) last = Date.now(); };
  function tick() { const m = +(set.lock?.mins || 0); if (has() && !locked && m > 0 && Date.now() - last > m * 6e4) lock(); }
  function start() {
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(k => addEventListener(k, act, { passive: true, capture: true }));
    let moved = 0; addEventListener('pointermove', () => { const n = Date.now(); if (n - moved > 5000) { moved = n; act(); } }, { passive: true });
    setInterval(tick, 15000);
    // A window that opens later (what is new, a welcome) must not cover the lock.
    setInterval(() => { if (!locked) return; let other = false; document.querySelectorAll('dialog[open]').forEach(d => { if (d.id !== 'lockD' && d.id !== 'ring') { d.close(); other = true; } }); if (other || !$('lockD').open) { $('lockD').close(); show(); } }, 700); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tick(); });
    $('lockForm2').onsubmit = tryOpen; $('lockD').addEventListener('cancel', e => e.preventDefault());
    $('lockSet').onclick = () => ask(has() ? 'change' : 'new'); $('lockOff').onclick = () => ask('off'); $('lockNow').onclick = () => { $('mem')?.close?.(); lock(); };
    $('lockMin').onchange = e => { if (!set.lock) return; set.lock.mins = +e.target.value; saveSet(); toast(+e.target.value ? 'Sagi locks after ' + e.target.value + (e.target.value === '1' ? ' minute' : ' minutes') + ' without use.' : 'Sagi locks only when she opens.'); };
    $('lockWrote').onclick = $('lockX').onclick = () => $('lockSetD').close();
    $('lockCopy').onclick = async () => { try { await navigator.clipboard.writeText($('lockCode').textContent); toast('Copied. Keep it somewhere safe, not on this computer.'); } catch { } };
    panel(); if (has()) lock();
  }
  return { on: () => locked, has, lock, start, check, make, panel };
})();
Lock.start();
