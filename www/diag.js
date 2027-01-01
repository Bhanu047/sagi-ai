'use strict';
// Errors that the app saw, kept on this computer for bug reports. "Copy diagnostics" copies them.
// Nothing here is sent anywhere. It holds only short error messages and a time, never chat text or files.
const Diag = (() => {
  const KEY = 'sagi.diag', MAX = 40;
  function load() { try { const l = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(l) ? l : []; } catch { return []; } }
  function save(l) { try { localStorage.setItem(KEY, JSON.stringify(l.slice(-MAX))); } catch {} }
  function note(kind, msg) {
    const m = String(msg == null ? '' : msg && msg.message ? msg.message : msg).replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!m) return;
    const l = load(), last = l[l.length - 1];
    if (last && last.k === kind && last.m === m) return; // the same error again is not a new line
    l.push({ t: Date.now(), k: String(kind || 'app').slice(0, 20), m }); save(l);
  }
  function errors() { return load(); }
  function clear() { try { localStorage.removeItem(KEY); } catch {} }
  function text(info) {
    const a = load(), rows = a.map(e => new Date(e.t).toISOString() + ' [' + e.k + '] ' + e.m), i = info || {};
    return ['Sagi diagnostics'].concat(Object.keys(i).map(k => k + ': ' + i[k]), ['Errors (' + rows.length + '):' + (rows.length ? '\n' + rows.join('\n') : ' none')]).join('\n');
  }
  function install() {
    if (typeof addEventListener === 'function') {
      addEventListener('error', e => note('error', e && (e.message || (e.error && e.error.message)) || 'Unknown error'));
      addEventListener('unhandledrejection', e => note('promise', e && e.reason || 'Unknown promise error'));
    }
    if (typeof console !== 'undefined' && typeof console.error === 'function' && !console.error.diag) {
      const real = console.error.bind(console);
      console.error = (...x) => { note('console', x.map(v => v && v.message || v).join(' ')); real(...x); };
      console.error.diag = true;
    }
  }
  return { KEY, MAX, note, text, errors, clear, install };
})();
