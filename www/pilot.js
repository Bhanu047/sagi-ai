'use strict';
// Sagi Pilot: Sagi works in another app for the owner. She reads its buttons and boxes, then clicks and types, one step
// at a time. A press that sends, buys, pays, deletes or posts first asks the owner Yes. Esc twice stops her at once.
// Windows only for now (UI Automation in act/Pilot.cs).
const Pilot = (() => {
  const { str } = Act.kit;
  const on = !MAC && typeof LINUX !== 'undefined' && !LINUX && !!window.chrome?.webview;
  let used = false;
  const turn = () => String(globalThis.TURN || 0);
  async function call(op, body, sig) {
    const r = await fetch('/act?op=' + op, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, turn: turn() }), signal: sig });
    const t = await r.text(); if (!r.ok) throw Error(t || 'Pilot did not work.'); return JSON.parse(t);
  }
  // Sagi's own window steps aside while she works, and comes back with the answer.
  const away = async () => { if (!used) { used = true; window.chrome?.webview?.postMessage('away'); await new Promise(r => setTimeout(r, 500)); } };
  function done() { if (!used) return; used = false; call('pilot_end', {}).catch(() => { }); window.chrome?.webview?.postMessage('front'); }
  if (on) {
    Act.T.pilot_look = {
      about: 'Sagi Pilot. Read what is in the window of another app: its buttons, boxes, menus and links, numbered. Use it when the owner asks you to do something inside an app or a website that no other tool does, like "fill in this form", "click Next", "add a row in Excel", or says "pilot". Then use pilot_do, one step at a time, and look again after each step to see what changed. Never use it for banking, payments or passwords.',
      args: { app: str('The app or window, like Notepad or Chrome. Leave it empty for the window used before Sagi') },
      async plan(a) { return { quiet: true, doing: 'Looking at the window...', done: 'Looked at the window', run: async (_, sig) => { await away(); const r = await call('pilot_look', { name: String(a.app || '') }, sig); return r.text + '\nUse pilot_do with one of these numbers. Look again after each step.'; } }; }
    };
    Act.T.pilot_do = {
      about: 'Sagi Pilot: one step in the window from pilot_look. click a number; type text into a box (adds to it) or replace its text; press a key; scroll up or down. A step that sends, buys, pays, deletes or posts asks the owner first by itself.',
      args: { number: { type: 'integer', description: 'The number from pilot_look. For key, 0' }, action: { type: 'string', enum: ['click', 'type', 'replace', 'key', 'scroll', 'focus'] }, text: str('For type and replace: the words. For scroll: up or down'), key: { type: 'string', enum: ['enter', 'tab', 'escape', 'backspace', 'up', 'down', 'left', 'right', 'page_up', 'page_down', 'save', 'select_all', 'copy', 'paste', 'undo', 'new_tab', 'find'] } }, must: ['action'],
      async plan(a, x) {
        const k = String(a.action || ''), n = Math.max(0, parseInt(a.number) || 0), text = String(a.text ?? '');
        const step = yes => call('pilot_do', { number: n, kind: k, text: k === 'key' ? String(a.key || text) : text, yes }).then(r => (r.did || 'Done') + '. Look again with pilot_look to see what changed, or say what you did.');
        if (k === 'key' && /^enter$/.test(String(a.key || text))) { // Enter can send a chat or a form
          const w = await call('pilot_what', { number: Math.max(1, n) }).catch(() => null);
          return { ask: 'Press Enter there?', rows: [w && ['In', w.window], ['Note', 'In a chat or a form, Enter can send it.']], yes: 'Yes, press Enter', doing: 'Working...', done: 'Pressed Enter', run: async () => { await away(); return step(true); } };
        }
        if (k === 'click') {
          const w = await call('pilot_what', { number: n });
          if (w.risky) return { ask: 'Press "' + w.name + '"?', rows: [['In', w.window], ['Why I ask', 'This may send, buy, pay, delete or post something.']], yes: 'Yes, press it', doing: 'Working...', done: 'Pressed "' + w.name + '"', run: async () => { await away(); return step(true); } };
        }
        if ((k === 'type' || k === 'replace') && text.length > 5000) throw Error('That is too long to type.');
        return { quiet: true, doing: 'Working...', done: k === 'click' ? 'Clicked' : k === 'type' || k === 'replace' ? 'Typed' : 'Did a step', run: async () => { await away(); try { return await step(false); } catch (e) { if (/^NEEDS_YES/.test(e.message)) throw Error('That press needs the owner\'s Yes. Use pilot_do again and the owner will be asked.'); throw e; } } };
      }
    };
  }
  return { on: () => on, done };
})();
