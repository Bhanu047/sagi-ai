'use strict';
// Sagi Core: the one brain of Sagi. Every part of Sagi asks Core which local model to use,
// how to call it, what Sagi remembers, and when the owner must say Yes first.
// Everything runs on this computer. Nothing in this file sends data to the internet.
const FAST = 'qwen3.5:4b', INDIAN = 'gemma4:e4b', KEEP = '6h';
const Core = (() => {
  const URL = 'http://127.0.0.1:11434', MAX_NOTES = 100;
  const INDIAN_LANGS = /^(?:te|hi|ta|kn|ml|bn|gu|pa|mr|or)$/;
  const MODELS = Object.freeze({ main: 'sagi', fast: FAST, indian: INDIAN });
  const state = { online: null, checked: 0, models: [], lastModel: '', lastMs: 0, lastError: '', engineIndex: 0 };
  const infoCache = new Map();

  const isIndian = l => INDIAN_LANGS.test(l || '');
  const base = () => { try { return typeof API !== 'undefined' ? API : URL; } catch { return URL; } };
  const installed = () => {
    if (state.checked) return state.online === false ? [] : state.models;
    try { return Array.isArray(models) ? models : state.models; } catch { return state.models; }
  };
  const mainModel = () => {
    try {
      const mode = engineList();
      if (mode && mode.list && mode.list.length) {
        const i = Math.min(Math.max(state.engineIndex || 0, 0), mode.list.length - 1);
        return mode.list[i].model;
      }
      if (set.engine && set.engine.kind === 'openai' && String(set.engine.model || '').trim()) return String(set.engine.model).trim().slice(0, 120);
      return set.model || MODELS.main;
    } catch { return MODELS.main; }
  };
  const settings = () => { try { return typeof set !== 'undefined' ? set : null; } catch { return null; } };

  // ---- optional OpenAI-compatible engines, in order. Local Ollama stays the default.
  function parseEngine(e, i) {
    const raw = String(e.url || '').trim().replace(/\/+$/, '');
    const model = String(e.model || '').trim().slice(0, 120);
    const name = String(e.name || '').trim().slice(0, 60) || ('Engine ' + (i + 1));
    if (!raw || !model) return { error: i === 0 ? 'Add the AI engine address and model name in Settings.' : name + ' needs an address and model name.' };
    let u; try { u = new globalThis.URL(raw); } catch { return { error: 'Write the AI engine address with http:// or https://.' }; }
    const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    const local = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.local');
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) return { error: 'Use an https address for a remote AI engine, or http only for this computer.' };
    return { name, rawIndex: i, base: raw, model, key: String(e.key || '').trim().slice(0, 400), local, vision: e.vision !== false };
  }
  function engineList() {
    const s = settings(), e = s && s.engine;
    if (!e || e.kind !== 'openai') return null;
    const chain = (Array.isArray(e.chain) ? e.chain : []).filter(x => x && typeof x === 'object' && (String(x.url || '').trim() || String(x.model || '').trim()));
    const raws = [e, ...chain], list = [], errors = [];
    raws.forEach((r, i) => { const c = parseEngine(r, i); if (c.error) errors.push(c); else list.push(c); });
    if (!list.length) return { error: errors[0] ? errors[0].error : 'Add the AI engine address and model name in Settings.', errors };
    return { list, errors };
  }
  function engineInfo() {
    const mode = engineList();
    if (!mode) return { active: false, kind: 'ollama' };
    if (mode.error) return { active: true, kind: 'openai', error: mode.error, warnings: [] };
    const n = mode.list.length, i = Math.min(Math.max(state.engineIndex || 0, 0), n - 1), a = mode.list[i];
    return {
      active: true, kind: 'openai', base: a.base, model: a.model, local: a.local, vision: mode.list.every(x => x.vision),
      name: a.name, index: i + 1, count: n, warnings: (mode.errors || []).map(x => x.error)
    };
  }
  function apiError(j) {
    if (!j) return '';
    if (typeof j.error === 'string') return j.error;
    if (j.error && typeof j.error.message === 'string') return j.error.message;
    if (typeof j.message === 'string') return j.message;
    return '';
  }

  // ---- one model for every task, on this computer
  async function refresh() {
    const mode = engineList();
    if (mode && mode.error) {
      state.checked = Date.now(); state.online = false; state.models = []; state.lastError = mode.error;
      throw Error(mode.error);
    }
    if (mode && mode.list) {
      let lastErr = null;
      for (let i = 0; i < mode.list.length; i++) {
        const cfg = mode.list[i];
        try {
          const r = await fetch(cfg.base + '/models', { headers: cfg.key ? { Authorization: 'Bearer ' + cfg.key } : {} });
          if (!r.ok) {
            let msg = ''; try { const j = await r.json(); msg = apiError(j); } catch { }
            const err = Error('The AI engine answered with ' + r.status + (msg ? ': ' + msg : '') + '.');
            err.status = r.status; lastErr = err; continue;
          }
          const d = await r.json();
          const list = (Array.isArray(d && d.data) ? d.data : []).map(m => String(m && (m.id || m.name) || '').trim()).filter(Boolean);
          state.models = [...new Set([cfg.model, ...list])].sort();
          state.checked = Date.now(); state.online = true; state.lastError = ''; state.engineIndex = i;
          return state.models;
        } catch (e) {
          if (e && e.name === 'AbortError') throw e;
          const emsg = e && e.message || '';
          const net = (typeof TypeError !== 'undefined' && e instanceof TypeError) || /failed to fetch|networkerror|load failed|fetch failed/i.test(emsg);
          lastErr = net
            ? Error('Sagi lost its connection to the AI engine at ' + cfg.base + '. Check that it is running, then send your message again.')
            : e;
        }
      }
      state.checked = Date.now(); state.online = false; state.engineIndex = 0;
      const err = lastErr || Error('The AI engine did not answer.');
      state.lastError = describe(err);
      throw err;
    }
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
    const mode = engineList();
    const raw = settings() && settings().engine;
    if (mode && mode.list) {
      const v = { system: '', vision: mode.list.every(x => x.vision), size: '' };
      return v;
    }
    if (raw && raw.kind === 'openai') {
      return { system: '', vision: raw.vision !== false, size: '' };
    }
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
    const mode = engineList(); if (mode && mode.list && mode.list.length) return main;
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
    const mode = engineList(); if (mode && mode.list && mode.list.length) return main;
    if (task === 'chat') return pick(o.lang, { chat: o.chat, main });
    if (task === 'translate') return installed().includes(INDIAN) && (isIndian(o.from) || isIndian(o.to)) ? INDIAN : main;
    if (task === 'fast') return installed().includes(FAST) ? FAST : main;
    return main;
  }
  // Every request to the local AI engine goes through here, so settings and limits stay the same everywhere.
  function fetchChat(messages, opts = {}) {
    const model = opts.model || modelFor(opts.task || 'chat', opts);
    const mode = engineList();
    if (mode && mode.error) return Promise.reject(Error(mode.error));
    if (mode && mode.list) return openaiFetchChat(mode, messages, opts);
    const options = { num_ctx: 16384, ...(opts.options || {}) };
    const body = { model, messages, stream: !!opts.stream, think: !!opts.think, keep_alive: opts.keep_alive || KEEP, options };
    if (opts.format !== undefined) body.format = opts.format;
    if (opts.tools !== undefined) body.tools = opts.tools;
    state.lastModel = model;
    return fetch(base() + '/api/chat', { method: 'POST', signal: opts.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  }
  // ---- OpenAI-compatible engine adapter. It keeps Sagi's streaming shape and tool loop.
  function openaiContent(msg) {
    if (!Array.isArray(msg.images) || !msg.images.length) return String(msg.content ?? '');
    const parts = [];
    if (msg.content) parts.push({ type: 'text', text: String(msg.content) });
    for (const pic of msg.images) {
      let url = String(pic || '');
      if (!url) continue;
      if (!/^data:/i.test(url) && !/^https?:/i.test(url)) url = 'data:image/jpeg;base64,' + url;
      parts.push({ type: 'image_url', image_url: { url } });
    }
    return parts;
  }
  function openaiMessages(messages, format) {
    const out = [];
    let pending = [], addedSchema = false;
    for (const m of messages) {
      if (!m) continue;
      if (m.role === 'assistant') {
        const o = { role: 'assistant', content: m.content != null ? String(m.content) : '' };
        if (Array.isArray(m.tool_calls) && m.tool_calls.length) {
          pending = [];
          o.tool_calls = m.tool_calls.map((c, j) => {
            const fn = c && c.function ? c.function : {}, id = 'call_' + out.length + '_' + j;
            pending.push({ id, name: fn.name || '' });
            let args = fn.arguments;
            if (typeof args !== 'string') args = JSON.stringify(args ?? {});
            return { id, type: 'function', function: { name: fn.name || '', arguments: args } };
          });
          if (!o.content) o.content = null;
        }
        out.push(o);
      } else if (m.role === 'tool') {
        let i = pending.findIndex(x => x.name === m.tool_name);
        if (i < 0) i = 0;
        const t = pending.splice(i, 1)[0];
        out.push({ role: 'tool', tool_call_id: t ? t.id : 'call_' + out.length, content: String(m.content ?? '') });
      } else if (m.role === 'system' || m.role === 'user') {
        out.push({ role: m.role, content: openaiContent(m) });
      }
    }
    if (format && typeof format === 'object' && !addedSchema) {
      const note = 'Return only valid JSON that follows this schema:\n' + JSON.stringify(format);
      const sys = out.find(x => x.role === 'system' && typeof x.content === 'string');
      if (sys) sys.content += '\n\n' + note;
      else out.unshift({ role: 'system', content: note });
    }
    return out;
  }
  function sseStream(upstream) {
    const reader = upstream.body.getReader(), dec = new TextDecoder(), enc = new TextEncoder();
    let buf = '', queue = [], finished = false, pending = null, toolCalls = [], tcIndex = new Map(), failed = false;
    const push = o => queue.push(enc.encode(JSON.stringify(o) + '\n'));
    const handle = j => {
      if (!j) return;
      if (j.error) { failed = true; push({ error: apiError(j) || 'The AI engine reported an error.' }); return; }
      const ch = (j.choices || [])[0] || {}, d = ch.delta || ch.message || {};
      if (typeof d.content === 'string' && d.content) push({ message: { content: d.content } });
      const think = d.reasoning_content || d.reasoning;
      if (typeof think === 'string' && think) push({ message: { thinking: think } });
      if (Array.isArray(d.tool_calls)) {
        for (const tc of d.tool_calls) {
          const idx = tc.index ?? 0;
          if (!tcIndex.has(idx)) { tcIndex.set(idx, { function: { name: '', arguments: '' } }); toolCalls.push(tcIndex.get(idx)); }
          const cur = tcIndex.get(idx);
          if (tc.function && tc.function.name) cur.function.name += tc.function.name;
          if (tc.function && tc.function.arguments) cur.function.arguments += tc.function.arguments;
        }
      }
    };
    const line = raw => {
      const s = raw.replace(/\r$/, '').trim();
      if (!s.startsWith('data:')) return;
      const data = s.slice(5).trim();
      if (!data || data === '[DONE]') return;
      let j; try { j = JSON.parse(data); } catch { return; }
      handle(j);
    };
    const finish = () => {
      if (failed) { finished = true; return; }
      if (toolCalls.length) {
        const calls = toolCalls.map(c => {
          let args = {}; try { args = JSON.parse(c.function.arguments || '{}'); } catch { args = {}; }
          return { function: { name: c.function.name, arguments: args } };
        });
        push({ message: { tool_calls: calls } });
      }
      push({ done: true });
      finished = true;
    };
    async function fill() {
      if (finished || queue.length) return;
      if (pending) { await pending; return; }
      pending = (async () => {
        try {
          for (;;) {
            if (queue.length || finished) return;
            const { done, value } = await reader.read();
            if (value) buf += dec.decode(value, { stream: !done });
            let i;
            while ((i = buf.indexOf('\n')) >= 0) { const raw = buf.slice(0, i); buf = buf.slice(i + 1); line(raw); }
            if (done) {
              if (buf.trim()) line(buf);
              finish();
              return;
            }
          }
        } catch (e) {
          finished = true;
          if (e && e.name === 'AbortError') throw e;
          push({ error: 'Sagi lost its connection to the AI engine while reading the answer.' });
        }
      })();
      try { await pending; } finally { pending = null; }
    }
    return {
      ok: true, status: upstream.status, json: async () => ({}),
      body: { getReader() { return {
        async read() {
          await fill();
          if (queue.length) return { done: false, value: queue.shift() };
          return { done: true, value: undefined };
        },
        async cancel() { try { await reader.cancel(); } catch { } finished = true; queue = []; }
      }; } }
    };
  }
  async function openaiFetchChat(mode, messages, opts) {
    const list = mode.list;
    let lastErr = null;
    for (let i = 0; i < list.length; i++) {
      const cfg = list[i];
      const body = { model: cfg.model, messages: openaiMessages(messages, opts.format), stream: !!opts.stream };
      const o = opts.options || {};
      if (o.temperature != null) body.temperature = o.temperature;
      if (o.num_predict != null) body.max_tokens = o.num_predict;
      if (Array.isArray(opts.tools) && opts.tools.length) body.tools = opts.tools;
      if (opts.format && typeof opts.format === 'object') body.response_format = { type: 'json_object' };
      else if (opts.format === 'json') body.response_format = { type: 'json_object' };
      state.lastModel = body.model;
      let r;
      try {
        r = await fetch(cfg.base + '/chat/completions', {
          method: 'POST', signal: opts.signal,
          headers: { 'Content-Type': 'application/json', ...(cfg.key ? { Authorization: 'Bearer ' + cfg.key } : {}) },
          body: JSON.stringify(body)
        });
      } catch (e) {
        if (e && e.name === 'AbortError') throw e;
        lastErr = Error('Sagi lost its connection to the AI engine at ' + cfg.base + '. Check that it is running, then send your message again.');
        continue;
      }
      if (r.ok) {
        state.engineIndex = i;
        return opts.stream ? sseStream(r) : r;
      }
      let msg = ''; try { const j = await r.json(); msg = apiError(j); } catch { }
      const err = Error('The AI engine answered with ' + r.status + (msg ? ': ' + msg : '') + '.');
      err.status = r.status;
      const retry = r.status === 401 || r.status === 402 || r.status === 403 || r.status === 404 || r.status === 408 || r.status === 425 || r.status === 429 || r.status >= 500;
      if (retry && i < list.length - 1) { lastErr = err; continue; }
      state.engineIndex = 0;
      throw err;
    }
    state.engineIndex = 0;
    throw lastErr || Error('The AI engine did not answer.');
  }
  // One answer, not streamed. Gives back the words of the model.
  async function chat(messages, opts = {}) {
    const t0 = Date.now();
    const mode = engineList();
    if (mode && mode.error) throw Error(mode.error);
    const r = await fetchChat(messages, { ...opts, stream: false, think: !!opts.think, options: { temperature: 0, ...(opts.options || {}) } });
    let j = null; try { j = await r.json(); } catch { }
    if (!r.ok) throw Error(apiError(j) || ('Error ' + r.status));
    state.lastMs = Date.now() - t0;
    if (mode && mode.list) {
      let text = String(j?.choices?.[0]?.message?.content || '');
      const m = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
      if (m && opts.format) text = m[1].trim();
      return text;
    }
    return String(j?.message?.content || '');
  }
  // What went wrong, and what to do about it, in simple words.
  function describe(e) {
    const m = typeof e === 'string' ? e : String(e?.message || e || '');
    if ((typeof TypeError !== 'undefined' && e instanceof TypeError) || /failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
      const mode = engineList();
      if (mode && mode.error) return mode.error;
      if (mode && mode.list) return 'Sagi lost its connection to the AI engine at ' + engineInfo().base + '. Check that it is running, then send your message again.';
      return 'Sagi lost its connection to Ollama. Open the Ollama app, then send your message again.';
    }
    if (/^Sagi lost its connection to (?:the AI engine|Ollama)/.test(m)) return m;
    if (/^The AI engine answered with (?:401|403)\b/.test(m)) return 'The AI engine did not accept the key. Check the key in Settings.';
    if (/^The AI engine answered with (?:402|429)\b/.test(m)) return 'The AI engine is busy or out of tokens. Check its quota or key, or add another engine in Settings.';
    if (/^The AI engine answered with 404\b/.test(m)) return 'The AI engine could not find that address or model. Check the address and model name in Settings.';
    if (/^The AI engine answered with 5\d\d\b/.test(m)) return 'The AI engine had a server error. Send your message again, or add another engine in Settings.';
    if (/^The AI engine answered with /.test(m)) return 'The AI engine answered with an error. Check the address, model name and key in Settings.';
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
  // What a tool can do to the owner's data. The dangerous kinds always need the owner at the computer when nobody is there.
  const DANGER = new Set(['send', 'delete', 'write', 'input']);
  function riskOf(name, p) {
    if (p && typeof p.risk === 'string' && p.risk) return p.risk;
    const n = String(name || '').toLowerCase();
    if (/^(?:send|reply|forward|post|share|call|message)(?:_|$)/.test(n)) return 'send';
    if (/^(?:delete|trash|remove|uninstall|close)(?:_|$)/.test(n)) return 'delete';
    if (/^(?:move|rename|write|create|make|save|edit|update|copy|download|install|upload|lock|unlock)(?:_|$)/.test(n)) return 'write';
    if (/^(?:type|press|key|click|mouse|drag|scroll|control|pilot|hotkey|input)(?:_|$)/.test(n)) return 'input';
    if (/^(?:read|list|find|get|my|search|look|open|show|check)(?:_|$)/.test(n)) return 'read';
    // Connector tools are called mcp_<server>_<tool>. The dangerous word can be in the middle, so check every word.
    const w = n.split(/[^a-z0-9]+/).filter(Boolean);
    const any = re => w.some(x => re.test(x));
    if (any(/^(?:send|reply|forward|post|share|call|message|email|mail|publish|submit|comment|notify|tweet|invite)/)) return 'send';
    if (any(/^(?:delete|trash|remove|drop|destroy|erase|uninstall|clear)/)) return 'delete';
    if (any(/^(?:move|rename|write|create|make|save|edit|update|copy|download|install|upload|lock|unlock|append|replace|patch|put)/)) return 'write';
    if (any(/^(?:type|press|key|click|mouse|drag|scroll|control|pilot|hotkey|input|run|exec|shell|command|terminal)/)) return 'input';
    if (/^mcp_/.test(n)) return w.some(x => /^(?:read|list|find|get|search|look|open|show|check|fetch|query|view)/.test(x)) ? 'read' : 'other';
    return 'other';
  }
  const safety = {
    memoryProblem,
    riskOf,
    // quiet: run now. card: ask on screen. auto-ask: ask the owner through the phone. here: show the card on the computer.
    // blocked: needs a Yes at the computer, and nobody is there to give it.
    toolMode(p, o = {}) {
      p = p || {};
      const choice = !!o.choice, named = !!o.named, auto = !!o.auto;
      const risk = typeof o.risk === 'string' && o.risk ? o.risk : riskOf(o.name || p.name, p);
      if (p.quiet) return 'quiet';
      if (auto) {
        if (p.web) return 'quiet';
        if (p.safe && !choice) return 'quiet';
        if (named) return 'quiet';
        // Sending, deleting, moving, writing and typing are never approved on the phone alone.
        if (DANGER.has(risk)) return o.remote ? 'here' : 'blocked';
        return o.remote ? 'auto-ask' : 'blocked';
      }
      if (p.web) return o.web ? 'quiet' : 'card';
      if (p.safe && o.askMode === 'change' && !choice) return 'quiet';
      return 'card';
    }
  };

  function status() {
    const list = installed();
    return { online: state.online, checked: state.checked, models: list.slice(), chat: mainModel(), fast: list.includes(FAST), indian: list.includes(INDIAN), memory: memory.all().length, engine: engineInfo() };
  }

  // ---- the Sagi Core screen
  const $id = id => document.getElementById(id);
  let clearArmed = 0, clearTimer = 0, visionNow = null;
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function say(t) { try { if (typeof toast === 'function') toast(t); } catch { } }
  function stateLine() {
    const dot = $id('coreDot'), t = $id('coreStateT'), sub = $id('coreStateS'); if (!dot) return;
    const menu = (() => { try { return typeof OS !== 'undefined' ? OS.menu : 'your apps'; } catch { return 'your apps'; } })();
    const eng = engineInfo();
    dot.className = 'dot' + (state.online === true ? ' on' : state.online === false ? ' off' : '');
    if (eng.active) {
      if (eng.error) { t.textContent = 'Brain not ready'; sub.textContent = eng.error; return; }
      t.textContent = state.online === true ? 'Brain ready' : state.online === false ? 'Brain offline' : 'Checking...';
      sub.textContent = state.online === true ? 'Using ' + eng.model + (eng.local ? ' on this computer' : ' at ' + eng.base) : state.online === false ? 'Could not reach ' + eng.base + '. Check the engine, then press Check again.' : 'Checking ' + eng.base + '...';
      return;
    }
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
    const rows = $id('coreModels'), list = installed(), main = mainModel(), eng = engineInfo();
    if (rows) {
      rows.textContent = '';
      const row = (name, detail, ok, word) => {
        const li = el('li'), left = el('b', '', name); left.append(el('small', '', detail));
        const right = el('span', '', word || (ok === true ? 'Ready' : ok === false ? 'Missing' : 'Optional'));
        if (ok === false) right.style.color = 'var(--ask)';
        li.append(left, right); rows.append(li);
      };
      if (eng.active) {
        if (eng.error) row('Engine', eng.error, false, 'Check settings');
        else {
          row('Chat · ' + eng.model, 'OpenAI-compatible engine at ' + eng.base + (eng.local ? ' (on this computer)' : ' (remote)'), state.online === true ? true : state.online === false ? false : null, state.online === true ? 'Ready' : state.online === false ? 'Offline' : 'Checking');
          row('Pictures', visionNow === null ? 'Checked when the engine is ready' : visionNow ? 'The engine model can read pictures' : 'Picture reading is off for this engine', visionNow);
        }
      } else {
        row('Chat · ' + main, main === MODELS.main ? 'Sagi by Bhanu Vejendla, built on the open Qwen model' : list.includes(main) ? 'Chosen in Settings' : 'Run the Sagi setup again to download it', list.includes(main));
        row('Faster answers · ' + FAST, list.includes(FAST) ? (main === FAST ? 'In use now' : 'Ready to use in Settings') : 'Not downloaded. Sagi works without it.', list.includes(FAST) ? true : null);
        row('Indian languages · ' + INDIAN, list.includes(INDIAN) ? 'Speaks Telugu, Hindi and more like a friend' : 'Not downloaded. Sagi uses the chat model instead.', list.includes(INDIAN) ? true : null);
        row('Pictures', visionNow === null ? 'Checked when the brain is ready' : visionNow ? 'Can read pictures with the chat model' : 'The chat model cannot read pictures', visionNow);
      }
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
    const engOpen = engineInfo();
    if (out) out.textContent = state.online === false ? (engOpen.active && !engOpen.error ? 'Could not reach the AI engine at ' + engOpen.base + '. Check it, then press Check again.' : engOpen.active && engOpen.error ? engOpen.error : 'Ollama is not running. Open the Ollama app, then press Check again.') : '';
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
      const engAgain = engineInfo();
      if (out) out.textContent = state.online === true ? (installed().length ? installed().length + (installed().length === 1 ? ' model is' : ' models are') + ' ready' + (engAgain.active ? '.' : ' on this computer.') : 'No model is downloaded yet. Run the Sagi setup again.') : engAgain.active && engAgain.error ? engAgain.error : engAgain.active ? 'Could not reach the AI engine at ' + engAgain.base + '.' : 'Ollama is not running. Open the Ollama app, then press Check again.';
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

  return { MODELS, FAST, INDIAN, KEEP, state, isIndian, refresh, info, vision, pick, modelFor, fetchChat, chat, describe, engineInfo, test: selfTest, memory, safety, status, begin, open, draw };
})();
