'use strict';
// The four home designs: Orbit, Bento, HUD and Spatial. Anyone picks one in Look (or keeps the Command centre).
// A design shows on the home screen only, before a chat starts. Typing, Talk, the tools and the Yes cards are Sagi's own:
// a design only shows them differently. Every number comes from this computer (Deck.data); nothing is made up.
// Nothing may cover anything else, at any window size: Orbit puts its cards on a ring that grows and shrinks with the room.
const Homes = (() => {
  const LIST = { centre: 'Command centre', orbit: 'Orbit', bento: 'Bento', hud: 'HUD', spatial: 'Spatial' };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const IC = n => '<svg class="ic"><use href="#hi-' + n + '"/></svg>';
  const TOOLS = { Chats: 'menu', 'To-do': 'openTodo', Email: 'openMail', Calendar: 'openCal', Files: 'openPc', 'Meeting notes': 'openMeet', Look: 'openLook', Settings: 'openMem' };
  const tool = (name, icon) => '<button data-tip="' + name + '" data-hgo="' + (TOOLS[name] || 'all') + '">' + IC(icon) + '</button>';
  const ALL = tool('All tools', 'grid');
  const HINTS = ['Say "Hey Sagi", or type here…', '"What is on my calendar tomorrow?"', '"Remind me to call Priya at 9"', '"Read my new email"', '"Put Chrome on the left"', '"Close everything except Chrome"'];
  const HTML = `
<div class="hspill" aria-hidden="true"></div><div class="core hcore" aria-hidden="true"></div><div class="htip"></div>
<section class="view" id="h-orbit">
  <div class="stars"></div><svg class="lines" aria-hidden="true"></svg>
  <div class="o-grid">
    <div class="o-clock rise" style="--d:0"><b class="clk"></b><span class="dte"></span><span class="wx">${IC('moon')}<span class="town"></span></span><div class="secs"><i></i></div></div>
    <div class="o-stage"><div class="o-core" data-core></div><div class="o-sats"></div></div>
    <nav class="o-rail rise" style="--d:8" aria-label="Tools">${tool('Chats', 'chat')}${tool('To-do', 'check')}${tool('Email', 'mail')}${tool('Calendar', 'cal')}${tool('Files', 'folder')}${tool('Meeting notes', 'wave')}<hr>${tool('Look', 'eye')}${tool('Settings', 'set')}${ALL}</nav>
    <div class="o-hi rise" style="--d:7"><span class="cue">Ready</span><div class="sub"></div></div>
    <form class="o-say rise" style="--d:9"><input class="ph ell" aria-label="Message Sagi" autocomplete="off"><button type="button" class="mic" aria-label="Talk">${IC('mic')}</button></form>
  </div>
</section>
<section class="view" id="h-bento">
  <div class="grid">
    <div class="tile t-clock rise" style="--d:0"><b class="clk"></b><div class="d"><span class="dte ell"></span><span class="wx">${IC('moon')}<span class="town"></span></span></div><div class="day"><i class="dayP"></i></div><div class="dl"><span>6 AM</span><span>NOON</span><span>6 PM</span><span>MIDNIGHT</span></div></div>
    <div class="tile t-core rise" style="--d:1"><div class="stage" data-core></div><span class="cue">Ready</span><div class="sub"></div></div>
    <div class="tile t-next rise" style="--d:2;--k:var(--acc)"><h4>${IC('cal')}Next up<em class="nT"></em></h4><div class="row"><svg viewBox="0 0 100 100" class="nextRing"></svg><div style="min-width:0"><div class="big nBig"></div><div class="ell nTitle" style="margin-top:6px"></div><div class="ell note nThen" style="margin-top:2px"></div></div></div></div>
    <div class="tile t-sys rise" style="--d:3;--k:var(--cy)"><h4>${IC('chip')}This computer<em class="os"></em></h4><div class="row"><svg viewBox="0 0 100 100" class="rings"></svg><div class="rl"><span style="--c:var(--acc)">CPU<b class="vCpu"></b></span><span style="--c:var(--cy)">Memory<b class="vMem"></b></span><span style="--c:var(--ok)">Disk<b class="vDisk"></b></span></div></div><svg class="spark" viewBox="0 0 200 30" preserveAspectRatio="none"></svg></div>
    <div class="tile t-yes rise" style="--d:4;--k:var(--ask)"><h4>${IC('shield')}Waiting for you<em class="yN"></em></h4><div class="big yBig" style="margin-top:14px"></div><div class="note yNote"></div></div>
    <div class="tile t-done rise" style="--d:5;--k:var(--ok)"><h4>${IC('check')}Done today<em class="dN"></em></h4><div class="li dL"></div></div>
    <div class="tile t-mail rise" style="--d:6;--k:var(--cy)"><h4>${IC('mail')}Inbox<em class="mN"></em></h4><div class="who2 mL"></div></div>
    <div class="tile t-ai rise" style="--d:7;--k:var(--ok)"><h4>${IC('spark')}Local AI<em class="aN"></em></h4><div class="big aBig" style="margin-top:14px"></div><div class="note aNote"></div></div>
    <form class="tile t-bar rise" style="--d:8"><input class="ph ell" aria-label="Message Sagi" autocomplete="off"><div class="tools">${tool('Chats', 'chat')}${tool('To-do', 'check')}${tool('Email', 'mail')}${tool('Files', 'folder')}${tool('Look', 'eye')}${tool('Settings', 'set')}${ALL}</div><button type="button" class="mic" aria-label="Talk">${IC('mic')}</button></form>
  </div>
</section>
<section class="view" id="h-hud">
  <div class="frame"></div>
  <div class="h-grid">
    <div class="h-top rise" style="--d:1"><b class="clkS"></b><span class="dteU"></span></div>
    <div class="hcol h-l"><div class="callout rise" style="--d:2">Processor<b class="cCpu"></b></div><div class="callout rise" style="--d:3">Memory<b class="cMem"></b></div><div class="callout rise" style="--d:4">Local AI<b class="cAi"></b></div></div>
    <div class="h-ring" data-core><div class="radar"></div><svg class="arcs" viewBox="-500 -500 1000 1000" aria-hidden="true"></svg></div>
    <div class="hcol h-r"><div class="callout rise" style="--d:2">Next up<b class="cNext"></b></div><div class="callout rise" style="--d:3">Waiting for your Yes<b class="cYes"></b></div><div class="callout rise" style="--d:4">Done today<b class="cDone"></b></div></div>
    <div class="h-log rise" style="--d:6"></div>
    <div class="h-center rise" style="--d:5"><div class="cue">Ready</div><div class="sub"></div><form class="h-say"><input class="ph" aria-label="Message Sagi" autocomplete="off"></form></div>
    <div class="h-voice rise" style="--d:7"><canvas></canvas><button type="button" class="hudmic" aria-label="Talk">${IC('mic')}</button></div>
    <div class="h-hdr rise" style="--d:8"><span><i></i>SAGI ONLINE</span><span class="hAi">LOCAL AI</span><span>PRIVATE</span><button data-tip="All tools" data-hgo="all">ALL TOOLS ›</button></div>
  </div>
</section>
<section class="view" id="h-spatial">
  <div class="env"><i class="orb" style="left:8%;top:10%;width:46vw;height:46vw;background:#4a2f86"></i><i class="orb" style="right:4%;bottom:0;width:50vw;height:44vw;background:#0d5a74;animation-delay:-8s"></i><i class="orb" style="left:40%;top:6%;width:30vw;height:30vw;background:#6d4c12;animation-delay:-14s"></i><i class="orb" style="left:30%;bottom:-10%;width:40vw;height:30vw;background:#0e1d4a;animation-delay:-4s"></i></div>
  <div class="s-stage">
    <div class="win w-clock rise" style="--d:0"><b class="clk1"></b><span class="dte"></span></div>
    <div class="s-row">
      <div class="win w-side w-left rise" style="--d:2"><h4>${IC('chip')}This computer</h4><div class="kv sKv"></div></div>
      <div class="win w-main rise" style="--d:1"><div class="stage" data-core></div><span class="cue">Ready</span><h2 class="hello"></h2><div class="sub"></div><form class="s-say"><input class="ph" aria-label="Message Sagi" autocomplete="off"></form></div>
      <div class="win w-side w-right rise" style="--d:3"><h4>${IC('cal')}Your day</h4><div class="li sDay" style="--k:var(--acc)"></div><h4 style="margin-top:22px"><svg class="ic" style="color:var(--ok)"><use href="#hi-check"/></svg>Done today</h4><div class="li sDone" style="--k:var(--ok)"></div></div>
    </div>
    <div class="win orn rise" style="--d:4">${tool('Chats', 'chat')}${tool('To-do', 'check')}<button type="button" class="mic" aria-label="Talk">${IC('mic')}</button>${tool('Email', 'mail')}${tool('Files', 'folder')}${ALL}</div>
  </div>
</section>
<svg width="0" height="0" style="position:absolute" aria-hidden="true">
  <symbol id="hi-chat" viewBox="0 0 24 24"><path d="M4 5.5A1.5 1.5 0 015.5 4h13A1.5 1.5 0 0120 5.5v9a1.5 1.5 0 01-1.5 1.5H9l-5 4z"/></symbol>
  <symbol id="hi-check" viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11M3.5 6l1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17"/></symbol>
  <symbol id="hi-mail" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7l8.5 6 8.5-6"/></symbol>
  <symbol id="hi-cal" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4"/></symbol>
  <symbol id="hi-folder" viewBox="0 0 24 24"><path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/></symbol>
  <symbol id="hi-eye" viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></symbol>
  <symbol id="hi-set" viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></symbol>
  <symbol id="hi-mic" viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/></symbol>
  <symbol id="hi-moon" viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 119.5 4a6.5 6.5 0 0010.5 10.5z"/></symbol>
  <symbol id="hi-chip" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/></symbol>
  <symbol id="hi-shield" viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/></symbol>
  <symbol id="hi-spark" viewBox="0 0 24 24"><path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"/></symbol>
  <symbol id="hi-wave" viewBox="0 0 24 24"><path d="M3 12h2M7 8v8M11 5v14M15 8v8M19 11v2"/></symbol>
  <symbol id="hi-grid" viewBox="0 0 24 24"><rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/></symbol>
</svg>`;

  let root = null, view = '', st = 'rest', skip = false, grow = 0, growT = 0, hint = 0, subKey = '', subT = 0, last = null, hist = [], logged = '';
  const q = s => root.querySelector(s), qa = s => [...root.querySelectorAll(s)];
  const sec = () => q('#h-' + view);
  const pick = () => { const h = Deck.look?.().home; return LIST[h] ? h : 'centre'; };
  const gbs = x => (x / 1073741824).toFixed(x >= 1e11 ? 0 : 1);
  const hm = d => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const inMin = at => { const m = Math.round((at - Date.now()) / 6e4); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : ''); };
  const set1 = (sel, v, html) => qa(sel).forEach(e => { if (html) { if (e.innerHTML !== v) e.innerHTML = v; } else if (e.textContent !== v) e.textContent = v; });

  // ---- the core sits inside the space its design gives it. Its picture comes from the one renderer in deck.js.
  const FILL = { orbit: 1, bento: .98, hud: .62, spatial: .98 };
  function place() {
    if (!root || root.hidden) return; if (view === 'orbit') fit();
    const host = sec()?.querySelector('[data-core]'); if (!host) return; const b = host.getBoundingClientRect(), cv = q('.hcore'), spill = q('.hspill');
    const s = view === 'orbit' && O.ok ? 2 * O.r : Math.max(120, Math.min(b.width, b.height) * (view === 'orbit' ? .88 : FILL[view])), x = b.left + b.width / 2 - s / 2, y = b.top + b.height / 2 - s / 2;
    Object.assign(cv.style, { left: x + 'px', top: y + 'px', width: s + 'px', height: s + 'px' });
    const sp = s * 1.8; Object.assign(spill.style, { left: x + s / 2 - sp / 2 + 'px', top: y + s / 2 - sp / 2 + 'px', width: sp + 'px', height: sp + 'px' });
    if (view === 'orbit') ring();
  }

  // ---- Orbit: the cards travel on a real ring around the core, each joined to it by a line
  const O = { ok: false, spin: true, ph: -Math.PI / 2, hold: false, rx: 0, ry: 0, r: 100, W: 0, H: 0, X: 0, Y: 0, els: [], sz: [] }, TAU = Math.PI * 2;
  let packets = [];
  const still = () => Deck.look?.().motion === 'still' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  function sats(d) {
    const L = [], n = d.next;
    L.push(n[0] ? [n[0].title, 'in ' + inMin(n[0].at) + ' · ' + hm(new Date(n[0].at)), n[0].sub + (n[1] ? '. Then ' + n[1].title + ' at ' + hm(new Date(n[1].at)) : ''), '#f2c14e', 'cal', 'openTodo']
      : ['Nothing else today', d.open ? d.open + ' on your list' : 'Say "Remind me at 5"', 'Your reminders and calendar for today.', '#f2c14e', 'cal', 'openTodo']);
    L.push(d.ai?.on ? ['Local AI ready', [d.ai.name, d.ai.size].filter(Boolean).join(' · ') + ' · nothing leaves this PC', d.ai.gpu != null ? d.ai.gpu + '% runs on the graphics card.' : 'The AI runs on this computer.', '#5be39a', 'spark', 'openMem']
      : ['Local AI ' + (d.ai ? 'off' : '…'), d.ai ? 'Open Ollama to start it' : 'Checking', 'Sagi\'s AI engine, Ollama, runs on this computer.', '#ff8a5c', 'spark', 'openMem']);
    L.push(['This computer', d.sys ? (d.sys.cpu >= 0 ? 'CPU ' + d.sys.cpu + '%' : '') + (d.disk?.all ? ' · ' + gbs(d.disk.free) + ' GB free' : '') : 'Reading…', d.sys?.memAll > 0 ? 'Memory ' + gbs(d.sys.mem) + ' of ' + gbs(d.sys.memAll) + ' GB.' : '', '#4fd8e0', 'chip', 'openPc']);
    L.push(n[1] ? [n[1].title, hm(new Date(n[1].at)), n[1].sub, '#f2c14e', 'cal', 'openTodo'] : ['Your list', d.open ? d.open + (d.open > 1 ? ' things' : ' thing') + ' to do' : 'Empty', 'Say "Add milk to my list".', '#f2c14e', 'check', 'openTodo']);
    L.push([d.done.length + ' done today', d.done[0]?.line || 'Nothing yet', 'What Sagi did for you. Say "Undo that" to take one back.', '#5be39a', 'check', 'menu']);
    const m = d.mail, un = m.items.filter(e => !e.seen).length;
    L.push(m.accounts ? ['Inbox' + (un ? ' · ' + un + ' new' : ''), m.items[0] ? (m.items[0].who || m.items[0].from || '') + ': ' + (m.items[0].subject || '') : 'Say "Check my email"', 'Say "Read my email".', '#4fd8e0', 'mail', 'openMail'] : ['Email', 'Not connected yet', 'Press to add your email.', '#4fd8e0', 'mail', 'openMail']);
    const box = q('.o-sats');
    if (box.childElementCount !== L.length) { box.textContent = ''; O.els = L.map((s, i) => { const e = document.createElement('button'); e.type = 'button'; e.className = 'sat rise'; e.style.setProperty('--d', i + 1); e.onmouseenter = () => { O.hold = true; }; e.onmouseleave = () => { O.hold = false; }; e.addEventListener('animationend', () => e.classList.add('shown')); box.append(e); return e; }); }
    let changed = false;
    L.forEach((s, i) => { const e = O.els[i], h = '<span class="dot">' + IC(s[4]) + '</span><span><b class="ell">' + esc(s[0]) + '</b><small class="ell">' + esc(s[1]) + '</small></span>'; e.style.setProperty('--k', s[3]); e.dataset.tip = s[2] || s[0]; e.dataset.hgo = s[5]; if (e.innerHTML !== h) { e.innerHTML = h; changed = true; } });
    return changed;
  }
  function at(i, ph) { const N = O.els.length, a = ph + i * TAU / N, c = Math.cos(a), sn = Math.sin(a), k = .86 + .14 * (sn + 1) / 2; return { x: O.W / 2 + O.rx * c, y: O.H / 2 + O.ry * sn, hw: O.sz[i][0] / 2 * k, hh: O.sz[i][1] / 2 * k, k, o: .72 + .28 * (sn + 1) / 2 }; }
  function clear(ph) { // no card touches another at this turn; gives how big the core can be
    const N = O.els.length, p = []; let near = 1e9; for (let i = 0; i < N; i++) p.push(at(i, ph));
    for (let i = 0; i < N; i++) { for (let j = i + 1; j < N; j++) if (Math.abs(p[i].x - p[j].x) < p[i].hw + p[j].hw + 10 && Math.abs(p[i].y - p[j].y) < p[i].hh + p[j].hh + 8) return -1; near = Math.min(near, Math.hypot(Math.max(0, Math.abs(p[i].x - O.W / 2) - p[i].hw), Math.max(0, Math.abs(p[i].y - O.H / 2) - p[i].hh))); }
    return near;
  }
  // The ring as big as the room allows, the core as big as the ring allows. A turning ring first; a still one if no turning one fits; else the cards go in a grid.
  function fit() {
    const s = sec(), st0 = q('#h-orbit .o-stage'); s.classList.remove('o-tight', 'o-flat'); O.ok = false;
    for (let mode = 0; mode < 4 && innerWidth >= 760; mode++) {
      const need = mode < 2 && !still(); s.classList.toggle('o-tight', mode % 2 === 1);
      const b = st0.getBoundingClientRect(); O.W = b.width; O.H = b.height; O.X = b.left; O.Y = b.top; O.sz = O.els.map(e => [e.offsetWidth, e.offsetHeight]);
      const mw = Math.max(...O.sz.map(z => z[0])), mh = Math.max(...O.sz.map(z => z[1])), ryM = O.H / 2 - mh / 2 - 4, rxM = O.W / 2 - mw / 2 - 4; if (ryM < 70 || rxM < 120) continue;
      for (let sc = 1; sc >= .7; sc -= .06) {
        O.ry = ryM * sc; O.rx = Math.min(rxM, O.ry * 2.5); let all = 1e9, best = -1, bestPh = 0, bad = false;
        for (let k = 0; k < 180; k++) { const ph = k / 180 * TAU, c = clear(ph); if (c < 0) bad = true; else { all = Math.min(all, c); if (c > best) { best = c; bestPh = ph; } } }
        O.spin = !bad && !still(); const r = (O.spin ? all : best) - 18;
        if (best < 0 || r < 62 || need && !O.spin) continue;
        if (Math.min(r, O.H * .46) < 62) continue;
        if (!O.spin) O.ph = bestPh; O.r = Math.min(r, O.H * .46); O.ok = true; const c = q('.o-core'); c.style.width = c.style.height = 2 * O.r + 'px'; return;
      }
    }
    s.classList.add('o-flat'); s.classList.remove('o-tight'); const c = q('.o-core'); c.style.width = c.style.height = ''; q('#h-orbit svg.lines').innerHTML = ''; packets = [];
  }
  function ring() {
    const svg = q('#h-orbit svg.lines'); svg.innerHTML = ''; packets = []; if (!O.ok) return; const cx = O.X + O.W / 2, cy = O.Y + O.H / 2;
    svg.innerHTML = '<defs><linearGradient id="hRing" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#9fb4ff" stop-opacity=".05"/><stop offset="1" stop-color="#9fb4ff" stop-opacity=".22"/></linearGradient></defs>' +
      `<ellipse cx="${cx}" cy="${cy}" rx="${O.rx}" ry="${O.ry}" fill="none" stroke="url(#hRing)" stroke-width="1.2"/><ellipse cx="${cx}" cy="${cy}" rx="${O.rx * .72}" ry="${O.ry * .72}" fill="none" stroke="#fff" stroke-opacity=".045" stroke-dasharray="2 7"/><ellipse cx="${cx}" cy="${cy}" rx="${O.rx * 1.06}" ry="${O.ry * 1.06}" fill="none" stroke="#fff" stroke-opacity=".03"/>`;
    const NS = 'http://www.w3.org/2000/svg';
    O.els.forEach((e, i) => { const k = e.style.getPropertyValue('--k'), ln = document.createElementNS(NS, 'line'), a = document.createElementNS(NS, 'circle'), p = document.createElementNS(NS, 'circle'); ln.setAttribute('class', 'flow'); ln.setAttribute('stroke', k); ln.setAttribute('stroke-width', '1.2'); a.setAttribute('fill', k); p.setAttribute('r', '2.2'); p.setAttribute('fill', k); svg.append(ln, a, p); packets.push({ ln, a, p, o: i / O.els.length }); });
    move(performance.now());
  }
  function move(now) {
    if (!O.ok) return; const cx = O.X + O.W / 2, cy = O.Y + O.H / 2;
    O.els.forEach((e, i) => {
      const p = at(i, O.ph); e.style.transform = `translate(${(p.x - O.sz[i][0] / 2).toFixed(1)}px,${(p.y - O.sz[i][1] / 2).toFixed(1)}px) scale(${p.k.toFixed(3)})`; e.style.setProperty('--o', p.o.toFixed(2)); e.style.zIndex = Math.round(p.k * 100);
      const k = packets[i]; if (!k) return; const X = O.X + p.x, Y = O.Y + p.y, dx = cx - X, dy = cy - Y, t = Math.min(p.hw / Math.max(1e-3, Math.abs(dx)), p.hh / Math.max(1e-3, Math.abs(dy))), sx = X + dx * t, sy = Y + dy * t, dl = Math.hypot(dx, dy) || 1, ex = cx - dx / dl * O.r * .5, ey = cy - dy / dl * O.r * .5;
      k.ln.setAttribute('x1', sx.toFixed(1)); k.ln.setAttribute('y1', sy.toFixed(1)); k.ln.setAttribute('x2', ex.toFixed(1)); k.ln.setAttribute('y2', ey.toFixed(1)); k.ln.setAttribute('stroke-opacity', (.18 + .25 * p.o).toFixed(2));
      k.a.setAttribute('cx', ex.toFixed(1)); k.a.setAttribute('cy', ey.toFixed(1)); k.a.setAttribute('r', (2 + 1.6 * (.5 + .5 * Math.sin(now / 380 + i))).toFixed(2));
      const f = (now / 2600 + k.o) % 1; k.p.setAttribute('cx', (sx + (ex - sx) * f).toFixed(1)); k.p.setAttribute('cy', (sy + (ey - sy) * f).toFixed(1)); k.p.setAttribute('opacity', Math.sin(Math.PI * f).toFixed(2));
    });
  }

  // ---- Bento, HUD and Spatial
  const ringC = (r, v, col, w) => { const L = 2 * Math.PI * r; return `<circle cx="50" cy="50" r="${r}" fill="none" stroke="#ffffff10" stroke-width="${w}"/><circle cx="50" cy="50" r="${r}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${(L * Math.max(0, Math.min(1, v))).toFixed(1)} ${L.toFixed(1)}" transform="rotate(-90 50 50)" style="filter:drop-shadow(0 0 4px ${col})"/>`; };
  const arc = (r, a0, a1) => { const p = a => [Math.cos(a) * r, Math.sin(a) * r], s = p(a0), e = p(a1); return `M${s[0].toFixed(1)} ${s[1].toFixed(1)} A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${e[0].toFixed(1)} ${e[1].toFixed(1)}`; };
  function hudStatic() {
    const D = Math.PI / 180; let h = '<g class="sp1"><circle r="472" fill="none" stroke="#4fd8e0" stroke-opacity=".22" stroke-dasharray="1 9"/>';
    for (let i = 0; i < 4; i++) h += `<path d="${arc(482, (i * 90 + 10) * D, (i * 90 + 38) * D)}" stroke="#4fd8e0" stroke-opacity=".55" stroke-width="2" fill="none"/>`;
    h += '</g><g class="sp2">';
    for (let i = 0; i < 120; i++) { const a = i * 3 * D, r2 = i % 10 ? 445 : 456; h += `<line x1="${(Math.cos(a) * 438).toFixed(1)}" y1="${(Math.sin(a) * 438).toFixed(1)}" x2="${(Math.cos(a) * r2).toFixed(1)}" y2="${(Math.sin(a) * r2).toFixed(1)}" stroke="#4fd8e0" stroke-opacity="${i % 10 ? .22 : .7}"/>`; }
    h += `</g><circle r="420" fill="none" stroke="#4fd8e0" stroke-opacity=".1"/><path d="${arc(396, 148 * D, 212 * D)}" stroke="#ffffff10" stroke-width="18" fill="none" stroke-linecap="round"/><path d="${arc(396, -32 * D, 32 * D)}" stroke="#ffffff10" stroke-width="18" fill="none" stroke-linecap="round"/><path d="${arc(356, -122 * D, -58 * D)}" stroke="#f2c14e" stroke-opacity=".5" stroke-width="1.5" fill="none"/><path d="${arc(356, 58 * D, 122 * D)}" stroke="#4fd8e0" stroke-opacity=".5" stroke-width="1.5" fill="none"/>`;
    q('.h-ring svg').innerHTML = '<defs><filter id="hGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter><linearGradient id="hGa" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ffdf8a"/><stop offset="1" stop-color="#f2c14e"/></linearGradient><linearGradient id="hGb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9ff3f7"/><stop offset="1" stop-color="#4fd8e0"/></linearGradient></defs>' + h + '<g class="hudLive"></g>';
  }
  function render(d) {
    const g = Math.min(1, grow), cpu = d.sys?.cpu >= 0 ? d.sys.cpu : null, mem = d.sys?.memAll > 0 ? d.sys.mem / d.sys.memAll : null, dsk = d.disk?.all ? 1 - d.disk.free / d.disk.all : null;
    const n = d.next[0], aiTxt = d.ai?.on ? 'Ready' : d.ai ? 'Off' : 'Checking';
    set1('.town', (set.town || '').split(',')[0].toUpperCase() || 'YOUR DAY');
    if (view === 'bento') {
      set1('.nT', n ? hm(new Date(n.at)) : ''); set1('.nBig', n ? (() => { const m = Math.round((n.at - Date.now()) / 6e4); return m >= 60 ? Math.floor(m / 60) + '<small>h</small> ' + (m % 60) + '<small>min</small>' : m + '<small>min</small>'; })() : 'Free', true);
      set1('.nTitle', n ? n.title : 'Nothing else today'); set1('.nThen', d.next[1] ? 'Then ' + d.next[1].title + ' at ' + hm(new Date(d.next[1].at)) : n ? n.sub : 'Say "Remind me at 5 to call Mom"');
      set1('.nextRing', n ? ringC(42, g * Math.max(.04, 1 - Math.min(60, (n.at - Date.now()) / 6e4) / 60), '#f2c14e', 8) + `<text x="50" y="55" text-anchor="middle" fill="#eef3ff" font-family="Mono,monospace" font-size="12">${esc(hm(new Date(n.at)).replace(/ [AP]M/, ''))}</text>` : ringC(42, 0, '#f2c14e', 8), true);
      set1('.os', d.os); set1('.vCpu', cpu != null ? cpu + '%' : '–'); set1('.vMem', mem != null ? gbs(d.sys.mem) + '/' + gbs(d.sys.memAll) + ' GB' : '–'); set1('.vDisk', d.disk?.all ? gbs(d.disk.free) + ' GB free' : '–');
      set1('.rings', ringC(44, g * (cpu || 0) / 100, '#f2c14e', 7) + ringC(33, g * (mem || 0), '#4fd8e0', 7) + ringC(22, g * (dsk || 0), '#5be39a', 7) + `<text x="50" y="55" text-anchor="middle" fill="#eef3ff" font-family="Mono,monospace" font-size="14">${cpu ?? ''}</text>`, true);
      if (hist.length > 1) { const pts = hist.map((v, i) => (i / (hist.length - 1) * 200).toFixed(1) + ',' + (30 - v / 100 * 27 * g).toFixed(1)).join(' '); set1('.spark', `<defs><linearGradient id="hSg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#f2c14e" stop-opacity=".35"/><stop offset="1" stop-color="#f2c14e" stop-opacity="0"/></linearGradient></defs><polygon points="0,30 ${pts} 200,30" fill="url(#hSg)"/><polyline points="${pts}" fill="none" stroke="#f2c14e" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`, true); }
      set1('.yN', String(d.yes)); set1('.yBig', d.yes ? d.yes + ' waiting' : 'All clear'); set1('.yNote', d.yes ? (d.late ? d.late + (d.late > 1 ? ' reminders are' : ' reminder is') + ' late.' : 'Sagi waits for your Yes.') : 'Sagi asks here first, before she sends, deletes or changes anything.');
      set1('.dN', String(d.done.length)); set1('.dL', d.done.length ? d.done.slice(0, 3).map(x => `<div><span>${esc(x.line)}</span><small>${esc(hm(new Date(x.t)).replace(/ [AP]M/, ''))}</small></div>`).join('') : '<div><span>Nothing yet today</span></div>', true);
      const m = d.mail; set1('.mN', m.accounts ? (m.items.filter(e => !e.seen).length || '') + (m.items.filter(e => !e.seen).length ? ' new' : '') : 'off');
      set1('.mL', m.accounts ? m.items.length ? m.items.slice(0, 2).map((e, i) => `<div><i style="--c:${i ? '#4fd8e0' : '#f2c14e'}">${esc((e.who || e.from || '?')[0].toUpperCase())}</i><span>${esc(e.who || e.from || 'Email')}<small>${esc(e.subject || '')}</small></span></div>`).join('') : '<div><span>Say "Check my email"<small>The newest ones show here.</small></span></div>' : '<div><span>No email yet<small>Press Email to add yours.</small></span></div>', true);
      set1('.aN', d.ai?.on ? 'on' : 'off'); set1('.aBig', aiTxt); set1('.aNote', d.ai?.on ? [d.ai.name, d.ai.size, d.ai.gpu != null ? d.ai.gpu + '% on the graphics card' : ''].filter(Boolean).join(' · ') + '. Nothing leaves this PC.' : 'Open Ollama to start Sagi\'s AI.');
      const dd = new Date(), f = (dd.getHours() + dd.getMinutes() / 60 - 6) / 18; q('.dayP').style.width = (Math.max(0, Math.min(1, f)) * 100 * g).toFixed(1) + '%';
    }
    if (view === 'hud') {
      set1('.cCpu', cpu != null ? Math.round(cpu * g) + '<em>%</em>' : '–', true); set1('.cMem', mem != null ? gbs(d.sys.mem) + ' <em>/ ' + gbs(d.sys.memAll) + ' GB</em>' : '–', true); set1('.cAi', aiTxt + (d.ai?.size ? ' <em>· ' + esc(d.ai.size) + '</em>' : ''), true);
      set1('.cNext', n ? esc(n.title) + ' <em>' + esc(hm(new Date(n.at)).replace(/ [AP]M/, '')) + '</em>' : 'Nothing <em>today</em>', true); set1('.cYes', d.yes ? d.yes + ' <em>waiting</em>' : 'All clear', true); set1('.cDone', d.done.length + ' <em>' + (d.done.length === 1 ? 'task' : 'tasks') + '</em>', true);
      set1('.hAi', 'LOCAL AI' + (d.ai?.size ? ' · ' + d.ai.size.toUpperCase() : ''));
      const D = Math.PI / 180, live = q('.hudLive'); if (live) live.innerHTML = `<path d="${arc(396, 148 * D, (148 + .01 + 64 * g * (cpu || 0) / 100) * D)}" stroke="url(#hGa)" stroke-width="18" fill="none" stroke-linecap="round" filter="url(#hGlow)"/><path d="${arc(396, 32 * D - 64 * D * (mem || 0) * g - .0001, 32 * D)}" stroke="url(#hGb)" stroke-width="18" fill="none" stroke-linecap="round" filter="url(#hGlow)"/><text x="-370" y="-250" fill="#f2c14e" font-size="16" font-family="Mono,monospace" letter-spacing="3" text-anchor="middle">CPU ${cpu != null ? Math.round(cpu * g) + '%' : '–'}</text><text x="370" y="-250" fill="#4fd8e0" font-size="16" font-family="Mono,monospace" letter-spacing="3" text-anchor="middle">MEM ${mem != null ? Math.round(mem * 100 * g) + '%' : '–'}</text>`;
      const lg = Deck.log.slice(0, 5).reverse().map(x => `<div>${esc(new Date(x.t).toTimeString().slice(0, 5))}  ${esc(x.line)}</div>`).join(''); set1('.h-log', lg || '<div>Waiting for you</div>', true);
    }
    if (view === 'spatial') {
      const kv = (k, v, w) => `<span>${k}</span><b>${esc(v)}</b>` + (w == null ? '' : `<div class="bar"><i style="width:${(Math.max(0, Math.min(1, w)) * 100 * g).toFixed(1)}%"></i></div>`);
      set1('.sKv', kv('Processor', cpu != null ? cpu + '%' : '–', cpu != null ? cpu / 100 : null) + kv('Memory', mem != null ? gbs(d.sys.mem) + ' / ' + gbs(d.sys.memAll) + ' GB' : '–', mem) + kv('Disk', d.disk?.all ? gbs(d.disk.free) + ' GB free' : '–', dsk) + kv('Local AI', aiTxt + (d.ai?.size ? ' · ' + d.ai.size : '')), true);
      set1('.sDay', d.next.length ? d.next.slice(0, 4).map(x => `<div><span>${esc(x.title)}</span><small>${esc(hm(new Date(x.at)).replace(/ [AP]M/, ''))}</small></div>`).join('') : '<div><span>Nothing else today</span></div>', true);
      set1('.sDone', d.done.length ? d.done.slice(0, 3).map(x => `<div><span>${esc(x.line)}</span><small>${esc(hm(new Date(x.t)).replace(/ [AP]M/, ''))}</small></div>`).join('') : '<div><span>Nothing yet today</span></div>', true);
      set1('.hello', hello());
    }
    if (view === 'orbit' && sats(d)) requestAnimationFrame(place);
  }
  function hello() { const h = new Date().getHours(); return (h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening') + (set.name ? ', ' + set.name : ''); }
  function summary(d) {
    const n = d.next.length; return (n ? (n === 1 ? 'One thing is' : n + ' things are') + ' coming up today' : 'Nothing else is planned today') + (d.yes ? ', and ' + (d.yes === 1 ? 'one thing waits' : d.yes + ' things wait') + ' for your Yes.' : ', and nothing is waiting for your Yes.');
  }
  // The words under the core: what Sagi is doing, or a short line about the day.
  function words(d) {
    const quiet = view === 'spatial' && st === 'rest', key = view + st + (st === 'rest' ? summary(d) + hello() : '');
    qa('.cue').forEach(e => { e.textContent = { rest: 'Ready', listen: 'Listening', think: 'Thinking', talk: 'Speaking' }[st]; }); if (key === subKey) return; subKey = key; clearInterval(subT);
    const els = sec() ? [...sec().querySelectorAll('.sub')] : [];
    if (quiet) return els.forEach(e => { e.innerHTML = '<span style="color:#c9d3ea">' + esc(summary(d)) + '</span>'; });
    if (st === 'think') return els.forEach(e => { e.innerHTML = '<span class="who">Sagi</span><span class="dots"><i></i><i></i><i></i></span>'; });
    const line = st === 'rest' ? hello() + '. ' + summary(d) : st === 'listen' ? 'I am listening.' : 'Speaking…';
    if (st === 'rest') return els.forEach(e => { e.innerHTML = '<span>' + esc(line) + '</span>'; });
    els.forEach(e => { e.innerHTML = '<span class="who">' + (st === 'listen' ? 'You' : 'Sagi') + '</span>'; }); const w = line.split(' '); let i = 0;
    subT = setInterval(() => { if (i >= w.length) return clearInterval(subT); els.forEach(e => e.insertAdjacentHTML('beforeend', '<span class="w">' + esc(w[i]) + ' </span>')); i++; }, 240);
  }
  function clock() {
    if (!root || root.hidden) return; const d = new Date(), h = d.getHours(), m = String(d.getMinutes()).padStart(2, '0'), s = d.getSeconds(), h12 = h % 12 || 12, ap = h < 12 ? 'AM' : 'PM';
    set1('.clk', h12 + ':' + m + '<small>' + ap + '</small>', true); set1('.clk1', h12 + ':' + m + ' ' + ap); set1('.clkS', String(h).padStart(2, '0') + ':' + m + '<em>:' + String(s).padStart(2, '0') + '</em>', true);
    const ds = d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }); set1('.dte', ds); set1('.dteU', ds.toUpperCase().replace(/,/g, ' ·') + (set.town ? ' · ' + set.town.split(',')[0].toUpperCase() : ''));
    qa('.o-clock .secs i').forEach(e => { e.style.width = (s / 59 * 100).toFixed(1) + '%'; });
  }

  // ---- showing and hiding: a design shows on the home screen, and only there
  function draw() {
    if (!root) return; sync(); if (root.hidden) return;
    const d = Deck.data(); last = d; if (d.sys?.cpu >= 0 && d.sys !== logged) { logged = d.sys; hist.push(d.sys.cpu); if (hist.length > 40) hist.shift(); }
    render(d); words(d);
  }
  function show(v) {
    view = v; root.hidden = false; qa('.view').forEach(s => { s.classList.toggle('on', s.id === 'h-' + v); s.classList.remove('boot'); }); qa('.o-sats .sat').forEach(e => e.classList.remove('shown'));
    grow = 0; growT = performance.now() + 700; subKey = ''; q('.hcore').style.opacity = 0; q('.hspill').style.opacity = 0;
    if (v === 'hud') hudStatic(); render(last = Deck.data()); words(last); clock();
    requestAnimationFrame(() => { place(); void root.offsetWidth; sec().classList.add('boot'); setTimeout(() => { q('.hcore').style.opacity = 1; q('.hspill').style.opacity = 1; }, 150); setTimeout(place, 1400); });
  }
  function hide() { root.hidden = true; view = ''; clearInterval(subT); }
  function sync() {
    const want = pick(), home = !$('welcome').hidden && !skip && !(typeof Lock !== 'undefined' && Lock.on?.());
    if (want !== 'centre' && home) { if (root.hidden || view !== want) show(want); } else if (!root.hidden) hide();
  }
  // Type here, and it goes to Sagi the same way as the box below the chat.
  function ask(text) { text = text.trim(); if (!text) return; $('box').value = text; $('box').dispatchEvent(new Event('input', { bubbles: true })); $('form').requestSubmit(); }
  function frame(now) {
    requestAnimationFrame(frame); if (!root || root.hidden || document.hidden) return;
    const s = { idle: 'rest', listen: 'listen', think: 'think', speak: 'talk' }[document.body.dataset.s || 'idle'] || 'rest';
    if (s !== st) { st = s; root.dataset.s = s; if (last) words(last); setTimeout(place, 60); }
    if (now > growT && grow < 1) { grow = Math.min(1, grow + .03); if (last) render(last); }
    if (view === 'orbit' && O.ok) { if (O.spin && !O.hold) O.ph += TAU / 150 / 60; move(now); }
    if (view === 'hud') bars(now / 1000);
    q('.hspill').style.transform = 'scale(' + (1 + (st === 'talk' ? .08 * Math.abs(Math.sin(now / 110)) : st === 'listen' ? .05 * Math.sin(now / 300) : 0)).toFixed(3) + ')';
  }
  function bars(t) {
    const c = q('.h-voice canvas'); if (!c?.clientWidth) return; const x = c.getContext('2d'), w = c.width = c.clientWidth * 2, h = c.height = c.clientHeight * 2; x.clearRect(0, 0, w, h);
    const n = 32, amp = st === 'talk' ? .35 + .65 * Math.abs(Math.sin(t * 9)) : st === 'listen' ? .45 : st === 'think' ? .18 : .07; x.fillStyle = st === 'listen' ? '#4fd8e0' : st === 'think' ? '#a98bff' : '#f2c14e';
    for (let i = 0; i < n; i++) { const u = i / (n - 1), env = Math.pow(Math.sin(Math.PI * u), .7), v = (.25 + .75 * Math.abs(Math.sin(t * (4 + i % 5) + i * 1.7) * Math.sin(t * 2.3 + i * .6))) * env * amp, bh = Math.max(3, v * h * .9); x.globalAlpha = .35 + .65 * env; x.fillRect(i * (w / n) + 2, h / 2 - bh / 2, w / n - 5, bh); }
    x.globalAlpha = 1;
  }
  function begin() {
    if (root) return; root = document.createElement('div'); root.id = 'homes'; root.hidden = true; root.dataset.s = 'rest'; root.innerHTML = HTML; document.body.append(root);
    root.addEventListener('click', e => {
      const b = e.target.closest('[data-hgo]'); if (b) { e.preventDefault(); if (b.dataset.hgo === 'all') { skip = true; hide(); $('box').focus(); } else $(b.dataset.hgo)?.click(); return; }
      if (e.target.closest('.mic,.hudmic')) $('conv').click();
    });
    root.addEventListener('submit', e => { e.preventDefault(); const i = e.target.querySelector('input.ph'); if (i) { const t = i.value; i.value = ''; ask(t); } });
    root.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.target.closest('input')) { skip = true; hide(); } });
    const tip = q('.htip');
    root.addEventListener('mouseover', e => { const t = e.target.closest('[data-tip]'); if (!t) { tip.style.opacity = 0; return; } tip.textContent = t.dataset.tip; const r = t.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight; let x = Math.min(innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2)), y = r.top - h - 10; if (y < 8) y = r.bottom + 10; if (t.closest('.o-rail')) { x = r.left - w - 12; y = r.top + r.height / 2 - h / 2; } tip.style.left = x + 'px'; tip.style.top = y + 'px'; tip.style.opacity = 1; });
    root.addEventListener('mousemove', e => { if (view !== 'spatial' && view !== 'bento') return; const px = e.clientX / innerWidth * 2 - 1, py = e.clientY / innerHeight * 2 - 1; if (view === 'spatial') { sec().style.setProperty('--px', px.toFixed(3)); sec().style.setProperty('--py', py.toFixed(3)); } else qa('.tile').forEach(t => { const b = t.getBoundingClientRect(); t.style.transform = `rotateY(${((e.clientX - b.left - b.width / 2) / innerWidth * -6).toFixed(2)}deg) rotateX(${((e.clientY - b.top - b.height / 2) / innerHeight * 6).toFixed(2)}deg)`; }); });
    // Back to the home screen (a new chat): the design shows again.
    new MutationObserver(() => { if ($('welcome').hidden) skip = false; sync(); }).observe($('welcome'), { attributes: true, attributeFilter: ['hidden'] });
    addEventListener('resize', () => requestAnimationFrame(place));
    // The words under the core can take one line or three: the ring is measured again whenever its room changes.
    let ro = 0; new ResizeObserver(() => { ro ||= requestAnimationFrame(() => { ro = 0; place(); }); }).observe(q('#h-orbit .o-stage'));
    setInterval(clock, 1000); setInterval(() => { hint = (hint + 1) % HINTS.length; qa('input.ph').forEach(i => { i.placeholder = HINTS[hint]; }); }, 4200); qa('input.ph').forEach(i => { i.placeholder = HINTS[0]; });
    requestAnimationFrame(frame); draw();
  }
  return { begin, draw, LIST, get view() { return view; }, phase: p => { if (O.spin) O.ph = p; move(performance.now()); return { ok: O.ok, spin: O.spin, W: O.W, H: O.H, rx: O.rx, ry: O.ry, r: O.r, sz: O.sz }; } };
})();
Homes.begin();
