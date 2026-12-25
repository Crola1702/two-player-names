import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lightReach, museum, rayRect } from '../js/games/thief.js';

const RANGE = 135;

// The array-based version that the allocation-free one replaced, kept as the reference.
function oldRayRect(ox, oy, dx, dy, [x, y, w, h]) {
  let near = 0;
  let far = Infinity;
  for (const [o, d, lo, hi] of [[ox, dx, x, x + w], [oy, dy, y, y + h]]) {
    if (!d) {
      if (o < lo || o > hi) return Infinity;
      continue;
    }
    const a = (lo - o) / d;
    const b = (hi - o) / d;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near <= far ? near : Infinity;
}
function oldRayCircle(ox, oy, dx, dy, c) {
  const x = ox - c.x;
  const y = oy - c.y;
  const b = x * dx + y * dy;
  const k = x * x + y * y - c.r * c.r;
  if (k <= 0) return 0;
  const disc2 = b * b - k;
  return disc2 < 0 || b > 0 ? Infinity : -b - Math.sqrt(disc2);
}
function oldReach(o, angle, walls, smokes) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  return Math.min(RANGE, ...walls.map((w) => oldRayRect(o.x, o.y, dx, dy, w)), ...smokes.map((s) => oldRayCircle(o.x, o.y, dx, dy, s)));
}

let seed = 7;
const rnd = (a, b) => a + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (b - a);

test('guard and thief: the light polygon is the same as before', () => {
  for (const H of [360, 560, 760]) {
    const { walls } = museum(H);
    for (let i = 0; i < 4000; i++) {
      const o = { x: rnd(0, 360), y: rnd(0, H) };
      const smokes = Array.from({ length: i % 3 }, () => ({ x: rnd(0, 360), y: rnd(0, H), r: 34 }));
      const angle = i % 10 ? rnd(-7, 7) : 0;
      assert.equal(lightReach(o, angle, walls, smokes), oldReach(o, angle, walls, smokes), `H=${H} case ${i}`);
    }
  }
});

test('guard and thief: rays along an axis and along wall edges', () => {
  const rect = [10, 20, 30, 40];
  const at = [0, 10, 25, 40, 50, 20, 60, 70];
  for (const ox of at) for (const oy of at) for (const dx of [-1, -0, 0, 1]) for (const dy of [-1, -0, 0, 1]) {
    assert.equal(rayRect(ox, oy, dx, dy, rect), oldRayRect(ox, oy, dx, dy, rect), `${ox},${oy} ${dx},${dy}`);
  }
});
