/* Sagi Link SDK. Other apps use this to ask Sagi for help on the owner's computer.
   Load it with a script tag, or in Node: const SagiSDK = require('./sagi-sdk.js').
   All calls go to http://localhost:8765/link/v1 on this computer. Sagi Link must be on, and the owner must approve the app. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SagiSDK = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const VERSION = '1.0.0';
  const BASE = 'http://localhost:8765';
  const SCOPES = ['read', 'ask', 'remember', 'notify', 'automate'];
  const sleep = (ms, signal) => new Promise((res, rej) => {
    if (signal && signal.aborted) return rej(abortError());
    const t = setTimeout(() => { if (signal) signal.removeEventListener('abort', on); res(); }, ms);
    const on = () => { clearTimeout(t); rej(abortError()); };
    if (signal) signal.addEventListener('abort', on, { once: true });
  });
  const abortError = () => { const e = new Error('Stopped.'); e.name = 'AbortError'; return e; };
  function apiBase(base) {
    let b = String(base || BASE).trim().replace(/\/+$/, '');
    if (!b) b = BASE;
    if (!/^https?:\/\//i.test(b)) throw Error('Write the Sagi address with http://, like http://localhost:8765.');
    if (!/\/link\/v1$/i.test(b)) b += '/link/v1';
    return b;
  }
  function tokenError(code, msg) {
    if (code === 401) return Error('That link token is not valid. Pair this app again in Sagi.');
    if (code === 403 && /off/i.test(msg || '')) return Error('Sagi Link is off. Turn it on in Sagi under Ecosystem, then Link.');
    return Error(msg || ('Sagi Link answered with ' + code + '.'));
  }
  async function request(url, opts, signal) {
    const o = { method: opts.method || 'GET', headers: { ...(opts.headers || {}) }, signal };
    if (opts.body !== undefined) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(opts.body); }
    let r;
    try { r = await fetch(url, o); }
    catch (e) {
      if (e && e.name === 'AbortError') throw e;
      throw Error("Sagi is not answering on this computer. Open Sagi and try again.");
    }
    const text = await r.text();
    let data = null; try { data = text ? JSON.parse(text) : null; } catch { }
    if (!r.ok) throw tokenError(r.status, (data && data.error) || '');
    return data || {};
  }
  function auth(token) {
    if (!token) throw Error('This app needs a link token. Pair it with Sagi first.');
    return { Authorization: 'Bearer ' + token };
  }
  function safeScopes(scopes) {
    const list = Array.isArray(scopes) && scopes.length ? scopes : ['read'];
    const bad = list.filter(s => !SCOPES.includes(s));
    if (bad.length) throw Error('Unknown scope: ' + bad.join(', ') + '. Use read, ask, remember, notify or automate.');
    return list.slice();
  }

  // Pair this app. Sagi shows a code; the owner opens Ecosystem, then Link, and presses Approve.
  async function pair(name, opts) {
    opts = opts || {};
    const base = apiBase(opts.base), scopes = safeScopes(opts.scopes), who = String(name || '').trim();
    if (!who) throw Error('Write a name for this app first.');
    const ask = await request(base + '/pair', { method: 'POST', body: { name: who.slice(0, 60), scopes } }, opts.signal);
    if (!ask || !ask.id) throw Error('Sagi Link did not start pairing.');
    if (typeof opts.onCode === 'function') { try { opts.onCode(ask.code, ask); } catch { } }
    const every = Math.max(400, +opts.pollMs || 1500), timeout = Math.max(5000, +opts.timeoutMs || 300000), until = Date.now() + timeout;
    let last = '';
    while (Date.now() < until) {
      await sleep(every, opts.signal);
      const j = await request(base + '/pair?id=' + encodeURIComponent(ask.id), {}, opts.signal);
      last = j.status || '';
      if (last === 'approved' && j.token) return connect({ token: j.token, base, name: j.name || who, scopes: j.scopes || scopes });
      if (last === 'denied') throw Error('The owner did not approve this app.');
      if (last === 'unknown' || last === 'expired') throw Error('That pairing request expired. Start again in the app.');
    }
    throw Error('No answer from Sagi yet. Open Sagi, then Ecosystem, then Link, and approve the code ' + (ask.code || '') + '.');
  }

  // Use an existing token from Sagi Link.
  function connect(opts) {
    opts = opts || {};
    const base = apiBase(opts.base), token = String(opts.token || '').trim();
    if (!token) throw Error('A link token is needed. Pair this app with Sagi first.');
    const headers = auth(token);
    const result = async (id, o) => {
      o = o || {};
      const every = Math.max(300, +o.pollMs || 1200), timeout = Math.max(1000, +o.timeoutMs || 120000), until = Date.now() + timeout;
      for (;;) {
        const j = await request(base + '/result?id=' + encodeURIComponent(id), { headers }, o.signal);
        if (j.status === 'done') return j;
        if (j.status === 'error') throw Error(j.error || 'Sagi could not do that.');
        if (j.status === 'unknown' || j.status === 'expired') throw Error('That request is no longer waiting for Sagi.');
        if (Date.now() >= until) throw Error('Sagi did not answer in time. Try again.');
        await sleep(every, o.signal);
      }
    };
    const wait = async (id, o) => {
      const j = typeof id === 'string' ? await result(id, o) : id;
      return j && j.reply != null ? String(j.reply) : '';
    };
    const make = async (path, body, o) => {
      o = o || {};
      const j = await request(base + path, { method: 'POST', headers, body }, o.signal);
      if (!j || !j.id) throw Error('Sagi Link did not accept that request.');
      return wait(j.id, o);
    };
    return {
      base, name: opts.name || '', scopes: opts.scopes || [],
      async status(o) { return request(base + '/status', { headers }, (o || {}).signal); },
      async ask(text, o) {
        const t = String(text == null ? '' : text).trim();
        if (!t) throw Error('Write a question for Sagi first.');
        return make('/ask', { text: t.slice(0, 2000) }, o);
      },
      async remember(text, o) {
        const t = String(text == null ? '' : text).trim();
        if (!t) throw Error('Write something for Sagi to remember.');
        return make('/remember', { text: t.slice(0, 400) }, o);
      },
      async notify(text, o) {
        o = o || {};
        const t = String(text == null ? '' : text).trim();
        if (!t) throw Error('Write the notice first.');
        const body = { text: t.slice(0, 200) }; if (o.title) body.title = String(o.title).slice(0, 60);
        await request(base + '/notify', { method: 'POST', headers, body }, o.signal);
        return true;
      },
      async runAutomation(idOrName, o) {
        const t = String(idOrName == null ? '' : idOrName).replace(/\s+/g, ' ').trim();
        if (!t) throw Error('Choose an automation first.');
        return make('/automate', { id: t.slice(0, 80) }, o);
      },
      result
    };
  }
  return { version: VERSION, pair, connect, SCOPES: SCOPES.slice(), defaultBase: BASE };
});
