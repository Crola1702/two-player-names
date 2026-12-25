import { avatar, box, clamp, COLORS, disc, rand, text, W, winnerOf } from '../engine.js';

export const GAP = 0.19; // two knives closer than this angle collide
const APPLE = 0.22;
export const KNIVES = 6;
const STAGES = 3;
const LIMIT = 20;
const FLIGHT = 0.15;
const STUN = 0.8;
// Blue strikes the bottom of the log, red the top: half a turn apart, so both knives never fight for one spot.
export const ENTRY = [Math.PI / 2, -Math.PI / 2];

/** Smallest angle between two directions. */
export const angleGap = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** A knife reaching the log at angle a (in log coordinates). Removes a struck apple. */
export function strike(knives, apples, a) {
  if (knives.some((k) => angleGap(k.a, a) < GAP)) return { hit: false, apple: false };
  const i = apples.findIndex((v) => angleGap(v, a) < APPLE);
  if (i >= 0) apples.splice(i, 1);
  return { hit: true, apple: i >= 0 };
}
export const scoreFor = (score, { hit, apple }) => (hit ? score + (apple ? 3 : 1) : Math.max(0, score - 1));

/** Log speed in radians per second for a stage, t seconds into it. */
export function spin(stage, t) {
  if (stage === 0) return 1.9;
  if (stage === 1) return -2.2 - 1.4 * Math.sin(t * 1.6);
  return 3.6 * Math.sin(t * 1.1) + (Math.sin(t * 1.1) < 0 ? -0.8 : 0.8);
}

/** End grain of the log around 0, 0. Drawn directly: rotating a cached picture this big is slower. */
function paintLog(c, R) {
  disc(c, 0, 0, R, '#4e301a');
  disc(c, 0, 0, R - 3, '#6b4423');
  disc(c, 0, 0, R - 7, '#b9834a');
  c.strokeStyle = '#8a5c30';
  for (const [i, r] of [0.82, 0.66, 0.54, 0.42, 0.3, 0.18].entries()) {
    c.lineWidth = i % 2 ? 3 : 1;
    c.beginPath();
    c.arc(i % 3, (i % 2) * 2, R * r, 0, 7);
    c.stroke();
  }
  box(c, R * 0.2, -2, R * 0.6, 4, '#7a4f28', 2);
  box(c, -R * 0.55, R * 0.4, R * 0.3, 3, '#7a4f28', 2);
}

