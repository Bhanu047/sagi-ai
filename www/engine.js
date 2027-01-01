'use strict';
// AI engine settings: Ollama on this computer by default, or an ordered list of OpenAI-compatible engines.
// Addresses, models and keys stay on this computer. Keys are never synced or put in backups.
const Engine = (() => {
  const $id = id => typeof document !== 'undefined' ? document.getElementById(id) : null;
  const cfg = () => { try { return set.engine && typeof set.engine === 'object' ? set.engine : {}; } catch { return {}; } };
  const save = () => { try { if (typeof saveSet === 'function') saveSet(); } catch { } };
  const note = t => { const e = $id('engNote'); if (e) e.textContent = t || ''; };
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const rows = () => typeof document !== 'undefined' ? [...document.querySelectorAll('#engChain [data-chain]')] : [];
  function updateEmpty() { const e = $id('engChainEmpty'); if (e) e.hidden = rows().length > 0; }
  function readChain() {
    return rows().map(row => ({
      url: String((row.querySelector('[data-f="url"]') || {}).value || '').trim().slice(0, 400),
      model: String((row.querySelector('[data-f="model"]') || {}).value || '').trim().slice(0, 120),
      key: String((row.querySelector('[data-f="key"]') || {}).value || '').trim().slice(0, 400),
      vision: row.querySelector('[data-f="vision"]') ? !!row.querySelector('[data-f="vision"]').checked : true
    })).filter(x => x.url || x.model);
  }
  function read() {
    const kindEl = $id('engKind');
    return {
      kind: kindEl && kindEl.value === 'openai' ? 'openai' : 'ollama',
      url: String(($id('engUrl') || {}).value || '').trim().slice(0, 400),
      model: String(($id('engModel') || {}).value || '').trim().slice(0, 120),
      key: String(($id('engKey') || {}).value || '').trim().slice(0, 400),
      vision: $id('engVision') ? !!$id('engVision').checked : true,
      chain: readChain()
    };
  }
  function sync() {
    const kindEl = $id('engKind'); if (!kindEl) return;
    const box = $id('engOpenai'); if (box) box.hidden = kindEl.value !== 'openai';
    const fast = $id('fastRow'); if (fast) fast.hidden = kindEl.value === 'openai' || !(typeof models !== 'undefined' && models.includes(FAST));
    updateEmpty();
  }
  function row(entry = {}) {
    const div = mk('div', 'eng-row'); div.dataset.chain = '1';
    const field = (text, type, key, placeholder) => {
      const l = mk('label', 'f', text), inp = mk('input');
      inp.type = type; inp.autocomplete = 'off'; inp.spellcheck = false; inp.dataset.f = key;
      inp.placeholder = placeholder || ''; inp.value = entry[key] || '';
      l.append(inp); return l;
    };
    const sw = mk('label', 'sw'), span = mk('span', '', 'Can read pictures'), small = mk('small', '', 'Turn on only if this model supports images');
    span.append(small); sw.append(span);
    const cb = mk('input'); cb.type = 'checkbox'; cb.dataset.f = 'vision'; cb.checked = entry.vision !== false;
    sw.append(cb);
    const bk = mk('div', 'bk'), rm = mk('button', 'quiet', 'Remove'); rm.type = 'button';
    rm.onclick = () => { div.remove(); updateEmpty(); changed(); };
    bk.append(rm);
    div.append(
      field('Base address', 'text', 'url', 'http://127.0.0.1:1234/v1'),
      field('Model name', 'text', 'model', 'The model name from this engine'),
      field('API key (optional, kept on this computer)', 'password', 'key', 'Leave empty for a local engine'),
      sw, bk
    );
    div.addEventListener('change', changed);
    return div;
  }
  function renderChain(chain) {
    const box = $id('engChain'); if (!box) return;
    box.textContent = '';
    for (const entry of Array.isArray(chain) ? chain : []) {
      if (!entry || typeof entry !== 'object') continue;
      if (!String(entry.url || '').trim() && !String(entry.model || '').trim()) continue;
      box.append(row(entry));
    }
    updateEmpty();
  }
  function add() {
    const box = $id('engChain'); if (!box) return;
    const r = row({}); box.append(r); updateEmpty();
    const inp = r.querySelector('input'); if (inp) inp.focus();
  }
  function fill() {
    const e = cfg(), kindEl = $id('engKind'); if (!kindEl) return;
    kindEl.value = e.kind === 'openai' ? 'openai' : 'ollama';
    const setv = (id, v) => { const el = $id(id); if (el) el.value = v || ''; };
    setv('engUrl', e.url); setv('engModel', e.model); setv('engKey', e.key);
    const vis = $id('engVision'); if (vis) vis.checked = e.vision !== false;
    renderChain(e.chain);
    sync(); note(e.kind === 'openai' ? '' : 'Using Ollama on this computer.');
  }
  function changed() {
    const raw = read();
    try {
      set.engine = raw; save();
      if (typeof Core !== 'undefined' && Core.state) Core.state.engineIndex = 0;
    } catch { }
    sync();
    const ready = raw.kind === 'ollama' || (raw.url && raw.model);
    const more = raw.chain.length ? ' Sagi will try ' + raw.chain.length + ' more engine' + (raw.chain.length === 1 ? '' : 's') + ' if this one fails.' : '';
    note(raw.kind === 'ollama' ? 'Using Ollama on this computer.' : ready ? 'Saved.' + more + ' Press Test engine to check.' : 'Add the address and model name.');
    if (ready) { try { if (typeof check === 'function') check(); } catch { } }
  }
  async function test() {
    const btn = $id('engTest'); if (btn) btn.disabled = true;
    note('Checking the engine...');
    const raw = read();
    try {
      set.engine = raw; save();
      if (typeof Core !== 'undefined' && Core.state) Core.state.engineIndex = 0;
    } catch { }
    try {
      if (typeof Core === 'undefined' || !Core.refresh) throw Error('Sagi Core is not ready.');
      const list = await Core.refresh();
      if (raw.kind === 'openai') {
        const info = Core.engineInfo();
        const which = info.count > 1 ? ' Using engine ' + info.index + ' of ' + info.count + ' (' + info.base + ').' : '';
        note('Connected.' + which + ' ' + list.length + (list.length === 1 ? ' model is' : ' models are') + ' ready: ' + list.slice(0, 5).join(', ') + (list.length > 5 ? '...' : ''));
      } else note('Ollama is running with ' + list.length + (list.length === 1 ? ' model.' : ' models.'));
      try { if (typeof prime === 'function') prime(); } catch { }
      try { if (typeof Core.draw === 'function') Core.draw(); } catch { }
      try { if (typeof draw === 'function') draw(); } catch { }
    } catch (e) {
      note(typeof Core !== 'undefined' && Core.describe ? Core.describe(e) : (e && e.message) || 'Could not reach the engine.');
    }
    if (btn) btn.disabled = false;
  }
  function begin() {
    if (!$id('engKind')) return;
    fill();
    $id('engKind').onchange = changed;
    for (const id of ['engUrl', 'engModel', 'engKey', 'engVision']) {
      const el = $id(id); if (el) el.addEventListener('change', changed);
    }
    if ($id('engAdd')) $id('engAdd').onclick = add;
    if ($id('engTest')) $id('engTest').onclick = test;
  }
  return { begin, fill, sync, test, add, get cfg() { return cfg(); } };
})();
