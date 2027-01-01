'use strict';
// Sagi Projects: local workspaces that keep one topic together. Each project has a name,
// standing instructions and its own chats. Nothing leaves this computer unless Sync is on.
const Projects = (() => {
  const settings = () => { try { return typeof set !== 'undefined' ? set : null; } catch { return null; } };
  const persist = () => { try { if (typeof saveSet === 'function') saveSet(); } catch { } };
  const say = (t, act, fn) => { try { if (typeof toast === 'function') toast(t, act, fn); } catch { } };
  const uid = () => 'pj_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  let editing = '';

  function all() {
    const s = settings();
    if (!s) return [];
    if (!Array.isArray(s.projects)) s.projects = [];
    for (let i = s.projects.length - 1; i >= 0; i--) {
      const p = s.projects[i];
      if (!p || typeof p !== 'object' || typeof p.id !== 'string') s.projects.splice(i, 1);
    }
    return s.projects;
  }
  function find(id) {
    const want = String(id || '');
    if (!want) return null;
    return all().find(p => p.id === want) || null;
  }
  function validate(raw) {
    if (!raw || typeof raw !== 'object') throw Error('Write the project first.');
    const name = String(raw.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name) throw Error('Give the project a name.');
    const instructions = String(raw.instructions ?? '').replace(/\r\n/g, '\n').trim().slice(0, 4000);
    return { name, instructions, updatedAt: Date.now() };
  }
  function add(raw) {
    const p = validate(raw);
    p.id = uid();
    all().push(p);
    persist();
    return p;
  }
  function update(id, raw) {
    const p = find(id);
    if (!p) throw Error('That project is not here any more.');
    Object.assign(p, validate(raw));
    persist();
    return p;
  }
  function remove(id) {
    const list = all(), i = list.findIndex(p => p.id === id);
    if (i < 0) return false;
    list.splice(i, 1);
    persist();
    return true;
  }
  function promptFor(chat) {
    const proj = chat && chat.project ? find(chat.project) : null;
    if (!proj) return '';
    let out = 'Project: ' + proj.name + '.';
    if (proj.instructions) out += '\nStanding instructions for this project. Follow them in this chat:\n' + proj.instructions;
    return out;
  }
  function textOf(chat) {
    if (!chat || !Array.isArray(chat.m)) return '';
    const proj = chat.project ? find(chat.project) : null;
    const out = ['# ' + (chat.title || 'Sagi chat'), ''];
    out.push('Saved: ' + new Date(chat.t || Date.now()).toLocaleString());
    if (proj) {
      out.push('Project: ' + proj.name);
      if (proj.instructions) out.push('Project instructions: ' + proj.instructions.replace(/\s+/g, ' ').slice(0, 500));
    }
    out.push('');
    for (const m of chat.m) {
      if (!m || (typeof m.c !== 'string' && !m.err)) continue;
      out.push(m.r === 'user' ? '## You' : '## Sagi');
      if (Array.isArray(m.f) && m.f.length) out.push('Files: ' + m.f.map(f => f && f.name || 'File').join(', '));
      out.push('');
      out.push(String(m.err ? 'Error: ' + m.err : m.c).trim());
      out.push('');
    }
    return out.join('\n').trim() + '\n';
  }
  function start(id) {
    const p = find(id);
    if (!p) throw Error('That project is not here any more.');
    const d = document.getElementById('projects');
    if (d && d.open) d.close();
    if (typeof fresh === 'function') fresh();
    try { globalThis.PROJECT_DRAFT = p.id; } catch { }
    if (typeof draw === 'function') draw();
    say('New chat in ' + p.name + '.');
  }
  function bar() {
    const wrap = document.getElementById('projBar');
    if (!wrap) return;
    let proj = null;
    if (typeof cur !== 'undefined' && cur) {
      if (cur.project) proj = find(cur.project);
    } else {
      try { proj = globalThis.PROJECT_DRAFT ? find(globalThis.PROJECT_DRAFT) : null; } catch { proj = null; }
    }
    const name = document.getElementById('projName');
    if (name) name.textContent = proj ? proj.name : '';
    wrap.hidden = !proj;
  }
  function leave() {
    if (typeof cur !== 'undefined' && cur && cur.project) {
      delete cur.project;
      if (Array.isArray(cur.m) && cur.m.length && typeof saveChat === 'function') saveChat(cur);
      say('This chat left the project.');
    }
    try { globalThis.PROJECT_DRAFT = ''; } catch { }
    if (typeof draw === 'function') draw();
  }
  function exportChat() {
    if (typeof cur === 'undefined' || !cur || !Array.isArray(cur.m) || !cur.m.length) {
      say('Open a chat first.');
      return false;
    }
    const text = textOf(cur);
    const base = String(cur.title || 'sagi-chat').replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'sagi-chat';
    try {
      const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = base + '.md';
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch { } }, 1000);
      say('Chat saved as ' + base + '.md');
      return true;
    } catch (e) {
      say('Sagi could not save this chat.');
      return false;
    }
  }
  function editor() {
    return {
      form: document.getElementById('projectForm'),
      title: document.getElementById('projectFormT'),
      name: document.getElementById('projectName'),
      note: document.getElementById('projectNote'),
      save: document.getElementById('projectSave'),
      cancel: document.getElementById('projectCancel'),
      err: document.getElementById('projectErr')
    };
  }
  function resetForm() {
    editing = '';
    const e = editor(); if (!e.form) return;
    e.form.reset(); e.title.textContent = 'New project'; e.save.textContent = 'Add project';
    e.cancel.hidden = true; e.err.textContent = '';
  }
  function fillForm(p) {
    const e = editor(); if (!e.form || !p) return;
    e.name.value = p.name || ''; e.note.value = p.instructions || '';
    e.title.textContent = 'Edit project'; e.save.textContent = 'Save changes';
    e.cancel.hidden = false; e.err.textContent = '';
    e.name.focus();
  }
  function render() {
    const root = document.getElementById('projectList'); if (!root) return;
    root.textContent = '';
    const list = all();
    if (!list.length) {
      const li = document.createElement('li');
      li.className = 'proj-empty';
      li.textContent = 'No projects yet. Make one below, for example Work, Studies or Home papers.';
      root.append(li); return;
    }
    const chatCount = id => {
      try { return typeof chats === 'function' ? chats().filter(c => c && c.project === id).length : 0; } catch { return 0; }
    };
    for (const p of list) {
      const li = document.createElement('li');
      const row = document.createElement('div'); row.className = 'proj-item';
      const main = document.createElement('div'); main.className = 'proj-main';
      const b = document.createElement('b'); b.textContent = p.name;
      const n = chatCount(p.id);
      const count = document.createElement('small'); count.textContent = n + (n === 1 ? ' chat' : ' chats');
      main.append(b, count);
      if (p.instructions) {
        const note = document.createElement('small'); note.className = 'proj-note';
        note.textContent = p.instructions.replace(/\s+/g, ' ').slice(0, 140) + (p.instructions.length > 140 ? '...' : '');
        main.append(note);
      }
      const acts = document.createElement('div'); acts.className = 'proj-actions';
      const go = document.createElement('button'); go.type = 'button'; go.textContent = 'New chat';
      go.onclick = () => { try { start(p.id); } catch (err) { say(err.message || 'That did not work.'); } };
      const ed = document.createElement('button'); ed.type = 'button'; ed.className = 'quiet'; ed.textContent = 'Edit';
      ed.onclick = () => { editing = p.id; fillForm(p); };
      const del = document.createElement('button'); del.type = 'button'; del.className = 'quiet'; del.textContent = 'Delete';
      del.onclick = () => {
        const idx = all().indexOf(p), copy = { ...p };
        remove(p.id);
        if (editing === p.id) resetForm();
        render();
        if (typeof draw === 'function') draw();
        say('Deleted ' + copy.name, 'Undo', () => {
          const s = settings();
          if (!s) return;
          if (!Array.isArray(s.projects)) s.projects = [];
          s.projects.splice(Math.min(idx, s.projects.length), 0, copy);
          persist(); render();
          if (typeof draw === 'function') draw();
        });
      };
      acts.append(go, ed, del);
      row.append(main, acts); li.append(row); root.append(li);
    }
  }
  function openDialog() {
    resetForm();
    const d = document.getElementById('projects'); if (!d) return;
    try { document.body.classList.remove('nav'); } catch { }
    render();
    if (!d.open) d.showModal();
  }
  function begin() {
    const s = settings();
    if (s && !Array.isArray(s.projects)) s.projects = [];
    const open = document.getElementById('openProjects');
    if (open) open.onclick = openDialog;
    const close = document.getElementById('closeProjects');
    if (close) close.onclick = () => { const d = document.getElementById('projects'); if (d && d.open) d.close(); };
    const cancel = document.getElementById('projectCancel');
    if (cancel) cancel.onclick = () => { resetForm(); render(); };
    const form = document.getElementById('projectForm');
    if (form) form.onsubmit = e => {
      e.preventDefault();
      const ed = editor();
      const raw = { name: ed.name ? ed.name.value : '', instructions: ed.note ? ed.note.value : '' };
      try {
        const p = editing ? update(editing, raw) : add(raw);
        say((editing ? 'Saved ' : 'Added ') + p.name + '.');
        resetForm(); render();
      } catch (err) {
        if (ed.err) ed.err.textContent = err.message || 'That did not work.';
      }
    };
    const leaveBtn = document.getElementById('projLeave');
    if (leaveBtn) leaveBtn.onclick = leave;
    const exportBtn = document.getElementById('chatExport');
    if (exportBtn) exportBtn.onclick = () => {
      const tp = document.getElementById('toolPop'); if (tp) tp.hidden = true;
      exportChat();
    };
    bar();
  }
  return { all, find, validate, add, update, remove, promptFor, textOf, start, bar, leave, exportChat, open: openDialog, begin };
})();
