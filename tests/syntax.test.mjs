import test from 'node:test';
import assert from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
// Every script of the app must at least be valid JavaScript: one broken quote stops a whole part of Sagi.
test('every app script is valid JavaScript', () => {
  for (const f of readdirSync(new URL('../www/', import.meta.url)).filter(f => f.endsWith('.js'))) {
    const code = readFileSync(new URL('../www/' + f, import.meta.url), 'utf8');
    assert.doesNotThrow(() => new vm.Script(code, { filename: f }), f + ' has a syntax error');
  }
});
