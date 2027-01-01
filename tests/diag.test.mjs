import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const code = fs.readFileSync(new URL('../www/diag.js', import.meta.url), 'utf8');
function load() {
  const store = new Map(), handlers = {};
  const box = {
    console: { error() {} }, Date, localStorage: { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    addEventListener: (n, f) => { handlers[n] = f; }
  };
  vm.createContext(box);
  vm.runInContext(code + '\nglobalThis.Diag = Diag;', box);
  return { box, Diag: box.Diag, handlers, store };
}
test('diagnostics keep recent errors, without repeats, and make a report', () => {
  const { Diag, handlers, box } = load();
  Diag.install();
  handlers.error({ message: 'Something broke' });
  handlers.error({ message: 'Something broke' });
  handlers.unhandledrejection({ reason: { message: 'Promise broke' } });
  box.console.error('A console error', { message: 'second' });
  assert.deepEqual(Array.from(Diag.errors(), x => x.m), ['Something broke', 'Promise broke', 'A console error second']);
  const t = Diag.text({ Version: '1.22', System: 'Linux' });
  assert.match(t, /^Sagi diagnostics\nVersion: 1\.22\nSystem: Linux\nErrors \(3\):/);
  assert.match(t, /\[error\] Something broke/);
  Diag.clear();
  assert.equal(Diag.errors().length, 0);
  assert.match(Diag.text({}), /Errors \(0\): none/);
});
test('diagnostics keep only the newest lines', () => {
  const { Diag } = load();
  for (let i = 0; i < 60; i++) Diag.note('app', 'error ' + i);
  assert.equal(Diag.errors().length, Diag.MAX);
  assert.equal(Diag.errors()[0].m, 'error ' + (60 - Diag.MAX));
});
