// The arena, "Bunker": point-symmetric around the origin so both spawns are equal. Units are metres, y is up.
export const HX = 18;
export const HZ = 13;

const box = (x0, x1, z0, z1, y0, y1, kind) => ({ x0, x1, z0, z1, y0, y1, kind });
/** A wedge whose top goes from h0 at x0 to h1 at x1. */
const ramp = (x0, x1, z0, z1, h0, h1) => ({ x0, x1, z0, z1, y0: 0, y1: Math.max(h0, h1), h0, h1, kind: 'ramp' });
const mirror = (s) => (s.h0 === undefined
  ? box(-s.x1, -s.x0, -s.z1, -s.z0, s.y0, s.y1, s.kind)
  : ramp(-s.x1, -s.x0, -s.z1, -s.z0, s.h1, s.h0));

const HALF = [
  // North catwalk, its ramp and the landing between them.
  box(-12, 12, -13, -9.5, 2.7, 3, 'deck'),
  ramp(-12, -6, -9.5, -7, 0, 3),
  box(-6, -3.5, -9.5, -7, 2.7, 3, 'deck'),
  // Corridor walls.
  box(-10, -9.4, -4, 4, 0, 2.7, 'wall'),
  box(-15, -10, 3.4, 4, 0, 2.7, 'wall'),
  box(-4.6, -3.2, -1.1, 1.1, 0, 2.7, 'wall'),
  // Low cover.
  box(-6.6, -3, 3.6, 4.2, 0, 1.1, 'crate'),
  box(-5.6, -4.4, -3.6, -2.4, 0, 1.1, 'crate'),
  box(-14.6, -13.4, -7.4, -6.2, 0, 1.1, 'crate'),
  box(-7.6, -6.4, 10.2, 11.4, 0, 1.1, 'crate'),
  box(6.4, 7.6, -13, -11.8, 3, 4, 'crate'),
  // Bridge pillars.
  box(-1.8, -1.2, -5.3, -4.7, 0, 2.7, 'wall'),
  box(1.2, 1.8, -5.3, -4.7, 0, 2.7, 'wall'),
];

export const SOLIDS = [
  box(-HX - 1, HX + 1, -HZ - 1, HZ + 1, -1, 0, 'floor'),
  box(-HX - 1, -HX, -HZ - 1, HZ + 1, 0, 5, 'outer'),
  box(HX, HX + 1, -HZ - 1, HZ + 1, 0, 5, 'outer'),
  box(-HX, HX, -HZ - 1, -HZ, 0, 5, 'outer'),
  box(-HX, HX, HZ, HZ + 1, 0, 5, 'outer'),
  box(-1.8, 1.8, -9.5, 9.5, 2.7, 3, 'deck'), // the bridge is its own mirror image
  ...HALF, ...HALF.map(mirror),
];

const both = ([x, y, z]) => [[x, y, z], [-x, y, -z]];
export const SPAWNS = [[-16, 0, -11], [-16, 0, 9], [-12.5, 0, 0]].flatMap(both);

/** kind: what it gives. wait: seconds before it comes back. */
export const ITEMS = [
  { kind: 'rifle', pos: [0, 3, 0], wait: 15 },
  { kind: 'armor', pos: [0, 0, 0], wait: 25 },
  ...[['shotgun', [-12, 0, 6.5], 15], ['health', [-7.5, 0, 0], 15], ['ammo', [-8, 3, -11.5], 12], ['ammo', [-3, 0, 11], 12]]
    .flatMap(([kind, pos, wait]) => both(pos).map((p) => ({ kind, pos: p, wait }))),
];
