// The one circuit, sampled every metre. Lateral offsets are positive to the right of the way round.
const POINTS = [ // x, z, height
  [-45, 72, 0], [15, 72, 0], [68, 70, 0], [100, 48, 0], [98, 12, 2], [68, -6, 5], [72, -38, 7],
  [102, -62, 5], [86, -90, 3], [44, -84, 1], [20, -50, 0], [-12, -36, 0], [-38, -58, 0],
  [-76, -82, 0], [-108, -60, 1], [-96, -28, 4], [-66, -4, 3], [-80, 28, 1], [-102, 48, 0], [-90, 70, 0],
];
export const HALF = 6.5; // half the road
export const WALL = 10.5; // half the corridor, grass included

const spline = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

function build() {
  const fine = [];
  const n = POINTS.length;
  for (let i = 0; i < n; i++) {
    const p = [0, 1, 2, 3].map((k) => POINTS[(i + k + n - 1) % n]);
    for (let j = 0; j < 80; j++) fine.push([0, 1, 2].map((c) => spline(p[0][c], p[1][c], p[2][c], p[3][c], j / 80)));
  }
  // Round off the bends so that none is tighter than the corridor is wide: walls must not fold.
  for (let pass = 0; pass < 3; pass++) {
    const raw = fine.map((q) => [...q]);
    fine.forEach((q, i) => {
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let k = -24; k <= 24; k++) sum += raw[(i + k + raw.length) % raw.length][c];
        q[c] = sum / 49;
      }
    });
  }
  const run = [0];
  for (let i = 1; i <= fine.length; i++) {
    const a = fine[i - 1];
    const b = fine[i % fine.length];
    run.push(run[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = Math.floor(run[fine.length]);
  const step = run[fine.length] / length;
  const s = [];
  let j = 0;
  for (let i = 0; i < length; i++) {
    const want = i * step;
    while (run[j + 1] < want) j++;
    const f = (want - run[j]) / (run[j + 1] - run[j] || 1);
    const a = fine[j % fine.length];
    const b = fine[(j + 1) % fine.length];
    s.push({ x: a[0] + (b[0] - a[0]) * f, z: a[1] + (b[1] - a[1]) * f, y: a[2] + (b[2] - a[2]) * f });
  }
  const at = (i) => s[(i + length) % length];
  s.forEach((p, i) => {
    const a = at(i - 1);
    const b = at(i + 1);
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    p.tx = (b.x - a.x) / d;
    p.tz = (b.z - a.z) / d;
    p.yaw = Math.atan2(-p.tx, -p.tz);
    p.slope = (b.y - a.y) / d;
  });
  // Turn per metre, positive to the left, and the racing line: towards the inside of every bend.
  s.forEach((p, i) => {
    const d = at(i + 3).yaw - at(i - 3).yaw;
    p.curve = Math.atan2(Math.sin(d), Math.cos(d)) / 6;
  });
  s.forEach((p, i) => {
    let sum = 0;
    for (let k = -14; k <= 14; k++) sum += at(i + k).curve;
    p.line = Math.max(-4, Math.min(4, (-sum / 29) * 110));
  });
  return s;
}

export const TRACK = build();
export const LENGTH = TRACK.length;
export const wrapS = (s) => ((s % LENGTH) + LENGTH) % LENGTH;
export const sampleAt = (s) => TRACK[Math.floor(wrapS(s))];

/** World position of a point `lat` metres right of the centre line at distance `s`. */
export function point(s, lat = 0) {
  const p = sampleAt(s);
  return { x: p.x - p.tz * lat, y: p.y, z: p.z + p.tx * lat, yaw: p.yaw };
}

/** Where x, z is along the track, searching only near `s` so that nothing can jump across it. */
export function locate(x, z, s) {
  let best = Math.floor(wrapS(s));
  let near = Infinity;
  const from = best;
  for (let k = -6; k <= 6; k++) {
    const i = (from + k + LENGTH) % LENGTH;
    const d = (TRACK[i].x - x) ** 2 + (TRACK[i].z - z) ** 2;
    if (d < near) { near = d; best = i; }
  }
  const p = TRACK[best];
  const q = TRACK[(best + 1) % LENGTH];
  const along = Math.max(-1, Math.min(1, (x - p.x) * p.tx + (z - p.z) * p.tz));
  return { s: wrapS(best + along), lat: (x - p.x) * -p.tz + (z - p.z) * p.tx, y: p.y + (q.y - p.y) * Math.max(0, along), p };
}