export default {
  id: 'knives',
  name: 'Knife Thrower',
  icon: '🔪',
  rule: `Stick your knives in the spinning log. ${STAGES} stages, ${KNIVES} knives each.`,
  control: 'Tap THROW. Do not hit a knife.',
  help: [
    'Tap 🔪 THROW to throw at the spinning log. Blue hits it from below, red from above.',
    'A knife in the wood is 1 point. Through an apple it is 3 points.',
    'Hit any stuck knife and yours bounces off: lose 1 point and wait a moment.',
    `Each stage gives ${KNIVES} knives each and ${LIMIT} seconds. Unthrown knives are lost.`,
    `${STAGES} stages, each with a different spin. Most points wins, or it is a draw.`,
  ],
  controls: [{ id: 'throw', label: '🔪 THROW', aria: 'throw knife' }],
  create(api) {
    const { H } = api;
    const R = clamp(H * 0.17, 56, 82);
    const cy = H / 2;
    const reach = H / 2 - 30; // where a waiting knife rests, from the centre
    const score = [0, 0];
    let stage = 0;
    let rot = 0;
    let t = 0;
    let wait = 0;
    let knives, apples, sides, bounced;
    function reset() {
      t = 0;
      knives = [];
      bounced = [];
      apples = [0, 1, 2].map((i) => i * 2.09 + rand(0, 1.4));
      sides = [0, 1].map(() => ({ left: KNIVES, fly: 0, stun: 0, label: '', flash: 0 }));
    }
    reset();
    function land(p) {
      const s = sides[p];
      const a = ENTRY[p] - rot;
      const r = strike(knives, apples, a);
      score[p] = scoreFor(score[p], r);
      s.label = !r.hit ? 'CLANG! -1' : r.apple ? 'APPLE +3' : '+1';
      s.flash = 0.7;
      const y = cy + (p ? -R : R);
      if (r.hit) {
        knives.push({ a, p });
        api.sfx(r.apple ? 'good' : 'hit');
        api.burst(W / 2, y, r.apple ? '#7ee05a' : '#d9b27c', r.apple ? 16 : 6, r.apple ? 'dot' : 'chip');
      } else {
        s.stun = STUN;
        bounced.push({ p, x: W / 2, y: y + (p ? -20 : 20), vx: rand(-140, 140), vy: p ? -180 : 180, a: 0 });
        api.sfx('bad');
        api.shake(6);
      }
    }
    /** A knife with its tip at 0,0 and the handle towards +y. */
    function knife(g, p) {
      g.fillStyle = '#dfe6f5';
      g.beginPath();
      g.moveTo(0, -4);
      g.lineTo(6, 8);
      g.lineTo(6, 24);
      g.lineTo(-6, 24);
      g.lineTo(-6, 8);
      g.fill();
      box(g, -9, 22, 18, 5, '#8890a8', 2);
      box(g, -6, 26, 12, 22, COLORS[p], p ? 1 : 6);
      if (p) box(g, -3, 34, 6, 6, '#fff', 0);
      else disc(g, 0, 37, 3.5, '#fff');
    }
    return {
      press(p) {
        const s = sides[p];
        if (wait > 0 || s.fly > 0 || s.stun > 0 || !s.left) return;
        s.left--;
        s.fly = FLIGHT;
        api.sfx('shot');
      },
      update(dt) {
        rot += spin(stage, t) * dt;
        t += dt;
        for (const b of bounced) {
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.a += 14 * dt;
        }
        // Both players are advanced by the same step, and their strikes cannot touch each other.
        sides.forEach((s, p) => {
          s.stun -= dt;
          s.flash -= dt;
          if (s.fly > 0) {
            s.fly -= dt;
            if (s.fly <= 0) land(p);
          }
        });
        if (wait > 0) {
          wait -= dt;
          if (wait <= 0) {
            if (++stage >= STAGES) return api.end(winnerOf(...score), `Points ${score[0]} to ${score[1]}`);
            reset();
          }
        } else if (t >= LIMIT || sides.every((s) => !s.left && s.fly <= 0)) {
          sides.forEach((s) => { s.left = 0; });
          wait = 1.4;
          api.sfx('go');
        }
        for (const p of [0, 1]) api.status(p, `${score[p]} pts · stage ${Math.min(stage + 1, STAGES)}/${STAGES} · ${Math.max(0, Math.ceil(LIMIT - t))}s`);
      },
      draw(g) {
        g.save();
        g.translate(W / 2, cy);
        g.rotate(rot);
        for (const k of knives) {
          g.save();
          g.rotate(k.a - Math.PI / 2);
          g.translate(0, R - 10);
          knife(g, k.p);
          g.restore();
        }
        paintLog(g, R);
        for (const a of apples) text(g, '🍏', Math.cos(a) * (R - 6), Math.sin(a) * (R - 6), 24, '#fff', a + Math.PI / 2);
        g.restore();
        for (const b of bounced) {
          g.save();
          g.translate(b.x, b.y);
          g.rotate(b.a);
          knife(g, b.p);
          g.restore();
        }
        sides.forEach((s, p) => {
          g.save();
          g.translate(W / 2, cy);
          if (p) g.rotate(Math.PI);
          if (s.fly > 0 || (s.left && s.stun <= 0 && wait <= 0)) {
            g.save();
            g.translate(0, s.fly > 0 ? R + (reach - 24 - R) * (s.fly / FLIGHT) : reach - 24);
            knife(g, p);
            g.restore();
          }
          avatar(g, -W / 2 + 26, reach, 14, p);
          text(g, String(score[p]), -W / 2 + 62, reach, 26, COLORS[p]);
          for (let i = 0; i < s.left; i++) box(g, W / 2 - 22 - i * 16, reach - 16, 7, 32, COLORS[p], p ? 1 : 3);
          if (s.flash > 0) text(g, s.label, -100, reach - 40, 20, s.label[0] === 'C' ? '#ff9aa5' : '#ffe36b');
          if (wait > 0) text(g, stage + 1 < STAGES ? 'NEXT STAGE' : 'LAST KNIFE!', 100, reach - 40, 18);
          g.restore();
        });
      },
    };
  },
};
