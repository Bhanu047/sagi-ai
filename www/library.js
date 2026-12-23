'use strict';
// Ask all your documents. The owner chooses folders; Sagi reads the files once, keeps the words on this computer, and finds the right parts.
const Library = (() => {
  const { call, json, str, need, OUTSIDE } = Act.kit, P = 'lib:', state = { n: 0, bad: 0, busy: '', late: false };
  const words = s => s.toLowerCase().match(/[\p{L}\p{M}\p{N}]{2,}/gu) || [], STOP = new Set('the and for are was what which who how why when where does did can you your this that with from file files document documents about tell give show please is it in on of to me my an be do or as at by i we he she they his her their our has have had not no'.split(' '));
  const stem = w => w.replace(/(?<=^.{3,})(?:ing|ed|es|s)$/, '').replace(/(?<=^.{3,})e$/, ''), terms = q => [...new Set(words(q).filter(w => !STOP.has(w)).map(stem))].slice(0, 24);
  function split(t) { const out = []; let c = ''; for (const l of t.split('\n')) for (const p of l.match(/[\s\S]{1,900}/g) || ['']) { if (c.length + p.length > 900) { out.push(c); c = ''; } c += p + '\n'; } if (c.trim()) out.push(c); return out; }
  // docs: [{ path, text }] -> the best parts for the question
  function rank(docs, q, max = 9) {
    const t = terms(q); if (!t.length) return []; const df = Object.fromEntries(t.map(w => [w, 0])), parts = []; let n = 0;
    for (const d of docs) {
      const name = words(d.path.split('/').slice(-2).join(' ')).map(stem), low = d.text.toLowerCase(); n++; if (!t.some(w => low.includes(w) || name.includes(w))) continue;
      const seen = new Set(name.filter(w => t.includes(w)));
      split(d.text).forEach((text, i) => { const ws = words(text).map(stem), f = {}; let any = false; for (const w of ws) if (w in df) { f[w] = (f[w] || 0) + 1; seen.add(w); any = true; } if (any || i === 0 && seen.size) parts.push({ path: d.path, i, text, f, len: ws.length, name }); });
      for (const w of seen) df[w]++;
    }
    for (const p of parts) { p.s = 0; for (const w of t) { const idf = Math.log(1 + (n - df[w] + .5) / (df[w] + .5)); if (p.f[w]) p.s += idf * p.f[w] * 2.2 / (p.f[w] + 1.2 * (.4 + .6 * p.len / 140)); if (p.name.includes(w)) p.s += idf * .7; } }
    const out = [], per = {}; for (const p of parts.filter(p => p.s > 0).sort((a, b) => b.s - a.s)) { if ((per[p.path] = (per[p.path] || 0) + 1) > 4) continue; out.push(p); if (out.length >= max) break; } return out;
  }
  let docs = null; // kept in memory after the first question
  async function load() { if (docs) return docs; const l = []; for (const k of await Files.keys()) if (String(k).startsWith(P)) { const v = await Files.get(k); if (v?.text) l.push({ path: k.slice(P.length), text: v.text }); } return docs = l; }
  Act.T.search_documents = {
    about: 'Search inside all documents of the folders the owner chose under "My documents", to answer questions like "when does my lease end?" or "what is my policy number?". Use it for facts from the owner\'s own papers.',
    args: { words: str('Words that would stand in the document, with other words for the same thing, like "lease rental agreement end date expires"') }, must: ['words'],
    async plan(a, x) {
      if (!set.lib?.length) throw Error('No folder is chosen yet. Tell the owner to open Files and apps in the sidebar and choose a folder under "My documents".'); const w = need(a.words, 'words');
      return { quiet: true, doing: 'Looking in your documents...', done: 'Looked in your documents', run: async () => { const r = rank(await load(), x.text.slice(0, 300) + ' ' + w); if (!r.length) return 'Nothing about this was found in the ' + state.n + ' documents.' + (state.busy ? ' Sagi is still reading some of them.' : ''); const by = new Map(); for (const p of r) by.set(p.path, [...(by.get(p.path) || []), p]); return OUTSIDE + [...by].map(([f, l]) => '=== File: ' + f + ' ===\n' + l.sort((a, b) => a.i - b.i).map(p => p.text.trim()).join('\n[...]\n')).join('\n\n') + '\n\nAnswer from these parts and say which file it is from. If the answer is not here, say so.'; } };
    }
  };
  const nice = () => state.busy || (set.lib?.length ? state.n + (state.n === 1 ? ' document' : ' documents') + ' ready' + (state.bad ? '. ' + state.bad + ' could not be read (scans, locked or too big)' : '') + (state.late ? '. This is a very big folder, so Sagi took the newest 3,000' : '') + '.' : 'Choose a folder, for example the one with your contracts or house papers.');
  function show() { $('libNote').textContent = nice(); $('libNow').hidden = !set.lib?.length || !!state.busy; const u = $('libList'); u.textContent = ''; for (const f of set.lib || []) { const l = el('li'), b = el('button', '', 'Remove'); b.onclick = () => { set.lib = set.lib.filter(x => x !== f); saveSet(); show(); update(); }; l.append(el('span', '', f), b); u.append(l); } $('libAsk').hidden = !state.n; }
  let again = false;
  async function update() {
    if (state.busy) { again = true; return; } state.busy = 'Looking for documents...'; show();
    try {
      const want = new Map(); state.late = false; for (const f of set.lib || []) { try { const r = await json('tree', { path: f }); state.late ||= r.more; for (const i of r.items) want.set(i.path, i); } catch (e) { toast(f + ': ' + e.message); } }
      const have = new Map(); for (const k of await Files.keys()) if (String(k).startsWith(P)) have.set(k.slice(P.length), k);
      for (const [p, k] of have) if (!want.has(p)) await Files.del(k); let i = 0; state.bad = 0; state.n = 0;
      for (const [p, it] of want) {
        i++; const old = have.has(p) ? await Files.get(P + p) : null; if (old && old.size === it.size && old.time === it.time) { old.text ? state.n++ : state.bad++; continue; }
        state.busy = 'Reading ' + i + ' of ' + want.size + ': ' + p.split('/').pop(); if ($('pPc').open) show(); while (job || conv || rec || Meeting.on) await new Promise(r => setTimeout(r, 1000)); if (again) break;
        let text = ''; try { const r = await Files.read(new File([await (await call('read', { path: p })).blob()], p.split('/').pop())); text = (r.text || '').slice(0, 600000); } catch { } await Files.put(P + p, { size: it.size, time: it.time, text }); text ? state.n++ : state.bad++; docs = null; await new Promise(r => setTimeout(r, 15));
      }
      docs = null;
    } catch (e) { toast('Sagi could not read the folder: ' + e.message); } finally { state.busy = ''; show(); if (again) { again = false; update(); } }
  }
  async function folders() { const l = ['Documents', 'Desktop', 'Downloads']; for (const f of ['Documents', 'Desktop']) try { for (const i of (await json('find', { folder: f })).items) if (i.kind === 'folder') l.push(i.path); } catch { } $('libPick').replaceChildren(new Option('Choose a folder...', ''), ...l.map(f => new Option(f.includes('/') ? f.split('/').slice(-2).join(' / ') : f, f)), new Option('Another folder...', '?')); }
  async function add(f) { try { const i = await json('look', { path: f }); if (i.kind !== 'folder') throw Error('I could not find that folder.'); if ((set.lib || []).includes(i.path)) return; set.lib = [...(set.lib || []), i.path]; saveSet(); show(); update(); } catch (e) { toast(e.message); } }
  function begin() {
    if (!Array.isArray(set.lib)) set.lib = []; const old = $('openPc').onclick; $('openPc').onclick = async e => { await old?.(e); show(); folders(); };
    $('libPick').onchange = e => { const v = e.target.value; e.target.value = ''; $('libPath').hidden = v !== '?'; if (v === '?') $('libIn').focus(); else if (v) add(v); }; $('libPath').onsubmit = e => { e.preventDefault(); const v = $('libIn').value.trim(); if (v) { add(v); $('libIn').value = ''; $('libPath').hidden = true; } };
    $('libNow').onclick = () => update(); if (set.lib.length) { setTimeout(update, 9000); setInterval(update, 216e5); }
  }
  return { begin, rank, split, terms };
})();
