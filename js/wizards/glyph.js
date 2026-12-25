// Turns a thumb stroke into one of five spells. Pure: tests feed it noisy synthetic strokes.
// Points are {x, y} in the match element's own pixels, y down (see toLocal).

export const FIRE = 1, ICE = 2, SHIELD = 3, STORM = 4, WAVE = 5;

/** A pointer position in the element's coordinates, which may be drawn a quarter turn clockwise. */
export const toLocal = (cx, cy, rect, rotated) => (rotated ? { x: cy - rect.top, y: rect.right - cx } : { x: cx - rect.left, y: cy - rect.top });

export const MIN_LENGTH = 40; // px of travel: anything shorter is a tap, not a glyph
const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const turn = (a, b, c) => {
  const t = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x);
  return Math.atan2(Math.sin(t), Math.cos(t));
};

/** n points evenly spaced along the path, so drawing speed does not matter. */
function resample(points, length, n) {
  const step = length / (n - 1);
  const out = [points[0]];
  let done = 0;
  let a = points[0];
  for (let i = 1; i < points.length && out.length < n; i++) {
    const b = points[i];
    let d = dist(a, b);
    while (done + d >= step && d > 0 && out.length < n) {
      const f = (step - done) / d;
      a = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
      out.push(a);
      d = dist(a, b);
      done = 0;
    }
    done += d;
    a = b;
  }
  while (out.length < n) out.push(points.at(-1));
  return out;
}

/** Ramer-Douglas-Peucker: the corners of the path. */
function corners(p, eps) {
  const a = p[0];
  const b = p.at(-1);
  const d = dist(a, b);
  let far = 0;
  let at = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const off = d < 1e-6 ? dist(a, p[i]) : Math.abs((b.x - a.x) * (a.y - p[i].y) - (a.x - p[i].x) * (b.y - a.y)) / d;
    if (off > far) { far = off; at = i; }
  }
  return far > eps ? [...corners(p.slice(0, at + 1), eps).slice(0, -1), ...corners(p.slice(at), eps)] : [a, b];
}

/** The spell a stroke means, or 0. */
export function recognise(points) {
  let length = 0;
  for (let i = 1; i < points.length; i++) length += dist(points[i - 1], points[i]);
  if (!(length >= MIN_LENGTH)) return 0;
  const p = resample(points, length, 48);
  const xs = p.map((q) => q.x);
  const ys = p.map((q) => q.y);
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  const size = Math.max(w, h);
  const gap = dist(p[0], p.at(-1));

  // A ring: keeps turning the same way and comes back near its start.
  let around = 0;
  for (let i = 3; i < p.length - 2; i += 2) around += turn(p[i - 3], p[i - 1], p[i + 1]);
  if (Math.abs(around) > 3.9 && Math.min(w, h) > size * 0.4 && gap < size * 0.6 && length > size * 2.2) {
    // How far the points stray from the oval that fills the box.
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
    const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    const off = p.reduce((sum, q) => sum + Math.abs(Math.hypot(((q.x - cx) * 2) / w, ((q.y - cy) * 2) / h) - 1), 0) / p.length;
    if (off < 0.24) return SHIELD;
  }

  let c = corners(p, size * 0.13);
  // A flick at either end of the thumb's path is not part of the shape.
  while (c.length > 2 && dist(c[0], c[1]) < size * 0.24) c = c.slice(1);
  while (c.length > 2 && dist(c.at(-1), c.at(-2)) < size * 0.24) c = c.slice(0, -1);
  // Bends too soft to be a corner are a wobble.
  for (let i = 1; i < c.length - 1; i++) if (Math.abs(turn(c[i - 1], c[i], c[i + 1])) < 0.75) c.splice(i--, 1);

  // A scribble has much more path than its corners explain.
  let fit = 0;
  for (let i = 1; i < c.length; i++) fit += dist(c[i - 1], c[i]);
  if (fit < length * 0.72) return 0;

  const a = c[0];
  const b = c.at(-1);
  if (c.length === 2) {
    const dx = Math.abs(b.x - a.x);
    const up = a.y - b.y;
    if (up > 0 && dx < up * 0.75) return FIRE;
    return Math.abs(up) < dx * 0.6 ? WAVE : 0;
  }
  const turns = [];
  for (let i = 1; i < c.length - 1; i++) turns.push(turn(c[i - 1], c[i], c[i + 1]));
  if (c.length === 3) {
    // A V: down, then up, meeting in a sharp point at the bottom.
    const low = c[1].y - Math.max(a.y, b.y);
    return Math.abs(turns[0]) > 1.6 && low > h * 0.45 && Math.abs(b.x - a.x) > size * 0.15 ? ICE : 0;
  }
  // A zigzag: sharp corners that turn one way, then the other.
  const sharp = turns.filter((t) => Math.abs(t) > 1.2).length;
  const swaps = turns.slice(1).filter((t, i) => t * turns[i] < 0).length;
  return c.length <= 7 && sharp >= 2 && swaps >= 1 && swaps >= turns.length - 2 ? STORM : 0;
}
