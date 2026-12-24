'use strict';
// Watching: what is said in a YouTube video. Looking: free pictures from Wikimedia Commons, shown in the chat.
const See = (() => {
  const { json, str, need, OUTSIDE } = Act.kit, COMMONS = 'https://commons.wikimedia.org/w/api.php?origin=*&format=json&';
  const id = s => (/(?:youtu\.be\/|[?&]v=|\/(?:shorts|live|embed)\/)([\w-]{11})(?![\w-])/.exec(s) || [])[1] || '';
  const clock = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  // The words with a time now and then. A long video does not fit, so the AI gets parts from everywhere in it, evenly.
  function script(lines, room = 15000) {
    const parts = []; let p = null; for (const [at, t] of lines) { if (!p || p.t.length > 420) parts.push(p = { at, t: '' }); p.t += (p.t ? ' ' : '') + t; }
    const all = parts.map(p => '[' + clock(p.at) + '] ' + p.t), n = all.reduce((n, x) => n + x.length + 1, 0); if (n <= room) return { text: all.join('\n'), part: 100 };
    const keep = Math.max(1, Math.floor(all.length * room / n)), pick = Array.from({ length: keep }, (_, i) => all[Math.round(i * (all.length - 1) / Math.max(1, keep - 1))]); return { text: [...new Set(pick)].join('\n'), part: Math.round(keep / all.length * 100) };
  }
  let last = null; // the video from before, for more questions about it
  Act.T.watch_video = {
    about: 'Know what is said in a YouTube video, to sum it up or answer questions about it. Give the link, or words to find the video. Use "last" for the video from before.',
    args: { video: str('A YouTube link, words to search for, or last') }, must: ['video'],
    async plan(a, x) {
      const v = need(a.video, 'video'), link = id(v) || id(x.text);
      return { quiet: true, doing: 'Reading what is said in the video...', done: () => last ? 'Read the video: ' + last.title : 'Read the video', run: async (_, sig) => {
        let k = link; if (!k && /^last$/i.test(v.trim())) { if (!last) throw Error('No video was read before. Ask the owner for the link.'); k = last.id; }
        if (!k) { const l = (await json('song', { words: v.slice(0, 180) }, sig)).items || []; if (!l.length) throw Error('No video was found with these words.'); k = l[0].id; }
        if (last?.id !== k) { const r = await json('captions', { url: k }, sig); last = { id: k, title: r.title, by: r.by, seconds: r.seconds, lines: r.lines }; }
        const s = script(last.lines); x.m.src = [...(x.m.src || []), { title: last.title, url: 'https://www.youtube.com/watch?v=' + k }].slice(0, 8);
        return OUTSIDE + 'YouTube video: ' + last.title + ' (by ' + last.by + ', ' + clock(last.seconds) + ' long)\nThis is what is said. You cannot see the picture.' + (s.part < 100 ? ' The video is long: this is ' + s.part + '% of the words, taken evenly from the whole video. Say that in a few words.' : '') + '\n\n' + s.text;
      } };
    }
  };
  async function search(words, n, sig) {
    const r = await (await fetch(COMMONS + 'action=query&generator=search&gsrnamespace=6&gsrlimit=20&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiextmetadatafilter=LicenseShortName|Artist&iiurlwidth=480&gsrsearch=' + encodeURIComponent('filetype:bitmap ' + words), { signal: sig })).json();
    return Object.values(r.query?.pages || {}).sort((a, b) => a.index - b.index).map(p => { const i = p.imageinfo?.[0] || {}, plain = h => { const d = new DOMParser().parseFromString(String(h || ''), 'text/html'); return d.body.textContent.replace(/\s+/g, ' ').trim().slice(0, 60); }; return { title: p.title.replace(/^File:|\.\w+$/g, '').replace(/_/g, ' ').slice(0, 90), small: i.thumburl, big: i.url, page: i.descriptionurl, by: plain(i.extmetadata?.Artist?.value), free: plain(i.extmetadata?.LicenseShortName?.value), ok: /^image\/(jpeg|png|webp|gif)$/.test(i.mime) && i.width >= 400 }; }).filter(p => p.ok && /^https:\/\/upload\.wikimedia\.org\//.test(p.small || '')).slice(0, n);
  }
  const shown = () => (cur?.m || []).filter(m => m.pics?.length).at(-1)?.pics || [];
  Act.T.pictures = {
    about: 'Find real, free pictures of something and show them in the chat, or save one that is shown. You cannot make new pictures.',
    args: { action: { type: 'string', enum: ['find', 'save'] }, words: str('For find: what to look for, in English'), number: { type: 'integer', description: 'For save: which one, 1 is the first' } }, must: ['action'],
    async plan(a, x) {
      if (a.action === 'save') { const l = shown(), n = Math.round(+a.number) || 1, p = l[n - 1]; if (!p) throw Error(l.length ? 'There are only ' + l.length + ' pictures.' : 'No pictures are shown yet.'); return { quiet: true, doing: 'Saving the picture...', done: 'Saved the picture in Pictures', run: async (_, sig) => 'I saved the picture: ' + (await json('savepic', { url: p.big, name: p.title }, sig)).path }; }
      const w = need(a.words, 'words').slice(0, 120);
      return { quiet: true, doing: 'Looking for pictures...', done: 'Looked for pictures: ' + w, run: async (_, sig) => { const l = await search(w, 6, sig); if (!l.length) return 'I found no free pictures of that.'; x.m.pics = l; return 'Here are ' + (l.length > 1 ? l.length + ' pictures' : 'one picture') + ' of ' + w + '. Say "Save the first one" to keep it.'; } };
    }
  };
  // The pictures under an answer. A click opens the page with the maker and the rules for using it.
  function draw(d, m) {
    if (!m.pics?.length) return; const g = el('div', 'pics');
    m.pics.forEach((p, i) => { const f = el('figure'), a = el('a'), im = el('img'); a.href = p.page; a.target = '_blank'; a.rel = 'noopener noreferrer'; im.src = p.small; im.alt = p.title; im.loading = 'lazy'; im.onerror = () => f.remove(); a.append(im); const b = el('button', 'lnk', 'Save'); b.setAttribute('aria-label', 'Save picture ' + (i + 1) + ': ' + p.title); b.onclick = async () => { b.disabled = true; try { await json('savepic', { url: p.big, name: p.title }); toast('Saved in Pictures, in the folder Sagi'); } catch (e) { toast(e.message); } b.disabled = false; }; const c = el('figcaption'); c.append(el('span', '', (i + 1) + '. ' + [p.by, p.free].filter(Boolean).join(', ')), b); f.append(a, c); g.append(f); });
    d.append(g);
  }
  // Orders that need no AI to understand. Summing up does need it, but not to choose the tool.
  const own = (w, text) => { const i = String(text || '').toLowerCase().indexOf(w); return i < 0 ? w : text.slice(i, i + w.length); }; // with the capitals of the owner
  function match(t, text) {
    let m; if (m = /^(?:show|find|get|give)(?: me)? (?:some |a few |a |the )?(?:pictures?|photos?|images?|pics?) (?:of|about|with|for) (.{2,80})$/.exec(t) || /^(?:show me|find) (.{2,60}?) (?:pictures|photos|images|pics)$/.exec(t)) return /\b(?:my|our|this|that|these|screen|folder|computer|pc|phone)\b/.test(m[1]) ? null : { name: 'pictures', args: { action: 'find', words: own(m[1], text) }, reply: '' };
    if (shown().length && (m = /^(?:save|download|keep)(?: me)? (?:the )?(?:(first|second|third|fourth|fifth|sixth|last|1st|2nd|3rd|4th|5th|6th)(?: one| picture| photo| image)?|(?:picture|photo|image|number) (\d|one|two|three|four|five|six)|(?:it|this|that)(?: picture| photo| image)?)$/.exec(t))) { const o = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, last: shown().length }; return { name: 'pictures', args: { action: 'save', number: m[1] ? o[m[1]] || parseInt(m[1]) : m[2] ? More.num(m[2]) || +m[2] : 1 }, reply: '' }; }
    return null;
  }
  // A YouTube link in the message: read the video first, then the AI answers.
  const first = text => id(text) && !/\b(?:open|play|start)\b/i.test(text) ? { function: { name: 'watch_video', arguments: { video: text.match(/https?:\/\/\S+/)?.[0] || id(text) } } } : null;
  return { match, first, draw, script, id };
})();
