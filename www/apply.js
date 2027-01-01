'use strict';
// Job applications: where the owner applied, how it is going, and when to follow up.
const Apply = (() => {
  const STATUS = ['Applied', 'Interview', 'Offer', 'Rejected'], two = n => String(n).padStart(2, '0');
  const iso = d => { d = new Date(d); return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()); }, plus = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
  const date = s => new Date(s + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), all = () => set.apps ||= [];
  const status = s => STATUS.find(x => x.toLowerCase() === String(s || '').trim().toLowerCase()) || (/reject|declin|no\b/i.test(s) ? 'Rejected' : /offer/i.test(s) ? 'Offer' : /interview|screen|call/i.test(s) ? 'Interview' : s ? 'Applied' : '');
  // The follow-up is an ordinary reminder at 9 in the morning.
  function remind(a) { const open = a.next && (a.status === 'Applied' || a.status === 'Interview'); More.task('app' + a.id, 'Follow up with ' + a.company + (a.role ? ' about ' + a.role : ''), open ? new Date(a.next + 'T09:00').getTime() : 0); }
  const same = (a, b) => a.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') === b.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  function put(v) {
    let a = all().find(x => same(x.company, v.company) && (!v.role || !x.role || same(x.role, v.role))), made = !a;
    if (made) { a = { id: fid(), company: v.company.slice(0, 100), role: '', date: iso(new Date()), status: 'Applied', next: plus(7), link: '' }; all().push(a); }
    if (v.role) a.role = v.role.slice(0, 120); if (v.link && /^https?:\/\//i.test(v.link)) a.link = v.link.slice(0, 500); if (v.status) a.status = v.status; if (v.date) a.date = v.date; if (v.next != null) a.next = v.next;
    a.updatedAt = Date.now();
    saveSet(); remind(a); return { a, made };
  }
  const words = () => { const l = [...all()].sort((a, b) => b.date.localeCompare(a.date)); return l.length ? l.slice(0, 80).map(a => '- ' + a.company + (a.role ? ', ' + a.role : '') + ': ' + a.status + ', applied ' + a.date + (a.next && /Applied|Interview/.test(a.status) ? ', follow up on ' + a.next : '')).join('\n') : ''; };
  Act.T.job_applications = {
    about: 'The owner\'s list of job applications. Use action "list" to see it, or "save" to add one or change it, for example after "I applied at Google" or "I got an interview at Amazon".',
    args: { action: { type: 'string', enum: ['list', 'save'] }, company: Act.kit.str('For save'), role: Act.kit.str('The job title, if known'), status: { type: 'string', enum: STATUS }, follow_up_days: { type: 'integer', description: 'Remind the owner after this many days' }, link: Act.kit.str('Address of the job post, if given') }, must: ['action'],
    async plan(a) {
      if (a.action !== 'save') return { quiet: true, doing: 'Looking at your applications...', done: 'Looked at your job applications', run: async () => words() || 'The list is empty. The owner can say "I applied at ..." to add one.' };
      const company = Act.kit.need(a.company, 'company'); return { quiet: true, doing: 'Saving...', done: 'Saved in your applications: ' + company, run: async () => { const { a: x, made } = put({ company, role: String(a.role || '').trim(), link: String(a.link || '').trim(), status: status(a.status), next: a.follow_up_days > 0 ? plus(Math.min(365, Math.round(a.follow_up_days))) : null }); return (made ? 'Added: ' : 'Changed: ') + x.company + (x.role ? ', ' + x.role : '') + ', ' + x.status + (x.next && /Applied|Interview/.test(x.status) ? '. Sagi will remind the owner to follow up on ' + x.next : '') + '.'; } };
    }
  };
  function csv() { const q = s => '"' + String(s || '').replace(/^([=+\-@])/, "'$1").replace(/"/g, '""') + '"'; return '\uFEFF' + [['Company', 'Job', 'Applied', 'Status', 'Follow up', 'Link'], ...all().map(a => [a.company, a.role, a.date, a.status, a.next, a.link])].map(r => r.map(q).join(',')).join('\r\n'); }
  function draw2() {
    const l = [...all()].sort((a, b) => (STATUS.indexOf(a.status) > 1) - (STATUS.indexOf(b.status) > 1) || b.date.localeCompare(a.date)), u = $('appList'), n = s => l.filter(a => a.status === s).length; u.textContent = '';
    $('appSum').textContent = l.length ? l.length + (l.length === 1 ? ' application' : ' applications') + STATUS.slice(1).map(s => n(s) ? ', ' + n(s) + ' ' + s.toLowerCase() + (n(s) > 1 && s !== 'Rejected' ? 's' : '') : '').join('') : 'Nothing here yet. Add your first one above, or tell Sagi "I applied at Google".'; $('appSave').hidden = !l.length;
    for (const a of l) {
      const li = el('li'), d = el('div'), t = el('b', '', a.company + (a.role ? ', ' : '')), s = el('select'), f = el('input'), x = el('button', '', 'Delete'), m = el('button', '', 'Write a follow-up'), late = a.next && a.next <= iso(new Date()) && /Applied|Interview/.test(a.status);
      for (const k of STATUS) s.append(new Option(k, k)); s.value = a.status; s.setAttribute('aria-label', 'Status of ' + a.company); s.onchange = () => { a.status = s.value; a.updatedAt = Date.now(); saveSet(); remind(a); draw2(); };
      f.type = 'date'; f.value = a.next || ''; f.setAttribute('aria-label', 'Follow up on'); f.onchange = () => { a.next = f.value; a.updatedAt = Date.now(); saveSet(); remind(a); draw2(); };
      x.onclick = () => { set.apps = all().filter(k => k !== a); saveSet(); More.task('app' + a.id, '', 0); draw2(); toast('Deleted', 'Undo', () => { all().push(a); saveSet(); remind(a); draw2(); }); };
      m.onclick = () => Act.start('Write a short, polite follow-up email for my application' + (a.role ? ' as ' + a.role : '') + ' at ' + a.company + '. I applied on ' + date(a.date) + '. ' + (a.status === 'Interview' ? 'I already had an interview. ' : '') + 'Only write the text, do not send it.', true);
      d.append(t, el('span', '', a.role)); if (a.link) { const k = el('a', '', 'Job post'); k.href = a.link; k.target = '_blank'; k.rel = 'noopener noreferrer'; d.append(' ', k); }
      const r = el('div', 'ar'), w = el('label', late ? 'late' : '', 'Follow up '); w.append(f); r.append(s, w); d.append(el('small', '', 'Applied ' + date(a.date)), r, m, ' ', x); li.append(d); u.append(li);
    }
  }
  function begin() {
    all(); $('jTrack').onclick = () => { $('jobs').close(); draw2(); $('pApps').showModal(); }; $('closeApps').onclick = () => $('pApps').close();
    $('appForm').onsubmit = e => { e.preventDefault(); const c = $('aCo').value.trim(); if (!c) return $('aCo').focus(); put({ company: c, role: $('aRole').value.trim(), link: $('aLink').value.trim() }); $('aCo').value = $('aRole').value = $('aLink').value = ''; draw2(); toast('Saved. Sagi will remind you to follow up in 7 days'); $('aCo').focus(); };
    $('appSave').onclick = () => { const u = URL.createObjectURL(new Blob([csv()], { type: 'text/csv' })), a = el('a'); a.href = u; a.download = 'Job applications ' + iso(new Date()) + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); toast('Saved in your Downloads folder'); };
  }
  return { begin, put, words, csv, status };
})();
