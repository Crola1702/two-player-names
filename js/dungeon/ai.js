// Picks one action at a time for the active unit. Each call moves (only once per turn), uses an action
// slot or ends the turn, so a turn is at most four calls and can never loop.
import { ABILITIES, ENEMIES, H, W } from './data.js';
import {
  ability, active, attackInfo, canTarget, CARD, closed, dist, idx, inside, opportunities, reachable,
  ready, simulate, standing, stepCost, tileAt,
} from './rules.js';

const HERO_STYLE = { bulwark: { range: 1 }, prowler: { range: 1, flank: 2 }, sparkwright: { range: 4, high: 2 }, lampkeeper: { range: 3, support: 2 } };

/** Walking distance from every tile to the nearest goal, ignoring who is in the way. */
function distanceField(s, goals) {
  const d = new Array(W * H).fill(99);
  const queue = goals.map((g) => [g.x, g.y]);
  for (const [x, y] of queue) d[idx(x, y)] = 0;
  for (const [x, y] of queue) {
    for (const [dx, dy] of CARD) {
      const [px, py] = [x + dx, y + dy];
      if (!inside(px, py) || d[idx(px, py)] <= d[idx(x, y)] + 1) continue;
      // From the neighbour towards the goal: climbing limits are the same both ways.
      if (stepCost(tileAt(s, x, y), tileAt(s, px, py)) === Infinity) continue;
      d[idx(px, py)] = d[idx(x, y)] + 1;
      queue.push([px, py]);
    }
  }
  return d;
}

/** How good the outcome `after` is for the side of `u`. */
function value(before, after, u, style) {
  let v = 0;
  for (const a of before.units) {
    if (a.dead) continue;
    const b = after.units[a.id];
    const friend = a.side === u.side;
    const delta = b.hp - a.hp;
    const out = (b.dead && !a.dead) || (b.down !== null && a.down === null);
    let n = 0;
    if (delta > 0 && friend) n += delta * (0.4 + (a.max - a.hp) / a.max);
    if (delta < 0) {
      n = friend ? delta * 1.6 : -delta * (1 + (style.weak ? (style.weak * (a.max - a.hp)) / a.max / 2 : 0));
      if (out) n += friend ? -14 : 9;
    }
    if (a.down !== null && b.down === null && friend) n += 18;
    if (b.st.stun && !a.st.stun) n += friend ? -5 : 5;
    if (b.st.slow && !a.st.slow) n += friend ? -2 : 2;
    if (b.st.bless && !a.st.bless && friend) n += 3.5;
    if (b.st.hidden && !a.st.hidden && friend) n += 3;
    v += n;
  }
  const shrine = (s) => s.tiles.reduce((n, t) => n + (t.o === 'shrine' ? t.hp : 0), 0);
  if (before.twist === 'shrine') v += (shrine(before) - shrine(after)) * (u.side ? 7 : -9);
  return v;
}

