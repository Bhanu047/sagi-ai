'use strict';
// Code and written texts in an answer get their name and buttons. They are never read aloud.
const Code = (() => {
  const NAMES = { text: 'Text', txt: 'Text', email: 'Email', list: 'List', py: 'Python', python: 'Python', js: 'JavaScript', javascript: 'JavaScript', ts: 'TypeScript', typescript: 'TypeScript', html: 'Web page', css: 'CSS', sql: 'SQL', sh: 'Shell', bash: 'Shell', powershell: 'PowerShell', ps1: 'PowerShell', java: 'Java', kotlin: 'Kotlin', swift: 'Swift', go: 'Go', rust: 'Rust', c: 'C', cpp: 'C++', 'c++': 'C++', cs: 'C#', csharp: 'C#', 'c#': 'C#', php: 'PHP', ruby: 'Ruby', r: 'R', json: 'JSON', yaml: 'YAML', yml: 'YAML', xml: 'XML', svg: 'Picture (SVG)', scala: 'Scala', dockerfile: 'Dockerfile', terraform: 'Terraform', hcl: 'Terraform', markdown: 'Markdown', md: 'Markdown' };
  const END = { python: 'py', py: 'py', javascript: 'js', js: 'js', typescript: 'ts', ts: 'ts', html: 'html', css: 'css', sql: 'sql', bash: 'sh', sh: 'sh', shell: 'sh', powershell: 'ps1', ps1: 'ps1', java: 'java', kotlin: 'kt', swift: 'swift', go: 'go', rust: 'rs', c: 'c', cpp: 'cpp', 'c++': 'cpp', cs: 'cs', csharp: 'cs', 'c#': 'cs', php: 'php', ruby: 'rb', r: 'r', json: 'json', yaml: 'yml', yml: 'yml', xml: 'xml', svg: 'svg', scala: 'scala', terraform: 'tf', hcl: 'tf', markdown: 'md', md: 'md' };
  // All code blocks of an answer. The last one may still be open while Sagi writes.
  function blocks(t) {
    const out = []; let b = null;
    for (const l of t.replace(/\r/g, '').split('\n')) { const m = /^\s*(`{3,}|~{3,})\s*([\w+#-]*)/.exec(l); if (b && m && !m[2]) { b.open = false; b = null; } else if (!b && m) out.push(b = { lang: m[2].toLowerCase(), code: [], open: true }); else if (b) b.code.push(l); }
    return out.map(x => ({ ...x, code: x.code.join('\n').replace(/\n+$/, '') })).filter(x => x.code || x.open);
  }
  const words = b => /^(?:text|txt|email|list)$/.test(b.lang) || !b.lang && foreign(b.code);
  const page = b => /^(?:html|svg)$/.test(b.lang) || /^\s*<(?:!doctype html|html|svg)\b/i.test(b.code);
  const title = b => page(b) && b.lang !== 'svg' ? 'Web page' : words(b) && !b.lang ? 'Text' : NAMES[b.lang] || (b.lang ? b.lang[0].toUpperCase() + b.lang.slice(1) : 'Code');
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
  function save(b) { const u = URL.createObjectURL(new Blob([b.code + '\n'], { type: 'text/plain' })), a = el('a'); a.href = u; a.download = 'Sagi ' + (words(b) ? 'text ' : 'code ') + new Date().toLocaleString('sv').replace(/:/g, '.') + '.' + (words(b) ? 'txt' : page(b) ? b.lang === 'svg' ? 'svg' : 'html' : END[b.lang] || 'txt'); a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); toast('Saved in your Downloads folder'); }
  // A web page runs in a closed box: it cannot reach Sagi, your files or your sign-ins.
  function frame(b) { const f = el('iframe'); f.setAttribute('sandbox', 'allow-scripts allow-forms allow-modals'); f.title = 'The page that Sagi made'; f.srcdoc = b.code; return f; }

  // "Copy it", "run it", "save the code": these need no AI. They work on the newest text or code in the window. Gives back what to say, or null.
  function order(t) {
    if (!conv) return null; t = t.toLowerCase().replace(/^\W*(?:(?:hey |ok |okay )?sagi\W+|please |can you |could you |now |and |so |first |uh |um |then |well |ok |okay )+/, '').replace(/[?.! ]+$/, '').replace(/ (?:please|now|for me)$/, '');
    // "Read it": a written text is on the screen, and now the owner wants to hear it.
    if (/^(?:read|recite)(?: (?:it|this|that|the (?:poem|story|text|verse|message|list|recipe)))?(?: (?:to me|for me|aloud|out|out loud|again|loud|loudly))*$|^(?:(?:\u0c26\u0c3e\u0c28\u0c4d\u0c28\u0c3f|\u0c26\u0c3e\u0c28\u0c3f\u0c28\u0c3f|\u0c05\u0c26\u0c3f|\u0c07\u0c26\u0c3f|\u0c06|\u0c08|\u0c2a\u0c26\u0c4d\u0c2f\u0c02|\u0c15\u0c35\u0c3f\u0c24|\u0c15\u0c25|\u0c2e\u0c33\u0c4d\u0c33\u0c40|\u0c2e\u0c33\u0c4d\u0c32\u0c40|\u0c12\u0c15\u0c38\u0c3e\u0c30\u0c3f|\u0c28\u0c3e\u0c15\u0c41|\u0c28\u0c41\u0c35\u0c4d\u0c35\u0c41|\u0c38\u0c30\u0c47|\u0c2a\u0c48\u0c15\u0c3f)[ ,]+)*(?:\u0c1a\u0c26\u0c41\u0c35\u0c41|\u0c1a\u0c26\u0c35\u0c02\u0c21\u0c3f|\u0c1a\u0c26\u0c35\u0c35\u0c3e|\u0c1a\u0c26\u0c41\u0c35\u0c41\u0c24\u0c3e\u0c35\u0c3e|\u0c1a\u0c26\u0c3f\u0c35\u0c3f ?\u0c35\u0c3f\u0c28\u0c3f\u0c2a\u0c3f\u0c02\u0c1a\u0c41|\u0c1a\u0c26\u0c3f\u0c35\u0c3f ?\u0c1a\u0c46\u0c2a\u0c4d\u0c2a\u0c41|\u0c35\u0c3f\u0c28\u0c3f\u0c2a\u0c3f\u0c02\u0c1a\u0c41)$|^(?:(?:\u0907\u0938\u0947|\u0909\u0938\u0947|\u092f\u0939|\u0935\u0939|\u0915\u0935\u093f\u0924\u093e|\u0915\u0939\u093e\u0928\u0940|\u092b\u093f\u0930 \u0938\u0947|\u092e\u0941\u091d\u0947)[ ,]+)*(?:\u092a\u0922\u093c\u094b|\u092a\u0922\u093c\u094b|\u092a\u0922\u093c\u093f\u090f|\u092a\u0922\u093c\u0915\u0930 \u0938\u0941\u0928\u093e\u0913|\u0938\u0941\u0928\u093e\u0913)$/.test(t)) { const m = (cur?.m || []).filter(m => m.r === 'assistant' && m.c && !m.order).at(-1), b = m && blocks(m.c).filter(words).at(-1); if (b?.code) return b.code; if (m?.c.length > 40 && !m.c.includes('```')) return m.c; }
    const it = '(?: (?:it|this|that|(?:the |this |that |my )?(?:code|page|website|web page|file|program|script|text)))?(?: (?:for me|on my (?:computer|pc)))?', is = v => new RegExp('^(?:' + v + ')' + it + '$').test(t), win = '(?: the)?(?: code| chat| small| side)? (?:window|chat)';
    let m = /^make (?:the )?(?:code |chat |small |side )?window (bigger|larger|smaller)$/.exec(t); if (m) { Win.size(m[1] !== 'smaller'); return 'Done.'; }
    if (/\b(?:can'?t|cannot|can not|don'?t) see (?:any ?thing|nothing|it|that)\b.*\b(?:screen|window)\b|\bnothing (?:is )?(?:on|in) (?:the |my )?(?:screen|window)\b|^(?:show|put|display)(?: me)?(?: it| that| this| the answer)? (?:on|in) (?:the |my )?(?:screen|window)$/.test(t)) { Win.hide(false); return Win.on ? 'Now you can see it here.' : 'There is nothing to show yet. Give me a task, like a reminder or an email.'; }
    if (new RegExp('^(?:close|hide|remove)(?:' + win + '| this| that| it)$').test(t) && (Win.on || / window$/.test(t))) { if (!Win.on) return 'No window is open now.'; Win.hide(true); return 'Closed. Say "show the window" to bring it back.'; } if (new RegExp('^(?:show|open)(?: me)?' + win + '(?: again)?$').test(t)) { Win.hide(false); return 'Here it is.'; }
    m = /^(?:scroll|go|move)(?: the)?(?: window| page)? (down|up)$/.exec(t) || (Win.on ? /^(?:next|more|continue)? ?(down|up)$/.exec(t) : null); if (m && Win.on) { Win.scroll(m[1] === 'down' ? 1 : -1); return m[1] === 'down' ? 'Further down.' : 'Back up.'; }
    const all = [...$('msgs').querySelectorAll('.cbox')], box = all.at(-1); if (!box) return null; const find = (x, k) => [...x.querySelectorAll('.tools button')].find(b => b.textContent === k), press = k => { if (!find(box, k)) return false; if (k !== 'Run') find(box, k).click(); else setTimeout(() => { const x = [...$('msgs').querySelectorAll('.cbox')].at(-1); if (x) { find(x, k)?.click(); setTimeout(() => x.scrollIntoView({ block: 'start' }), 60); } }, 250); return true; };
    if (is('copy')) return press('Copy') ? 'Copied.' : null; if (is('save|download')) return press('Save') ? 'Saved in your Downloads folder.' : null;
    if (is('run|start|show me|test|play')) { if (press('Run')) return 'Here it is.'; if (is('run')) return 'I can only run web pages here. Save the file, and open it with its own program.'; }
    if (/^(?:show|open)(?: me)? the code(?: again)?$/.test(t)) return press('Show the code') || box ? 'Here is the code.' : null;
    return null;
  }
  // Code in the normal chat gets its name, Copy, Save and Run.
  function dress(d, m) {
    const b = blocks(m.c); [...d.querySelectorAll(':scope > pre')].forEach((p, i) => { const x = b[i]; if (!x) return; if (!m.live || !x.open) { p.classList.toggle('words', words(x)); if (!words(x)) p.firstElementChild.innerHTML = paint(x.code, x.lang); } if (m.live || !words(x) && !x.code.includes('\n') && x.code.length < 40) return;
      const w = el('div', 'cbox'), h = el('div', 'ch'), t = el('div', 'tools'); let f = null; p.replaceWith(w); const run = tool('play', 'Run', k => { if (f) { f.remove(); f = null; p.hidden = false; k.lastChild.textContent = 'Run'; } else { f = frame(x); p.hidden = true; w.append(f); k.lastChild.textContent = 'Show the code'; } });
      t.append(...(page(x) ? [run] : []), tool('copy', 'Copy', () => copy(x)), tool('save', 'Save', () => save(x))); h.append(el('span', '', title(x)), t); w.append(h, p); });
  }
  return { blocks, paint, order, dress, title, page };
})();

// The window beside the talk screen. It comes only for a real task: a reminder, an email before it is sent, results, a list or
// code. It shows that task and nothing else. Small talk has no window.
const Win = (() => {
  let home = null, watch = null;
  const LOCAL = /^(?:Okay\. I will remind|I added |Added to your list|Here is your list|Your list is empty|Done\. I checked)/, NAMES = { send_email: 'Email', list_emails: 'Email', my_emails: 'Email', read_email: 'Email', delete_email: 'Email', add_event: 'Calendar', read_calendar: 'Calendar', add_reminder: 'Reminder', get_weather: 'Weather', web_search: 'Found online', read_website: 'Website', open_website: 'Website', day_summary: 'Your day', create_file: 'File', find_files: 'Files', read_file: 'File' };
  const task = m => m.r === 'assistant' && ((m.acts || []).some(a => a.line && !/^(?:control_pc|open_app|open_website|save_town)$/.test(a.n)) || m.live && !!Act.asking || m.src?.length || LOCAL.test(m.c) || /```|^\s*\|.*\|\s*$/m.test(m.c) || (m.c.match(/^\s*(?:[-*+]|\d+[.)])\s/gm) || []).length > 2 || m.c.length > 300);
  // The message to show: the newest task, as long as only small orders like "run it" came after it.
  function which() { const l = cur?.m || []; if (force) for (let i = l.length - 1; i > 0; i--) if (l[i].r === 'assistant' && !l[i].order) return i; for (let i = l.length - 1; i > 0; i--) { if (task(l[i])) return i; if (l[i].r === 'assistant' && !l[i].order) return -1; } return -1; }
  let force = false, shut = -1; const has = () => which() > 0, on = () => !!home && has() && shut !== which();
  function pick() { const n = which(), k = [...$('msgs').children]; if (n < 0) return; k.forEach((e, i) => e.classList.toggle('away', !!home && i !== n && i !== n - 1)); const m = cur.m[n], b = Code.blocks(m.c).pop(), a = (m.acts || []).filter(a => a.line || m.live).at(-1); $('winT').textContent = a ? NAMES[a.n] || 'Task' : LOCAL.test(m.c) ? 'Reminder' : b ? Code.title(b) : 'Details'; }
  // Hands free: no buttons. The window finds its own size, and the owner's words change it.
  let want = null; const wide = () => want ?? !!$('msgs').querySelector(':scope>:not(.away) :is(.cbox,table,form.card)');
  function show() { if (!home) return; const p = $('cvWin'); p.hidden = !on(); if (on()) pick(); p.classList.toggle('big', wide()); $('cv').classList.toggle('win', on());  }
  let seen = '', l0 = 0;
  function open() {
    if (home) return; const m = $('msgs'), b = $('winBody'); home = document.createComment('chat'); m.replaceWith(home); b.append(m); let near = true; b.onscroll = () => { near = b.scrollHeight - b.scrollTop - b.clientHeight < 120; };
    force = false; shut = -1; want = null; seen = ''; watch = new MutationObserver(() => { const k = (cur?.m.length || 0) + ' ' + which(); if (k !== seen) { if (seen.split(' ')[1] !== k.split(' ')[1]) { near = true; want = null; if (l0 !== (cur?.m.length || 0) && !cur?.m.at(-1)?.order) force = false; } l0 = cur?.m.length || 0; seen = k; } show(); if (near) b.scrollTop = 1e9; }); watch.observe(m, { childList: true, subtree: true, characterData: true }); show(); b.scrollTop = 1e9;
  }
  function back() { if (!home) return; watch.disconnect(); home.replaceWith($('msgs')); home = null; for (const e of $('msgs').children) e.classList.remove('away'); $('cvWin').hidden = true; $('cv').classList.remove('win'); $('scroll').scrollTop = 1e9; }
  const hide = v => { shut = v ? which() : -1; force = !v; show(); if (!v) $('winBody').scrollTop = 1e9; }, size = big => { want = big; shut = -1; show(); $('winBody').scrollTop = 1e9; };
  const scroll = d => { const b = $('winBody'); b.scrollBy({ top: d * b.clientHeight * .8, behavior: 'smooth' }); };
  return { task, open, back, hide, size, scroll, get on() { return on(); } };
})();
