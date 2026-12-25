import test from 'node:test';
import assert from 'node:assert/strict';
import { seeded, validOver } from '../js/duo.js';

test('both phones deal the same sequence from one seed', () => {
  const [a, b, c] = [seeded(42), seeded(42), seeded(43)];
  const list = (f) => Array.from({ length: 50 }, f);
  const first = list(a);
  assert.deepEqual(first, list(b));
  assert.notDeepEqual(first, list(c));
  assert.ok(first.every((x) => x >= 0 && x < 1));
});

test('results from the other phone are checked', () => {
  assert.deepEqual(validOver({ n: 2, w: 1, d: 'Fleet sunk' }, 2), { winner: 1, detail: 'Fleet sunk' });
  for (const bad of [{ n: 1, w: 1, d: '' }, { n: 2, w: 2, d: '' }, { n: 2, w: '1', d: '' }, { n: 2, w: 0 }, { n: 2, w: 0, d: 'x'.repeat(121) }]) {
    assert.equal(validOver(bad, 2), null);
  }
});