export function decide(s) {
  const u = active(s);
  const style = ENEMIES[u.type]?.ai || HERO_STYLE[u.type];
  const foes = s.units.filter((o) => o.side !== u.side && standing(o));
  const hurtFriends = s.units.filter((o) => o.side === u.side && !o.dead && o.id !== u.id && (o.down !== null || o.hp < o.max / 2));
  const goals = foes.filter((o) => !o.st.hidden).map((o) => ({ x: o.x, y: o.y }));
  if (u.side === 1 && s.twist === 'shrine') s.tiles.forEach((t, i) => t.o === 'shrine' && goals.push({ x: i % W, y: Math.floor(i / W) }));
  const field = distanceField(s, goals.length ? goals : foes);

  const place = (p) => {
    const t = tileAt(s, p.x, p.y);
    const walk = field[idx(p.x, p.y)];
    let score = -Math.abs(walk - style.range) * (walk > style.range ? 1.5 : 0.8);
    score += t.z * (style.high || 0.6);
    if (t.s === 'fire') score -= 9;
    if (s.warn.includes(idx(p.x, p.y))) score -= 4;
    if (closed({ collapse: s.round >= s.cap ? s.collapse + 1 : 0 }, p.x, p.y)) score -= 8;
    if (t.o === 'spring' && u.hp < u.max) score += 3;
    for (const [dx, dy] of CARD) {
      const [x, y] = [p.x + dx, p.y + dy];
      if (!inside(x, y)) continue;
      const n = tileAt(s, x, y);
      if (n.k === 'pit') score -= 0.8;
      if (n.o === 'barrel') score -= 1;
    }
    const near = foes.filter((o) => dist(o, p) <= 1).length;
    if (style.range > 1) score -= near * 2.5;
    if (style.flank && foes.some((o) => dist(o, p) === 1 && s.units.some((a) => a.side === u.side && a.id !== u.id && standing(a) && dist(a, o) === 1))) score += style.flank;
    if (style.support && hurtFriends.length) score -= Math.max(0, Math.min(...hurtFriends.map((o) => dist(o, p))) - 4) * style.support;
    return score;
  };

  const here = { x: u.x, y: u.y };
  const spots = [{ ...here, risk: 0 }];
  if (!s.moved && s.move > 0) {
    for (const r of reachable(s, u).values()) spots.push({ x: r.x, y: r.y, risk: opportunities(s, u, r.path).length * 7 });
  }
  for (const p of spots) p.score = place(p) - p.risk;

  const usable = u.abil.filter((a) => ready(s, u, a));
  const seen = new Map();
  const aims = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) aims.push({ x, y });

  let best = null;
  for (const p of spots) {
    for (const a of usable) {
      const ab = ability(a, u);
      for (const at of ab.aim === 'self' ? [p] : aims) {
        if (!canTarget(s, u, a, at, p)) continue;
        const moved = p.x !== here.x || p.y !== here.y;
        // Jumping into the space just left, or out of a move not yet made, is judged from here only.
        if (ab.leap && moved) continue;
        // The result depends on where the user stands only through the push direction and its own tile.
        const from = ab.aim === 'self' || ab.push || ab.shape ? `${p.x},${p.y}` : '';
        const key = `${a}|${at.x},${at.y}|${from}`;
        let gain = seen.get(key);
        if (gain === undefined) {
          if (ab.leap) gain = place(at) - place(here) - 2;
          else gain = value(s, simulate(s, a, at.x, at.y, p).state, u, style);
          seen.set(key, gain);
        }
        if (gain <= 0) continue;
        if (ab.roll) {
          const v = s.units.find((o) => !o.dead && o.x === at.x && o.y === at.y);
          if (v && v.id !== u.id) gain *= attackInfo(s, u, a, v, p).chance;
          else if (ab.shape) gain *= 0.65;
        }
        // Do not spend limited uses on crumbs.
        if (ab.uses && gain < 4) continue;
        const total = gain + p.score * 0.45 - p.risk * 0.5 + (ab.slot === 'b' ? -0.2 : 0);
        if (!best || total > best.total) best = { total, gain, p, a, at };
      }
    }
  }

  const moveTo = (p) => ({ t: 'move', x: p.x, y: p.y });
  if (best) {
    // Bonus abilities are free value once in place, so take them before walking away.
    if (best.p.x !== here.x || best.p.y !== here.y) return moveTo(best.p);
    return { t: 'use', a: best.a, x: best.at.x, y: best.at.y };
  }
  if (spots.length > 1) {
    const goal = spots.reduce((a, b) => (b.score > a.score ? b : a));
    if (goal.score > spots[0].score + 0.4) return moveTo(goal);
  }
  return { t: 'end' };
}

/** Is there anything at all the player could still do? Used to suggest ending the turn. */
export const anythingLeft = (s) => {
  const u = active(s);
  return (s.move > 0 && reachable(s, u).size > 0) || u.abil.some((a) => ready(s, u, a) && ABILITIES[a].aim !== 'self');
};
