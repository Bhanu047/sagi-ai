'use strict';
// Sagi Core: the one brain of Sagi. Every part of Sagi asks Core which local model to use,
// how to call it, what Sagi remembers, and when the owner must say Yes first.
// Everything runs on this computer. Nothing in this file sends data to the internet.
const FAST = 'qwen3.5:4b', INDIAN = 'gemma4:e4b', KEEP = '6h';
const Core = (() => {
  const URL = 'http://127.0.0.1:11434', MAX_NOTES = 100;
  const INDIAN_LANGS = /^(?:te|hi|ta|kn|ml|bn|gu|pa|mr|or)$/;
  const MODELS = Object.freeze({ main: 'sagi', fast: FAST, indian: INDIAN });
  const state = { online: null, checked: 0, models: [], lastModel: '', lastMs: 0, lastError: '' };
  const infoCache = new Map();

  const isIndian = l => INDIAN_LANGS.test(l || '');
  const base = () => { try { return typeof API !== 'undefined' ? API : URL; } catch { return URL; } };
  const installed = () => {
    if (state.checked) return state.online === false ? [] : state.models;
    try { return Array.isArray(models) ? models : state.models; } catch { return state.models; }
  };
  const mainModel = () => { try { return set.model || MODELS.main; } catch { return MODELS.main; } };
  const settings = () => { try { return typeof set !== 'undefined' ? set : null; } catch { return null; } };

  // ---- one model for every task, on this computer
  async function refresh() {
    try {
      const r = await fetch(base() + '/api/tags');
      if (!r.ok) throw Error('The local AI engine answered with ' + r.status + '.');
      const d = await r.json();
      const list = (d.models || []).map(m => String(m.name || '').replace(/:latest$/, '')).filter(Boolean).sort();
      state.models = list; state.checked = Date.now(); state.online = true; state.lastError = '';
      return list;
    } catch (e) {
      state.checked = Date.now(); state.online = false; state.lastError = describe(e);
      throw e;
    }
  }
  // What a model can do, from the local AI engine. The answer is kept, so it is asked only once.
  async function info(model) {
    const m = model || mainModel();
    if (infoCache.has(m)) return infoCache.get(m);
    try {
      const r = await fetch(base() + '/api/show', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: m }) });
      if (!r.ok) return null;
      const j = await r.json();
      const v = {
        system: typeof j.system === 'string' ? j.system : '',
        vision: !Array.isArray(j.capabilities) || j.capabilities.includes('vision'),
        size: String(j.details?.parameter_size || '')
      };
      infoCache.set(m, v);
      return v;
    } catch { return null; }
  }
  async function vision(model) {
    const i = await info(model);
    return i ? i.vision : true;
  }
  const weak = chat => {
    const users = chat && Array.isArray(chat.m) ? chat.m.filter(m => m.r === 'user') : [];
    const t = users.at(-1)?.c || '';
    let ask = '';
    try { if (typeof asked === 'function') ask = asked(t); } catch { }
    return !ask && (t.match(/[\u0900-\u0D7F]+/g) || []).length < 3;
  };
  const lettersOf = t => { try { return typeof letters === 'function' ? letters(t || '') : ''; } catch { return ''; } };
  const askedLang = t => { try { return typeof asked === 'function' ? asked(t || '') : ''; } catch { return ''; } };
  // The model for one answer. Indian languages use Gemma when it is installed, because it sounds natural.
  // When the memory holds only one model, a chat in two languages stays with the one model that knows both.
  function pick(lang, opts = {}) {
    const main = opts.main || mainModel(), chat = opts.chat, list = installed(), s = settings();
    if (!list.includes(INDIAN)) return main;
    if (isIndian(lang) && !(s?.one && chat && chat.ai === main && weak(chat))) return INDIAN;
    const users = chat && Array.isArray(chat.m) ? chat.m.filter(m => m.r === 'user') : [];
    const stay = s?.one && chat?.ai === INDIAN && users.slice(-5, -1).some(m => isIndian(lettersOf(m.c))) && !users.slice(-6).some(m => askedLang(m.c) === 'en');
    return stay ? INDIAN : main;
  }
  // One place decides the model for every task: chat, translation, email, writing and structured answers.
  function modelFor(task, o = {}) {
    if (o.model) return o.model;
    const main = mainModel();
    if (task === 'chat') return pick(o.lang, { chat: o.chat, main });
    if (task === 'translate') return installed().includes(INDIAN) && (isIndian(o.from) || isIndian(o.to)) ? INDIAN : main;
    if (task === 'fast') return installed().includes(FAST) ? FAST : main;
    return main;
  }
  // Every request to the local AI engine goes through here, so settings and limits stay the same everywhere.
  function fetchChat(messages, opts = {}) {
    const model = opts.model || modelFor(opts.task || 'chat', opts);
    const options = { num_ctx: 16384, ...(opts.options || {}) };
    const body = { model, messages, stream: !!opts.stream, think: !!opts.think, keep_alive: opts.keep_alive || KEEP, options };
    if (opts.format !== undefined) body.format = opts.format;
    if (opts.tools !== undefined) body.tools = opts.tools;
    state.lastModel = model;
    return fetch(base() + '/api/chat', { method: 'POST', signal: opts.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  }
  // One answer, not streamed. Gives back the words of the model.
  async function chat(messages, opts = {}) {
    const t0 = Date.now();
    const r = await fetchChat(messages, { ...opts, stream: false, think: !!opts.think, options: { temperature: 0, ...(opts.options || {}) } });
    let j = null; try { j = await r.json(); } catch { }
    if (!r.ok) throw Error((j && j.error) || ('Error ' + r.status));
    state.lastMs = Date.now() - t0;
    return String(j?.message?.content || '');
  }
  // What went wrong, and what to do about it, in simple words.
  function describe(e) {
    const m = typeof e === 'string' ? e : String(e?.message || e || '');
    if ((typeof TypeError !== 'undefined' && e instanceof TypeError) || /failed to fetch|networkerror|load failed|fetch failed/i.test(m)) return 'Sagi lost its connection to Ollama. Open the Ollama app, then send your message again.';
    if (/not found/i.test(m) && /model/i.test(m)) return 'Sagi\'s AI is not on this computer. Run the Sagi setup again. It downloads only what is missing.';
    if (/memory|allocat|\boom\b/i.test(m)) return 'This computer does not have enough free memory right now. Close some big programs and send your message again.';
    if (/runner|unexpectedly|terminated|\bEOF\b|llama|load(?:ing)? model/i.test(m)) return 'The AI stopped in the middle. This happens when the memory is full. Close some big programs and send your message again.';
    return 'Something went wrong: ' + m;
  }
  // A small local check that the brain can think, without tools and without the internet.
  async function selfTest() {
    const t0 = Date.now(), model = mainModel();
    try {
      const text = await chat([
        { role: 'system', content: 'You are Sagi, a private AI assistant on this computer. Reply in one short sentence.' },
        { role: 'user', content: 'Say: Sagi Core is ready.' }
      ], { model, options: { temperature: 0, num_predict: 30 } });
      state.online = true; state.lastError = '';
      return { ok: true, model, ms: Date.now() - t0, text: text.trim() };
    } catch (e) {
      if (typeof TypeError !== 'undefined' && e instanceof TypeError) state.online = false;
      state.lastError = describe(e);
      return { ok: false, model, ms: Date.now() - t0, error: state.lastError };
    }
  }

  // ---- one memory: what the owner asked Sagi to remember, in every chat
  function saveMemory() {
    try { if (typeof saveSet === 'function') saveSet(); else if (typeof put === 'function') put('settings', set); } catch { }
  }
  function memoryProblem(text) {
    const t = String(text || '');
    if (/(?:password|passcode|\bpin\b|\bcvv\b)/i.test(t) && !/(?:password|passcode|\bpin\b)(?: is| are)? (?:in|on|under|inside|behind|at|written|kept|saved|stored|with)\b/i.test(t)) return 'Please do not save passwords or card numbers here. I did not save it.';
    if (/(?:\d[ -]?){12,}/.test(t)) return 'Please do not save passwords or card numbers here. I did not save it.';
    return '';
  }
  const memory = {
    all() {
      const s = settings();
      if (!s) return [];
      if (!Array.isArray(s.notes)) s.notes = [];
      return s.notes.filter(n => typeof n === 'string');
    },
    add(raw) {
      const s = settings();
      if (!s) return { ok: false, reason: 'Memory is not ready yet.' };
      const note = String(raw ?? '').replace(/\s+/g, ' ').trim();
      if (!note) return { ok: false, reason: 'Write something to remember.' };
      if (note.length > 400) return { ok: false, reason: 'Keep it under 400 letters so Sagi can remember it well.' };
      const bad = memoryProblem(note);
      if (bad) return { ok: false, secret: true, reason: bad };
      const list = memory.all();
      const same = list.find(x => x.toLowerCase() === note.toLowerCase());
      if (same) return { ok: true, note: same, same: true };
      if (list.length >= MAX_NOTES) return { ok: false, reason: 'Sagi remembers up to ' + MAX_NOTES + ' things. Forget one first.' };
      s.notes = [...list, note]; saveMemory();
      return { ok: true, note };
    },
    remove(text) {
      const s = settings(), list = memory.all(), i = list.findIndex(x => x.toLowerCase() === String(text || '').toLowerCase());
      if (!s || i < 0) return '';
      const gone = list[i];
      s.notes = list.filter((_, k) => k !== i); saveMemory();
      return gone;
    },
    removeAt(i) {
      const s = settings(), list = memory.all(), n = Number(i);
      if (!s || !Number.isInteger(n) || n < 0 || n >= list.length) return '';
      const gone = list[n];
      s.notes = list.filter((_, k) => k !== n); saveMemory();
      return gone;
    },
    clear() { const s = settings(); if (!s) return; s.notes = []; saveMemory(); },
    find(q) {
      const words = String(q || '').toLowerCase().match(/[\p{L}\p{M}\p{N}]{3,}/gu) || [];
      return memory.all().filter(n => words.length && words.some(w => n.toLowerCase().includes(w)));
    },
    prompt() {
      const l = memory.all();
      return l.length ? 'Notes your owner asked you to remember. You do remember these across chats. Use them when they are relevant:\n' + l.map(n => '- ' + n).join('\n') : '';
    }
  };

  // ---- one safety rule: what the owner must approve before a tool runs
  const safety = {
    memoryProblem,
    // quiet: run now. card: ask on screen. auto-ask: ask the owner through the phone. blocked: needs a Yes at the computer.
    toolMode(p, o = {}) {
      p = p || {};
      const choice = !!o.choice, named = !!o.named, auto = !!o.auto;
      if (p.quiet) return 'quiet';
      if (auto) {
        if (p.web) return 'quiet';
        if (p.safe && !choice) return 'quiet';
        if (named) return 'quiet';
        return o.remote ? 'auto-ask' : 'blocked';
      }
      if (p.web) return o.web ? 'quiet' : 'card';
      if (p.safe && o.askMode === 'change' && !choice) return 'quiet';
      return 'card';
    }
  };

  function status() {
    const list = installed();
    return { online: state.online, checked: state.checked, models: list.slice(), chat: mainModel(), fast: list.includes(FAST), indian: list.includes(INDIAN), memory: memory.all().length };
  }

  // ---- the Sagi Core screen
  const $id = id => document.getElementById(id);
  let clearArmed = 0, clearTimer = 0, visionNow = null;
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function say(t) { try { if (typeof toast === 'function') toast(t); } catch { } }
  function stateLine() {
    const dot = $id('coreDot'), t = $id('coreStateT'), sub = $id('coreStateS'); if (!dot) return;
    const menu = (() => { try { return typeof OS !== 'undefined' ? OS.menu : 'your apps'; } catch { return 'your apps'; } })();
    dot.className = 'dot' + (state.online === true ? ' on' : state.online === false ? ' off' : '');
    t.textContent = state.online === true ? 'Brain ready' : state.online === false ? 'Brain offline' : 'Checking...';
    sub.textContent = state.online === true ? 'Local AI engine (Ollama) is running on this computer' : state.online === false ? 'Open the Ollama app from ' + menu + ', then press Check again.' : 'Looking for the local AI engine...';
  }
  function memoryView() {
    const list = memory.all(), n = $id('coreMemN'), rows = $id('coreMem'), clear = $id('coreMemClear');
    if (n) n.textContent = list.length ? '· ' + list.length + (list.length === 1 ? ' note' : ' notes') : '· empty';
    if (rows) {
      rows.textContent = '';
      if (!list.length) rows.append(el('li', 'coreEmpty', 'Nothing saved yet. Say "Remember that ..." or add a note above.'));
      list.forEach((note, i) => {
        const li = el('li'), b = el('button', '', 'Remove'); b.type = 'button'; b.setAttribute('aria-label', 'Remove note: ' + note);
        b.onclick = () => { if (memory.removeAt(i)) { draw(); say('Note removed.'); } };
        li.append(el('span', '', note), b); rows.append(li);
      });
    }
    if (clear) { clear.hidden = !list.length; if (!list.length || Date.now() - clearArmed > 4000) { clearArmed = 0; clear.textContent = 'Forget all notes'; } }
  }
  function draw() {
    if (!$id('core')) return;
    stateLine();
    const rows = $id('coreModels'), list = installed(), main = mainModel();
    if (rows) {
      rows.textContent = '';
      const row = (name, detail, ok) => {
        const li = el('li'), left = el('b', '', name); left.append(el('small', '', detail));
        const right = el('span', '', ok === true ? 'Ready' : ok === false ? 'Missing' : 'Optional');
        if (ok === false) right.style.color = 'var(--ask)';
        li.append(left, right); rows.append(li);
      };
      row('Chat · ' + main, main === MODELS.main ? 'Sagi by Bhanu Vejendla, built on the open Qwen model' : list.includes(main) ? 'Chosen in Settings' : 'Run the Sagi setup again to download it', list.includes(main));
      row('Faster answers · ' + FAST, list.includes(FAST) ? (main === FAST ? 'In use now' : 'Ready to use in Settings') : 'Not downloaded. Sagi works without it.', list.includes(FAST) ? true : null);
      row('Indian languages · ' + INDIAN, list.includes(INDIAN) ? 'Speaks Telugu, Hindi and more like a friend' : 'Not downloaded. Sagi uses the chat model instead.', list.includes(INDIAN) ? true : null);
      row('Pictures', visionNow === null ? 'Checked when the brain is ready' : visionNow ? 'Can read pictures with the chat model' : 'The chat model cannot read pictures', visionNow);
    }
    memoryView();
  }
  async function open() {
    const d = $id('core'); if (!d) return;
    document.body.classList.remove('nav');
    if (!d.open) d.showModal();
    draw();
    try { await refresh(); } catch { }
    const inf = state.online === true ? await info() : null;
    visionNow = inf ? inf.vision : null;
    const out = $id('coreOut');
    if (out) out.textContent = state.online === false ? 'Ollama is not running. Open the Ollama app, then press Check again.' : '';
    draw();
  }
  function begin() {
    if (!$id('core')) return;
    const on = $id('openCore'); if (on) on.onclick = () => open();
    const link = $id('aiCore'); if (link) link.onclick = () => { const p = $id('aiPop'); if (p) p.hidden = true; open(); };
    const close = $id('closeCore'); if (close) close.onclick = () => { const d = $id('core'); if (d && d.open) d.close(); };
    const again = $id('coreAgain'); if (again) again.onclick = async () => {
      again.disabled = true; const out = $id('coreOut'); if (out) out.textContent = 'Checking the local AI...';
      try { await refresh(); } catch { }
      const inf = state.online === true ? await info() : null; visionNow = inf ? inf.vision : null;
      if (out) out.textContent = state.online === true ? (installed().length ? installed().length + (installed().length === 1 ? ' model is' : ' models are') + ' ready on this computer.' : 'No model is downloaded yet. Run the Sagi setup again.') : 'Ollama is not running. Open the Ollama app, then press Check again.';
      again.disabled = false; draw();
    };
    const testBtn = $id('coreTest'); if (testBtn) testBtn.onclick = async () => {
      testBtn.disabled = true; const out = $id('coreOut'); if (out) out.textContent = 'Asking the brain...';
      const r = await selfTest();
      if (out) out.textContent = r.ok ? 'The brain answered in ' + (r.ms < 1000 ? r.ms + ' ms' : (r.ms / 1000).toFixed(1) + ' s') + ' with ' + r.model + ': "' + (r.text || 'ready').slice(0, 180) + '"' : r.error;
      testBtn.disabled = false; draw();
    };
    const setBtn = $id('coreSet'); if (setBtn) setBtn.onclick = () => { const d = $id('core'); if (d && d.open) d.close(); const b = $id('openMem'); if (b) b.click(); };
    const form = $id('coreMemForm'); if (form) form.onsubmit = e => {
      e.preventDefault(); const input = $id('coreMemIn'); if (!input) return;
      const r = memory.add(input.value);
      if (!r.ok) { say(r.reason || 'That note was not saved.'); return; }
      input.value = ''; draw(); say(r.same ? 'Sagi already remembers that.' : 'Sagi will remember that.');
    };
    const clear = $id('coreMemClear'); if (clear) clear.onclick = () => {
      if (Date.now() - clearArmed > 4000) {
        clearArmed = Date.now(); clear.textContent = 'Press again to forget all';
        clearTimeout(clearTimer); clearTimer = setTimeout(() => { if (Date.now() - clearArmed >= 4000) { clearArmed = 0; memoryView(); } }, 4100);
        return;
      }
      clearArmed = 0; memory.clear(); draw(); say('All notes removed.');
    };
  }

  return { MODELS, FAST, INDIAN, KEEP, state, isIndian, refresh, info, vision, pick, modelFor, fetchChat, chat, describe, test: selfTest, memory, safety, status, begin, open, draw };
})();
