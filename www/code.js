'use strict';
// The code window: code that Sagi writes appears beside the talk screen, line by line, and is never read aloud.
const Code = (() => {
  const NAMES = { py: 'Python', python: 'Python', js: 'JavaScript', javascript: 'JavaScript', ts: 'TypeScript', typescript: 'TypeScript', html: 'Web page', css: 'CSS', sql: 'SQL', sh: 'Shell', bash: 'Shell', powershell: 'PowerShell', ps1: 'PowerShell', java: 'Java', kotlin: 'Kotlin', swift: 'Swift', go: 'Go', rust: 'Rust', c: 'C', cpp: 'C++', 'c++': 'C++', cs: 'C#', csharp: 'C#', 'c#': 'C#', php: 'PHP', ruby: 'Ruby', r: 'R', json: 'JSON', yaml: 'YAML', yml: 'YAML', xml: 'XML', svg: 'Picture (SVG)', scala: 'Scala', dockerfile: 'Dockerfile', terraform: 'Terraform', hcl: 'Terraform', markdown: 'Markdown', md: 'Markdown' };
  const END = { python: 'py', py: 'py', javascript: 'js', js: 'js', typescript: 'ts', ts: 'ts', html: 'html', css: 'css', sql: 'sql', bash: 'sh', sh: 'sh', shell: 'sh', powershell: 'ps1', ps1: 'ps1', java: 'java', kotlin: 'kt', swift: 'swift', go: 'go', rust: 'rs', c: 'c', cpp: 'cpp', 'c++': 'cpp', cs: 'cs', csharp: 'cs', 'c#': 'cs', php: 'php', ruby: 'rb', r: 'r', json: 'json', yaml: 'yml', yml: 'yml', xml: 'xml', svg: 'svg', scala: 'scala', terraform: 'tf', hcl: 'tf', markdown: 'md', md: 'md' };
  // All code blocks of an answer. The last one may still be open while Sagi writes.
  function blocks(t) {
    const out = []; let b = null;
    for (const l of t.replace(/\r/g, '').split('\n')) { const m = /^\s*(`{3,}|~{3,})\s*([\w+#-]*)/.exec(l); if (b && m && !m[2]) { b.open = false; b = null; } else if (!b && m) out.push(b = { lang: m[2].toLowerCase(), code: [], open: true }); else if (b) b.code.push(l); }
    return out.map(x => ({ ...x, code: x.code.join('\n').replace(/\n+$/, '') })).filter(x => x.code || x.open);
  }
  const page = b => /^(?:html|svg)$/.test(b.lang) || /^\s*<(?:!doctype html|html|svg)\b/i.test(b.code);
  const title = b => page(b) && b.lang !== 'svg' ? 'Web page' : NAMES[b.lang] || (b.lang ? b.lang[0].toUpperCase() + b.lang.slice(1) : 'Code');
  // Colors for words, text, numbers and notes. Everything is escaped, nothing in the code can run here.
  const WORDS = /^(?:and|as|async|await|break|case|catch|class|const|continue|def|default|del|do|elif|else|enum|except|export|extends|finally|for|from|func|function|if|implements|import|in|interface|is|lambda|let|new|not|null|None|or|package|pass|private|public|protected|raise|return|self|static|struct|switch|this|throw|try|True|False|true|false|type|var|void|while|with|yield|select|from|where|insert|into|values|update|set|delete|create|table|join|left|right|inner|outer|on|group|by|order|having|limit|distinct|count|sum|avg|when|then|end|int|string|float|double|bool|echo|fi|done)$/i;
  function paint(code, lang) {
    if (code.length > 60000) return esc(code);
    const hash = !/^(?:js|javascript|ts|typescript|java|c|cpp|c\+\+|cs|csharp|c#|css|go|rust|swift|kotlin|html|xml|svg|sql|json)$/.test(lang), sql = lang === 'sql';
    return code.replace(/("""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?|`(?:[^`\\]|\\.)*`?)|(\/\*[\s\S]*?(?:\*\/|$)|<!--[\s\S]*?(?:-->|$)|\/\/[^\n]*|#[^\n]*|--[^\n]*)|(\b\d[\d_.]*\b)|([A-Za-z_][\w]*)|([^])/g, (m, s, c, n, w) => {
      if (c && (c[0] === '#' && !hash || c.startsWith('--') && !sql || c.startsWith('//') && /^(?:python|py|html|xml|svg|bash|sh|yaml|yml)$/.test(lang))) return esc(c[0]) + paint(c.slice(1), lang);
      return s ? '<i class="cs">' + esc(s) + '</i>' : c ? '<i class="cc">' + esc(c) + '</i>' : n ? '<i class="cn">' + n + '</i>' : w && WORDS.test(w) ? '<b>' + w + '</b>' : esc(m); });
  }
  const copy = b => navigator.clipboard.writeText(b.code).then(() => toast('Copied'), () => toast('Could not copy'));
  function save(b) { const u = URL.createObjectURL(new Blob([b.code + '\n'], { type: 'text/plain' })), a = el('a'); a.href = u; a.download = 'Sagi code ' + new Date().toLocaleString('sv').replace(/:/g, '.') + '.' + (page(b) ? b.lang === 'svg' ? 'svg' : 'html' : END[b.lang] || 'txt'); a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); toast('Saved in your Downloads folder'); }
  // A web page runs in a closed box: it cannot reach Sagi, your files or your sign-ins.
  function frame(b) { const f = el('iframe'); f.setAttribute('sandbox', 'allow-scripts allow-forms allow-modals'); f.title = 'The page that Sagi made'; f.srcdoc = b.code; return f; }

  let now = null, shown = '', running = false, closed = '';
  function show(b) {
    const p = $('cvCode'), key = b.lang + '|' + b.code + '|' + b.open; if (key === shown || closed && b.code.startsWith(closed)) return; closed = ''; shown = key; now = b; p.hidden = false; $('cv').classList.add('code'); running = false; draw2();
  }
  function draw2() {
    const p = $('cvCode'), b = now, box = p.querySelector('.cw'), [t, bs] = p.firstElementChild.children, old = box.firstElementChild, near = !old || box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    t.textContent = title(b) + (b.open ? ', writing...' : '');
    bs.replaceChildren(...(b.open ? [] : [...(page(b) ? [tool('play', running ? 'Show the code' : 'Run', () => { running = !running; draw2(); })] : []), tool('copy', 'Copy', () => copy(b)), tool('save', 'Save', () => save(b))]), tool('x', 'Close', close));
    if (running) return box.replaceChildren(frame(b));
    const pre = el('pre'), c = el('code'); c.innerHTML = paint(b.code, b.lang); pre.append(c); box.replaceChildren(pre); if (b.open && near) box.scrollTop = 1e9; else if (!b.open) box.scrollTop = 0;
  }
  function close() { closed = now?.code.slice(0, 200) || ''; $('cvCode').hidden = true; $('cv').classList.remove('code'); shown = ''; running = false; }
  // While Sagi answers in a conversation. Several blocks: the newest one is shown.
  function live(m) { if (!conv || !m?.c.includes('```') && !m?.c.includes('~~~')) return; const b = blocks(m.c).pop(); if (b && (b.code.includes('\n') || b.open || b.code.length > 12)) show(m.live ? b : { ...b, open: false }); }
  // "Copy it", "run it", "save the code": these need no AI. Gives back what to say, or null.
  function order(t) {
    if (!now || !conv) return null; t = t.toLowerCase().replace(/^\W*(?:(?:hey |ok |okay )?sagi\W+|please |can you |could you |now |and )+/, '').replace(/[?.! ]+$/, '').replace(/ (?:please|now|for me)$/, '');
    const it = '(?: (?:it|this|that|(?:the |this |that |my )?(?:code|page|website|web page|file|window|program|script)))?(?: (?:window|for me|on my (?:computer|pc)))?', is = v => new RegExp('^(?:' + v + ')' + it + '$').test(t), open = !$('cvCode').hidden;
    if (is('copy')) { copy(now); return 'Copied.'; } if (is('save|download')) { save(now); return 'Saved in your Downloads folder.'; }
    if (is('run|start|show me|test|play') && page(now)) { closed = ''; running = true; $('cvCode').hidden = false; $('cv').classList.add('code'); draw2(); return 'Here it is.'; }
    if (is('run') && !page(now)) return 'I can only run web pages here. Press Save, and open the file with ' + title(now) + '.';
    if (open && is('close|hide')) { close(); return 'Closed.'; } if (/^(?:show|open)(?: me)? the code(?: window)?(?: again)?$/.test(t)) { closed = ''; running = false; shown = ''; $('cvCode').hidden = false; $('cv').classList.add('code'); draw2(); return 'Here is the code.'; }
    return null;
  }
  // Code in the normal chat gets its name, Copy, Save and Run.
  function dress(d, m) {
    const b = blocks(m.c); [...d.querySelectorAll(':scope > pre')].forEach((p, i) => { const x = b[i]; if (!x) return; if (!m.live || !x.open) p.firstElementChild.innerHTML = paint(x.code, x.lang); if (m.live || !x.code.includes('\n') && x.code.length < 40) return;
      const w = el('div', 'cbox'), h = el('div', 'ch'), t = el('div', 'tools'); let f = null; p.replaceWith(w); const run = tool('play', 'Run', k => { if (f) { f.remove(); f = null; p.hidden = false; k.lastChild.textContent = 'Run'; } else { f = frame(x); p.hidden = true; w.append(f); k.lastChild.textContent = 'Show the code'; } });
      t.append(...(page(x) ? [run] : []), tool('copy', 'Copy', () => copy(x)), tool('save', 'Save', () => save(x))); h.append(el('span', '', title(x)), t); w.append(h, p); });
  }
  const reset = () => { now = null; closed = ''; if ($('cvCode')) close(); closed = ''; };
  return { blocks, paint, live, order, dress, reset, title, page };
})();
