'use strict';
// Automatic backups: once a day, and when Sagi starts. The last 7 stay in Sagi's own folder, on this computer.
const Backup = (() => {
  let busy = false;
  const day = () => new Date().toLocaleDateString('en-CA');
  const note = t => { const e = $('bkNote'); if (e) e.textContent = t; };
  const when = ms => new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const payload = () => backupText();
  async function run(force) {
    if (busy || set.autoBackup === false) return;
    if (!force && set.bkDay === day()) return;
    busy = true;
    try {
      const r = await Act.kit.call('backup', { data: payload() });
      if (!r.ok) throw Error(await r.text() || 'no answer');
      const j = await r.json();
      set.bkDay = day(); set.bkAt = j.time || Date.now(); saveSet();
      note('Last automatic backup: ' + when(set.bkAt) + '.');
    } catch (e) { note('Automatic backup did not run. ' + (e.message || '')); }
    finally { busy = false; }
  }
  async function restoreLatest() {
    try {
      const r = await Act.kit.call('backuplist', {});
      if (!r.ok) throw Error(await r.text() || 'no answer');
      const list = await r.json();
      if (!Array.isArray(list) || !list.length) return toast('There is no automatic backup yet.');
      const got = await Act.kit.call('backupread', { name: list[0].name });
      if (!got.ok) throw Error(await got.text() || 'no answer');
      const d = await got.json();
      await restoreFromFile({ target: { files: [new File([JSON.stringify(d)], 'backup.json', { type: 'application/json' })], value: '' } });
    } catch (e) { toast(e.message || 'Could not restore the automatic backup'); }
  }
  function begin() {
    const c = $('autoBk'); if (!c) return;
    c.checked = set.autoBackup !== false;
    c.onchange = () => { set.autoBackup = c.checked; saveSet(); if (c.checked) run(true); else note('Automatic backup is off.'); };
    $('loadBk').onclick = restoreLatest;
    if (set.bkAt) note('Last automatic backup: ' + when(set.bkAt) + '.');
    run(false); setInterval(() => run(false), 36e5);
  }
  return { begin, run, restoreLatest };
})();
