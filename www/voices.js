'use strict';
// Better listening and more voices. They are large, so nothing is downloaded before the owner presses Download.
const Extra = (() => {
  const KIND = {
    en: { size: '670 MB', bar: 'Sagi can understand accents much better.', row: 'Better listening for every accent', small: 'English and most languages of Europe. Downloads once, 670 MB', done: 'Sagi now understands accents better.' },
    te: { size: '430 MB', bar: '', row: 'Better listening for Indian languages', small: 'Telugu, Hindi, Tamil, Kannada, Malayalam and more, and a natural Telugu voice. Downloads once, 430 MB. All other languages work without a download', done: 'Sagi now understands Indian languages better.' }
  };
  const state = { en: '', te: '' }; let asked = false;
  const read = async (k, go) => { const r = await fetch('/extra?lang=' + k, { method: go ? 'POST' : 'GET' }), t = await r.text(); if (!r.ok) throw Error(t); return /^(?:ready|missing|\d+|error: .*)$/.test(t) ? t : ''; };
  const moving = k => /^\d+$/.test(state[k]);
  function row(k) {
    const l = document.createElement('div'), s = document.createElement('span'), n = state[k]; l.className = 'sw'; s.textContent = KIND[k].row;
    s.append(Object.assign(document.createElement('small'), { textContent: moving(k) ? 'Downloading, ' + n + '%. You can keep using Sagi' : n === 'ready' ? 'Ready' : n.startsWith('error: ') ? n.slice(7) : KIND[k].small })); l.append(s);
    if (n === 'missing' || n.startsWith('error')) { const b = document.createElement('button'); b.textContent = n === 'missing' ? 'Download' : 'Try again'; b.onclick = () => get(k); l.append(b); }
    return l;
  }
  function show() {
    $('extras').replaceChildren(...['en', 'te'].filter(k => state[k] && state[k] !== 'ready' && (k === 'en' || state.te !== 'missing' || /^(?:te|hi|ta|)$/.test(set.lang))).map(row));
    const b = $('better'), [s, y, n] = b.children, k = state.en; b.hidden = !(moving('en') && asked) && !(k === 'missing' && !set.noBetter && /^(?:en|es|)$/.test(set.lang)) && !(k.startsWith('error') && asked);
    s.textContent = moving('en') ? 'Downloading better listening, ' + k + '%. You can keep using Sagi.' : k.startsWith('error') ? k.slice(7) : KIND.en.bar + ' It downloads once, ' + KIND.en.size + '.';
    y.hidden = moving('en'); y.textContent = k.startsWith('error') ? 'Try again' : 'Download'; n.hidden = moving('en');
  }
  async function watch(k) {
    if (watch[k]) return; watch[k] = true;
    try { while (moving(k)) { await new Promise(r => setTimeout(r, 1500)); state[k] = await read(k).catch(() => state[k]); show(); } } finally { watch[k] = false; }
    if (state[k] === 'ready') { toast(KIND[k].done); fetch('/hear?lang=' + set.lang, { method: 'POST' }).catch(() => {}); if (k === 'en') { asked = false; show(); } }
  }
  async function get(k) { asked ||= k === 'en'; try { state[k] = await read(k, true); show(); if (state[k] === 'ready') return; watch(k); } catch (e) { toast(e.message); } }
  async function begin() {
    const b = $('better').children; b[1].onclick = () => get('en'); b[2].onclick = () => { set.noBetter = true; saveSet(); show(); toast('You can download it later in Memory and settings'); };
    try { if (await (await fetch('/voice')).text() !== 'ready') return; for (const k of ['en', 'te']) { state[k] = await read(k); if (moving(k)) watch(k); } } catch { }
    show();
  }
  // Someone speaks Telugu, Hindi or Tamil and the good listener is not here yet: say it once.
  let told = false; const need = l => { if (told || !/^(?:te|hi|ta)$/.test(l) || state.te !== 'missing') return; told = true; toast('Sagi understands ' + TNAME[l] + ' much better with one download: Memory and settings, "' + KIND.te.row + '".'); };
  return { begin, show, need, ready: k => state[k] === 'ready' };
})();
