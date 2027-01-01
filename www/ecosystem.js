'use strict';
// The Sagi Ecosystem hub: Link (apps and devices), Skills, Connectors, Sync and Automations.
// Every part keeps Sagi's rules: it runs on this computer, and anything that changes something asks the owner first.
const Ecosystem = (() => {
  const $id = id => typeof document !== 'undefined' ? document.getElementById(id) : null;
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const say = t => { try { if (typeof toast === 'function') toast(t); } catch { } };
  const ALL_TABS = ['link', 'skills', 'connectors', 'sync', 'automations'];
  const WIN = (() => { try { return typeof OS !== 'undefined' && OS && OS.name === 'Windows'; } catch { return false; } })();
  // Windows has no Link route, connector proxy or sync file ops in its helper yet. Keep what works there.
  const TABS = WIN ? ['skills', 'automations'] : ALL_TABS.slice();
  const isBusy = () => {
    try {
      if (typeof job !== 'undefined' && job) return true;
      if (typeof conv !== 'undefined' && conv) return true;
      if (typeof rec !== 'undefined' && rec) return true;
      if (typeof pend !== 'undefined' && pend && pend.length) return true;
      if (typeof Meeting !== 'undefined' && Meeting && Meeting.on) return true;
      if (typeof Automate !== 'undefined' && Automate && typeof Automate.busy === 'function' && Automate.busy()) return true;
    } catch { }
    return false;
  };
  let tab = WIN ? 'skills' : 'link', link = { ok: null, data: null, msg: '' }, pollTimer = 0, heartTimer = 0, pollBusy = false, linkAt = 0, linkSig = '', inited = false;

  async function call(op, body, signal) {
    if (typeof Act === 'undefined' || !Act.kit || typeof Act.kit.call !== 'function') throw Error("Sagi's helper is not running.");
    return (await Act.kit.call(op, body || {}, signal)).json();
  }
  const helperOff = e => /helper is not running|not installed yet|failed to fetch|networkerror|unsupported method|does not know how to do that|<!doctype|<html/i.test(String(e && e.message || e || ''));

  // ---- Link: apps and devices use Sagi through one small local API
  async function linkStatus() {
    try {
      const d = await call('link_status');
      link = { ok: true, data: d || {}, msg: '' };
    } catch (e) {
      if (helperOff(e)) link = { ok: false, data: null, msg: '' };
      else link = { ok: true, data: link.data || {}, msg: String(e && e.message || e || 'Sagi Link did not answer.') };
    }
    linkAt = Date.now();
    return link;
  }
  async function linkAct(fn, okText) {
    try {
      const r = await fn();
      if (okText) say(okText);
      if (r && r.ok === false) say(r.error || r.reason || 'That did not work.');
    } catch (e) {
      say(String(e && e.message || e || 'That did not work.'));
    }
    await linkStatus();
    if (tab === 'link') renderLink();
  }

  // One waiting job from another app. Sagi answers it here, then sends the answer back to the helper.
  async function handleJob(job, reply) {
    const back = reply || ((id, body) => call('link_reply', { id, ...body }));
    if (!job || !job.id) return false;
    try {
      if (job.type === 'remember') {
        if (typeof Core === 'undefined' || !Core.memory) throw Error('Sagi Core is not ready.');
        const r = Core.memory.add(String(job.text || '').slice(0, 400));
        if (!r.ok) throw Error(r.reason || 'That note was not saved.');
        await back(job.id, { reply: r.same ? 'Sagi already remembers that.' : 'Remembered.' });
        return true;
      }
      if (job.type === 'ask') {
        if (typeof Core === 'undefined' || typeof Core.chat !== 'function') throw Error('Sagi Core is not ready.');
        if (Core.state && Core.state.online === false) throw Error('The local AI is off. Open Ollama, then try again.');
        let sys = '';
        try { if (typeof system === 'function') sys = String(await system() || ''); } catch { }
        if (!sys) {
          sys = 'You are Sagi, a private AI assistant on the owner\'s computer. Answer in simple, clear words. Reply in the language of the message. If you do not know, say so.';
          try { const p = Core.memory.prompt(); if (p) sys += '\n\n' + p; } catch { }
        }
        sys += '\n\nFor this request you have no tools. Answer in words only.';
        const answer = String(await Core.chat([
          { role: 'system', content: sys },
          { role: 'user', content: String(job.text || '').slice(0, 2000) }
        ], { task: 'chat', options: { temperature: 0.3 } }) || '').trim();
        if (!answer) throw Error('Sagi did not give an answer.');
        await back(job.id, { reply: answer.slice(0, 4000) });
        return true;
      }
      if (job.type === 'automate') {
        if (typeof Automate === 'undefined' || !Automate) throw Error('Automations are not ready.');
        const want = String(job.text || '').trim();
        const rule = Automate.rules().find(r => r && (r.id === want || String(r.name || '').toLowerCase() === want.toLowerCase()));
        if (!rule) throw Error('There is no automation with that name or id.');
        if (rule.enabled === false) throw Error('That automation is turned off.');
        const before = { lastDay: rule.lastDay, lastAt: rule.lastAt, lastStart: rule.lastStart };
        const res = await Automate.run(rule);
        rule.lastDay = before.lastDay; rule.lastAt = before.lastAt; rule.lastStart = before.lastStart;
        try { if (typeof saveSet === 'function') saveSet(); } catch { }
        if (!res || !res.ok) throw Error((res && res.error) || 'That automation did not finish.');
        await back(job.id, { reply: String(res.text || 'Done.').slice(0, 8000) });
        return true;
      }
      await back(job.id, { error: 'This kind of request is not supported.' });
    } catch (e) {
      const why = typeof Core !== 'undefined' && Core.describe ? Core.describe(e) : String(e && e.message || e || 'That did not work.');
      try { await back(job.id, { error: String(why).slice(0, 500) }); } catch { }
    }
    return false;
  }
  const linkSnap = () => { const d = link.data || {}; return JSON.stringify([d.pending || [], d.apps || [], d.jobs || []]); };
  function refreshLink() {
    const d = $id('eco');
    if (!d || !d.open || tab !== 'link' || !link.ok || pollBusy || isBusy() || Date.now() - linkAt < 4000) return;
    linkStatus().then(() => {
      if (tab !== 'link' || !$id('eco') || !$id('eco').open || pollBusy || !link.ok) return;
      const sig = linkSnap();
      if (sig === linkSig) return;
      linkSig = sig; renderLink();
    });
  }
  async function pollNow() {
    if (pollBusy || !link.ok || typeof Act === 'undefined' || !Act.kit || typeof Act.kit.call !== 'function') return [];
    if (isBusy()) return [];
    pollBusy = true;
    const done = [];
    try {
      const d = await call('link_poll');
      for (const job of (d && d.jobs || [])) { await handleJob(job); done.push(job.id); }
      if (done.length && tab === 'link' && $id('eco') && $id('eco').open) { await linkStatus(); renderLink(); }
    } catch (e) {
      if (helperOff(e)) link = { ok: false, data: null, msg: '' };
    } finally { pollBusy = false; }
    return done;
  }
  async function heartbeat() {
    if (!link.ok || typeof Act === 'undefined' || !Act.kit || typeof Act.kit.call !== 'function') return;
    try {
      let online = false, model = 'sagi', name = '';
      try { online = typeof Core !== 'undefined' && Core.state && Core.state.online === true; model = (typeof set !== 'undefined' && set.model) || 'sagi'; name = (typeof set !== 'undefined' && set.name) || ''; } catch { }
      await call('link_heartbeat', { online, model, name });
    } catch (e) { if (helperOff(e)) link = { ok: false, data: null, msg: '' }; }
  }

  // ---- the Link tab
  function renderLink() {
    const root = $id('ecoLink'); if (!root) return;
    root.textContent = '';
    const wrap = mk('div', 'eco-panel');
    if (link.ok === false) {
      wrap.append(mk('p', 'hint', "Sagi Link needs Sagi's desktop helper. It works in the Sagi app on a Mac or Linux computer. In the browser preview, Skills, Sync files and Automations still work."));
      wrap.append(mk('p', 'hint', 'Other apps can then ask Sagi questions, add a memory, or send a notice. The owner turns Link on and approves each app first.'));
      const ex = mk('pre', 'eco-code', "const sagi = await SagiSDK.pair('My app', ['read', 'ask']);\nconst answer = await sagi.ask('Summarize what is on my calendar today.');");
      wrap.append(ex);
      const b = mk('button', 'quiet', 'Check for the helper again'); b.type = 'button';
      b.onclick = async () => { await linkStatus(); if (link.ok) await heartbeat(); renderLink(); };
      const bar = mk('div', 'bk'); bar.append(b); wrap.append(bar);
      root.append(wrap); return;
    }
    if (link.ok === null || !link.data) {
      wrap.append(mk('p', 'hint', 'Looking for Sagi Link...'));
      root.append(wrap); return;
    }
    const d = link.data, year = t => { try { return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); } catch { return ''; } };
    wrap.append(mk('p', 'hint', 'Sagi Link lets other apps on this computer and your devices ask Sagi for help. The API stays on this computer. You choose if it is on, and you approve each app and what it may do.'));
    if (link.msg) wrap.append(mk('p', 'err', link.msg));

    const onRow = mk('label', 'sw eco-sw');
    onRow.append(mk('span', '', 'Allow apps to connect'));
    const chk = document.createElement('input'); chk.type = 'checkbox'; chk.checked = !!d.enabled; chk.setAttribute('aria-label', 'Allow apps to connect');
    chk.onchange = () => linkAct(() => call('link_toggle', { on: chk.checked }), chk.checked ? 'Sagi Link is on.' : 'Sagi Link is off.');
    onRow.append(chk);
    wrap.append(onRow);

    const kv = mk('div', 'eco-kv');
    kv.append(mk('span', '', 'API address'), mk('code', '', String(d.pairUrl || 'http://localhost:8765/link/v1')));
    kv.append(mk('span', '', 'State'), mk('b', '', d.enabled ? 'On' : 'Off'));
    wrap.append(kv);

    wrap.append(mk('h3', 'eco-sub', 'Apps waiting for your Yes'));
    const pending = d.pending || [];
    if (!pending.length) wrap.append(mk('p', 'hint', 'None right now. When an app asks to connect, its code shows here.'));
    for (const p of pending) {
      const card = mk('div', 'eco-row linkPair');
      const main = mk('div', 'eco-main');
      main.append(mk('b', '', p.name || 'An app'));
      main.append(mk('small', 'eco-meta', 'Wants: ' + (p.scopes || ['read']).join(', ') + ' · code ' + (p.code || '')));
      const acts = mk('div', 'eco-actions');
      const ok = mk('button', '', 'Approve'); ok.type = 'button';
      ok.onclick = () => linkAct(() => call('link_approve', { code: p.code, id: p.id }), (p.name || 'The app') + ' can now use Sagi.');
      const no = mk('button', 'quiet', 'Deny'); no.type = 'button';
      no.onclick = () => linkAct(() => call('link_deny', { code: p.code, id: p.id }), 'App denied.');
      acts.append(ok, no); card.append(main, acts); wrap.append(card);
    }

    wrap.append(mk('h3', 'eco-sub', 'Connected apps'));
    const apps = d.apps || [];
    if (!apps.length) wrap.append(mk('p', 'hint', 'No apps yet. Pair one with SagiSDK.pair(name, scopes).'));
    for (const a of apps) {
      const card = mk('div', 'eco-row');
      const main = mk('div', 'eco-main');
      main.append(mk('b', '', a.name || a.id));
      main.append(mk('small', 'eco-meta', (a.scopes || []).join(', ') + (a.createdAt ? ' · added ' + year(a.createdAt) : '') + (a.lastUsed ? ' · last used ' + year(a.lastUsed) : '')));
      const acts = mk('div', 'eco-actions');
      const rev = mk('button', 'quiet', 'Revoke'); rev.type = 'button';
      rev.onclick = () => linkAct(() => call('link_revoke', { id: a.id }), (a.name || 'The app') + ' was removed.');
      acts.append(rev); card.append(main, acts); wrap.append(card);
    }

    const jobs = [...(d.jobs || [])].sort((a, b) => (+b.at || 0) - (+a.at || 0)).slice(0, 5);
    if (jobs.length) {
      wrap.append(mk('h3', 'eco-sub', 'Recent requests'));
      for (const j of jobs) {
        const row = mk('div', 'eco-row linkJob');
        const main = mk('div', 'eco-main');
        main.append(mk('b', '', (j.app || 'App') + ' · ' + j.type));
        main.append(mk('small', 'eco-meta', String(j.text || '').slice(0, 120)));
        if (j.reply) main.append(mk('small', 'eco-meta', 'Answer: ' + String(j.reply).slice(0, 160)));
        const st = j.state === 'done' ? 'Answered' : j.state === 'error' ? 'Failed' : j.state === 'taken' ? 'Working' : 'Waiting';
        row.append(main, mk('span', 'eco-tag', st)); wrap.append(row);
      }
    }

    wrap.append(mk('h3', 'eco-sub', 'Use it in another app'));
    wrap.append(mk('p', 'hint', 'Load the small SDK from Sagi at /sagi-sdk.js, or copy it from the Sagi folder. The app shows the code to you, and you press Approve here.'));
    wrap.append(mk('pre', 'eco-code', "const sagi = await SagiSDK.pair('My app', ['read', 'ask', 'remember', 'notify', 'automate']);\nconst answer = await sagi.ask('Summarize what is on my calendar today.');\nawait sagi.remember('I prefer short answers.');\nawait sagi.notify('Your files are ready.');\nawait sagi.runAutomation('Morning plan');"));
    wrap.append(mk('p', 'hint eco-note', 'Scopes: read (status only), ask (questions to Sagi), remember (add a memory note), notify (a desktop notice), automate (run one of your saved automations by name or id). Tokens stay on this computer and you can revoke any app here.'));
    root.append(wrap);
    linkSig = linkSnap();
  }

  // ---- tabs and window
  function panelFor(t) {
    if (t === 'skills') return $id('ecoTabSkills');
    if (t === 'connectors') return $id('ecoTabConnectors');
    if (t === 'sync') return $id('ecoTabSync');
    if (t === 'automations') return $id('ecoTabAutomations');
    return null;
  }
  function showTab(t, force) {
    if (!TABS.includes(t)) t = TABS[0] || 'skills';
    tab = t;
    document.querySelectorAll('#ecoTabs button').forEach(b => { const on = b.dataset.ecotab === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    for (const k of ALL_TABS) { const sec = k === 'link' ? $id('ecoLink') : panelFor(k); if (sec) sec.hidden = k !== t; }
    if (!WIN && t === 'link') renderLink();
    else if (t === 'skills' && typeof Skills !== 'undefined') Skills.panel($id('ecoTabSkills'));
    else if (t === 'connectors' && typeof Connectors !== 'undefined') Connectors.panel($id('ecoTabConnectors'));
    else if (t === 'sync' && typeof Sync !== 'undefined') Sync.panel($id('ecoTabSync'));
    else if (t === 'automations' && typeof Automate !== 'undefined') Automate.panel($id('ecoTabAutomations'));
    if (typeof Connectors !== 'undefined' && typeof Connectors.closePanel === 'function' && t !== 'connectors') { try { Connectors.closePanel(); } catch { } }
  }
  function render() { if (!WIN && tab === 'link') renderLink(); else showTab(tab, true); }
  async function open(t) {
    const d = $id('eco'); if (!d) return;
    document.body.classList.remove('nav');
    if (!d.open) d.showModal();
    if (!WIN) await linkStatus();
    showTab(t || tab || TABS[0], true);
    if (!WIN && !heartTimer && link.ok) { heartbeat(); heartTimer = setInterval(heartbeat, 20000); }
  }
  function close() { const d = $id('eco'); if (d && d.open) d.close(); }

  function begin() {
    if (inited) return;
    inited = true;
    const on = $id('openEco'); if (on) on.onclick = () => open();
    const x = $id('closeEco'); if (x) x.onclick = close;
    if (WIN) {
      document.querySelectorAll('#ecoTabs button').forEach(b => {
        if (!TABS.includes(b.dataset.ecotab)) { b.hidden = true; b.disabled = true; }
        else b.onclick = () => showTab(b.dataset.ecotab, true);
      });
      const tabsEl = $id('ecoTabs');
      if (tabsEl && tabsEl.parentNode) tabsEl.parentNode.insertBefore(mk('p', 'hint eco-win-note', 'On Windows, Skills and Automations work here. Sagi Link, Connectors and Sync need the Sagi app on a Mac or Linux computer.'), tabsEl);
    } else {
      document.querySelectorAll('#ecoTabs button').forEach(b => { b.onclick = () => showTab(b.dataset.ecotab, true); });
    }
    try { if (typeof Skills !== 'undefined') Skills.begin(); } catch (e) { try { Diag.note && Diag.note('skills', e); } catch { } }
    if (!WIN) {
      try { if (typeof Connectors !== 'undefined') Connectors.begin(); } catch (e) { try { Diag.note && Diag.note('connectors', e); } catch { } }
      try { if (typeof Sync !== 'undefined') { Sync.begin(); Sync.after = () => { try { if (typeof Skills !== 'undefined') Skills.registerAll(); } catch { } try { if (typeof Connectors !== 'undefined') Connectors.reload(); } catch { } try { if (typeof draw === 'function') draw(); } catch { } try { if (typeof list === 'function') list(); } catch { } try { if (typeof Track !== 'undefined' && Track.dash) Track.dash(); } catch { } }; } } catch (e) { try { Diag.note && Diag.note('sync', e); } catch { } }
    }
    try { if (typeof Automate !== 'undefined') Automate.begin(); } catch (e) { try { Diag.note && Diag.note('automations', e); } catch { } }
    if (!WIN) {
      linkStatus().then(() => { if (link.ok) { heartbeat(); if (!heartTimer) heartTimer = setInterval(heartbeat, 20000); } });
      if (!pollTimer) pollTimer = setInterval(() => { pollNow(); refreshLink(); }, 2500);
    }
  }
  return { begin, open, close, render, showTab: t => showTab(t, true), pollNow, heartbeat, linkStatus, handleJob, get tab() { return tab; }, get link() { return link; }, get timer() { return pollTimer; }, PANELS: TABS.slice() };
})();
