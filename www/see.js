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
  async function search(words, n, sig, skip = 0) {
    const r = await (await fetch(COMMONS + 'action=query&generator=search&gsrnamespace=6&gsrlimit=20&gsroffset=' + skip + '&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiextmetadatafilter=LicenseShortName|Artist&iiurlwidth=480&gsrsearch=' + encodeURIComponent('filetype:bitmap -"Internet Archive Book Images" ' + words), { signal: sig })).json();
    return Object.values(r.query?.pages || {}).sort((a, b) => a.index - b.index).filter(p => !/\(1[6-9]\d\d\) \(\d{8,}\)\.\w+$/.test(p.title) && !/Internet Archive Book Images/i.test(p.imageinfo?.[0]?.extmetadata?.Artist?.value || '')).map(p => { const i = p.imageinfo?.[0] || {}, plain = h => { const d = new DOMParser().parseFromString(String(h || ''), 'text/html'); return d.body.textContent.replace(/\s+/g, ' ').trim().slice(0, 60); }; return { title: p.title.replace(/^File:|\.\w+$/g, '').replace(/_/g, ' ').slice(0, 90), small: i.thumburl, big: i.url, page: i.descriptionurl, by: plain(i.extmetadata?.Artist?.value), free: plain(i.extmetadata?.LicenseShortName?.value), w: i.width, ok: /^image\/(jpeg|png|webp|gif)$/.test(i.mime) && i.width >= 400 }; }).filter(p => p.ok && /^https:\/\/[\w-]+\.wikimedia\.org\//.test(p.small || '')).slice(0, n);
  }
  const CUT = '\n\n---\n'; // before it: only for the AI. After it: what the owner reads.
  const DESIGN = /\b(?:designs?|ui|ux|user interface|app (?:look|style|screens?)|themes?|logos?|branding|brand|mood ?boards?|colou?r (?:palettes?|schemes?|ideas?)|inspiration|layouts?|mock-?ups?|wireframes?|style ideas?|look and feel|vibe)\b/i, DESIGN_WORDS = /\b(?:ideas?|inspiration|references?|examples?|some|nice|good|beautiful|cool)\b/gi;
  const shown = () => (cur?.m || []).filter(m => m.pics?.length).at(-1)?.pics || [];
  Act.T.pictures = {
    about: 'Find real, free pictures of something and show them in the chat, show more of them, open one big, or save one. You cannot make new pictures.',
    args: { action: { type: 'string', enum: ['find', 'more', 'open', 'close', 'save'] }, words: str('For find: what to look for, in English'), number: { type: 'integer', description: 'For open and save: which one, 1 is the first' } }, must: ['action'],
    async plan(a, x) {
      if (a.action === 'close') return { quiet: true, doing: 'One moment...', done: '', run: async () => { shut(); return 'Closed.'; } };
      if (a.action === 'open') { const l = shown(), n = Math.round(+a.number) || (at || 1); if (!l[n - 1]) throw Error(l.length ? 'There are only ' + l.length + ' pictures.' : 'No pictures are shown yet.'); return { quiet: true, doing: 'Opening the picture...', done: '', run: async () => { big(n); return 'Here is picture ' + n + '. Say "next", "save it" or "close it".'; } }; }
      if (a.action === 'more') { const w = topic(); if (!w) throw Error('No pictures are shown yet.'); return { quiet: true, doing: 'Looking for more pictures...', done: 'More pictures: ' + w.words, run: async (_, sig) => { const l = await search(w.words, 6, sig, (w.skip || 0) + 20); if (!l.length) return 'There are no more free pictures of ' + w.words + '.'; x.m.pics = l; x.m.picq = { words: w.words, skip: (w.skip || 0) + 20 }; if (conv) big(1, l); return 'Their names: ' + l.map((p, i) => (i + 1) + '. ' + p.title).join('; ') + '. You cannot see them: never say how they look.' + CUT + 'Here are ' + l.length + ' more pictures of ' + w.words + '.'; } }; }
      if (a.action === 'save') { const l = at && list1 || shown(), n = Math.round(+a.number) || at || 1, p = l[n - 1]; if (!p) throw Error(l.length ? 'There are only ' + l.length + ' pictures.' : 'No pictures are shown yet.'); return { quiet: true, doing: 'Saving the picture...', done: 'Saved the picture in Pictures', run: async (_, sig) => 'I saved the picture: ' + (await json('savepic', { url: p.big, name: p.title }, sig)).path }; }
      const w = need(a.words, 'words').slice(0, 120);
      // Design ideas (a look, a theme, a logo, colors) are not in a library of real photos. Send the owner to places full of designs.
      if (DESIGN.test(w)) return { quiet: true, doing: 'Looking for design ideas...', done: 'Design ideas: ' + w, run: async () => { const q = encodeURIComponent(w.replace(DESIGN_WORDS, ' ').replace(/\s+/g, ' ').trim() || w); x.m.src = [...(x.m.src || []), { title: 'Dribbble: ' + w, url: 'https://dribbble.com/search/' + q }, { title: 'Behance: ' + w, url: 'https://www.behance.net/search/projects?search=' + q }, { title: 'Pinterest: ' + w, url: 'https://www.pinterest.com/search/pins/?q=' + q }].slice(-8); return 'You cannot see those pages. Tell the owner in one or two sentences and ask nothing.' + CUT + 'Design ideas are not in the free photo library, which has real photos only. So I put three links with many designs for "' + w + '" under this answer: Dribbble, Behance and Pinterest. Click one to look.'; } };
      return { quiet: true, doing: 'Looking for pictures...', done: 'Looked for pictures: ' + w, run: async (_, sig) => {
        let l = await search(w, 6, sig), q = w;
        if (!l.length) { q = w.split(/\s+/).map(k => k.length > 4 ? k + '~' : k).join(' '); l = await search(q, 6, sig); } /* a name can be misheard: then similar words count too */
        if (!l.length && w.split(/\s+/).length > 2) { q = w.split(/\s+/).filter(k => k.length > 3).sort((a, b) => b.length - a.length).slice(0, 2).join(' '); if (q) l = await search(q, 6, sig); } /* too many words: the two most telling ones */
        if (!l.length) return 'I found no free pictures of ' + w + '. Maybe I heard the name wrong. Please say it again, or type it.';
        x.m.pics = l; x.m.picq = { words: q, skip: 0 };
        const names = 'Their names: ' + l.map((p, i) => (i + 1) + '. ' + p.title).join('; ') + '. You cannot see the pictures: never say what is in them, how they look or that they fit. Only their names say what they are. If the names do not fit what the owner wanted, say so honestly.' + CUT;
        if (conv) { big(1, l); return names + 'Here is the first of ' + l.length + ' pictures of ' + q + '. Say "next", "save it" or "close it".'; }
        return names + (l.length > 1 ? 'Here are ' + l.length + ' pictures' : 'Here is one picture') + ' of ' + q + '. Say "Open the first one" to see it big.'; } };
    }
  };
  const topic = () => (cur?.m || []).filter(m => m.pics?.length && m.picq).at(-1)?.picq;
  // One picture, big, above everything else. By voice: next, back, save it, close it.
  let at = 0, box = null, list1 = null;
  const shut = () => { if (box?.open) box.close(); at = 0; };
  function big(n, from) {
    if (from) list1 = from; else if (!box?.open || !list1) list1 = shown(); const l = list1, p = l[n - 1]; if (!p) return false; at = n;
    if (!box) { box = el('dialog'); box.id = 'pic'; box.setAttribute('aria-label', 'Picture'); box.onclick = e => { if (e.target === box) shut(); }; box.onclose = () => { at = 0; }; box.addEventListener('keydown', e => { if (e.key === 'ArrowRight') big(at + 1); if (e.key === 'ArrowLeft') big(at - 1); }); document.body.append(box); }
    box.textContent = ''; const im = el('img'), bar = el('div'), b = (t, f, off) => { const x = el('button', 'quiet', t); x.disabled = !!off; x.onclick = f; return x; };
    im.alt = p.title; im.src = p.w > 1280 && /\/\d+px-/.test(p.small) ? p.small.replace(/\/\d+px-/, '/1280px-') : p.big; im.onerror = () => { im.onerror = null; im.src = p.small; };
    bar.append(b('Back', () => big(at - 1), n < 2), el('span', '', n + ' of ' + l.length + '. ' + p.title + ([p.by, p.free].some(Boolean) ? ' (' + [p.by, p.free].filter(Boolean).join(', ') + ')' : '')), b('Next', () => big(at + 1), n >= l.length), b('Save', async e => { e.target.disabled = true; try { await json('savepic', { url: p.big, name: p.title }); toast('Saved in Pictures, in the folder Sagi'); } catch (x) { toast(x.message); } }), b('Close', shut)); box.append(im, bar); if (!box.open) box.showModal(); return true;
  }
  // The pictures under an answer. A click shows it big. The name of the maker leads to the page with the rules for using it.
  function draw(d, m) {
    if (!m.pics?.length) return; const g = el('div', 'pics');
    m.pics.forEach((p, i) => { const f = el('figure'), a = el('button', 'pb'), im = el('img'), src = el('a', '', (i + 1) + '. ' + ([p.by, p.free].filter(Boolean).join(', ') || 'Source')); a.type = 'button'; a.setAttribute('aria-label', 'Show picture ' + (i + 1) + ' big: ' + p.title); a.onclick = () => big(m.pics.indexOf(p) + 1, m.pics); src.href = p.page; src.target = '_blank'; src.rel = 'noopener noreferrer'; im.src = p.small; im.alt = p.title; im.loading = 'lazy'; im.onerror = () => f.remove(); a.append(im); const b = el('button', 'lnk', 'Save'); b.setAttribute('aria-label', 'Save picture ' + (i + 1) + ': ' + p.title); b.onclick = async () => { b.disabled = true; try { await json('savepic', { url: p.big, name: p.title }); toast('Saved in Pictures, in the folder Sagi'); } catch (e) { toast(e.message); } b.disabled = false; }; const c = el('figcaption'); c.append(src, b); f.append(a, c); g.append(f); });
    d.append(g);
  }
  // Orders that need no AI to understand. Summing up does need it, but not to choose the tool.
  const own = (w, text) => { const i = String(text || '').toLowerCase().indexOf(w); return i < 0 ? w : text.slice(i, i + w.length); }; // with the capitals of the owner
  function match(t, text) {
    let m;
    if (shown().length) {
      const W = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, last: shown().length, '1st': 1, '2nd': 2, '3rd': 3, '4th': 4, '5th': 5, '6th': 6 }, go = (action, number, reply = '') => ({ name: 'pictures', args: { action, ...number ? { number } : {} }, reply });
      if (m = /^(?:open|show|see|view|enlarge|zoom(?: in)?(?: on)?|look at|let me see|i want to see|make)(?: me)?(?: the| that| this)? (?:(first|second|third|fourth|fifth|sixth|last|1st|2nd|3rd|4th|5th|6th)(?: one| picture| photo| image| pic)?|(?:picture|photo|image|number)(?: number)? (\d|one|two|three|four|five|six))(?: (?:big|bigger|larger|full|in full|picture|full screen))?$/.exec(t)) return go('open', m[1] ? W[m[1]] : +m[2] || More.num(m[2]));
      if (!at && recent() && /^(?:show(?: me)?(?: it| them| the (?:pictures?|photos?|images?|first one))?|open (?:it|them|the (?:pictures?|first one))|let me see(?: it| them)?|i want to see(?: it| them)?|can i see(?: it| them)?)$/.test(t)) return go('open', 1);
      if (/^(?:show|find|get|give)(?: me)?(?: some| a few)? more(?: of (?:them|these|those|it))?(?: pictures| photos| images| pics)?$|^(?:more|other|different) (?:pictures|photos|images|pics)$|^(?:show(?: me)? )?(?:the )?next set$/.test(t)) return go('more');
      if (at) {
        if (/^(?:next|the next one|next (?:one|picture|photo|image)|show(?: me)? the next(?: one| picture)?)$/.test(t)) return at < shown().length ? go('open', at + 1) : go('more');
        if (/^(?:back|go back|previous|the previous one|previous (?:one|picture|photo|image))$/.test(t) && at > 1) return go('open', at - 1);
        if (/^(?:close|hide|exit)(?: (?:it|this|that|the (?:picture|photo|image|window)))?$/.test(t)) return go('close', 0, 'Closed.');
      }
    }
    if (m = /^(?!(?:how|why|what|when|who|which|delete|remove|move|copy|rename|email|send|attach|take|draw|paint|print|describe|make|create|generate|edit|open|save|download|do|does|did|is|are|i (?:like|love|hate|have|took))\b).{0,40}?\b(?:pictures?|photos?|images?|pics?) (?:of|about|with|for) (.{2,80})$/.exec(t) || /^(?:show me|find) (.{2,60}?) (?:pictures|photos|images|pics)$/.exec(t)) return /\b(?:my|our|this|that|these|screen|folder|computer|pc|phone)\b/.test(m[1]) ? null : { name: 'pictures', args: { action: 'find', words: own(m[1], text) }, reply: '' };
    // "I can't see it", "no pictures", "where?" after asking for pictures: show them, big, or look for them again.
    if (t.length < 90 && /\b(?:can'?t|cannot|can not|don'?t|do not|didn'?t) (?:see|show)|\bno (?:images?|pictures?|photos?|pics)\b|\bnot (?:showing|shown|popped|visible|coming|displayed|there|opened)\b|\bnothing (?:is )?(?:shown|showing|there|came)|^where(?: (?:are|is))?(?: (?:they|it|the (?:pictures?|photos?|images?)))?$/.test(t)) { const w = wanted(); if (shown().length && recent()) return { name: 'pictures', args: { action: 'open', number: 1 }, reply: '' }; if (w) return { name: 'pictures', args: { action: 'find', words: w }, reply: '' }; }
    if (shown().length && (m = /^(?:save|download|keep)(?: me)? (?:the )?(?:(first|second|third|fourth|fifth|sixth|last|1st|2nd|3rd|4th|5th|6th)(?: one| picture| photo| image)?|(?:picture|photo|image|number) (\d|one|two|three|four|five|six)|(?:it|this|that)(?: picture| photo| image)?)$/.exec(t))) { const o = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, last: shown().length }; return { name: 'pictures', args: { action: 'save', number: m[1] ? o[m[1]] || parseInt(m[1]) : m[2] ? More.num(m[2]) || +m[2] : at || 1 }, reply: '' }; }
    return null;
  }
  const OF = /\b(?:pictures?|photos?|images?|pics?) (?:of|about) ([^.!?\n]{2,60})/i, users = () => (cur?.m || []).filter(m => m.r === 'user').slice(-4).map(m => m.c || '');
  const wanted = () => { for (const c of users().reverse()) { const m = OF.exec(c); if (m) return m[1].trim(); } return ''; }, recent = () => (cur?.m || []).slice(-8).some(m => m.pics?.length);
  // The AI wrote "I am showing you the pictures" and did nothing. Then it is done for real.
  const rescue = said => /\b(?:pictures?|photos?|images?)\b/i.test(said) && /\b(?:i(?:'m| am|'ll| will|'ve| have)|let me|here (?:are|is)|now ready|were found|are ready)\b/i.test(said) && (wanted() || users().some(c => /\b(?:pictures?|photos?|images?)\b/i.test(c))) ? (w => w ? { function: { name: 'pictures', arguments: { action: 'find', words: w } } } : null)(wanted() || (OF.exec(said) || [])[1] || '') : null;
  // A YouTube link in the message: read the video first, then the AI answers.
  const first = text => id(text) && !/\b(?:open|play|start)\b/i.test(text) ? { function: { name: 'watch_video', arguments: { video: text.match(/https?:\/\/\S+/)?.[0] || id(text) } } } : null;
  return { match, first, rescue, draw, script, id, big, shut };
})();
