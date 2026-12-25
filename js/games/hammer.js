import { backdrop, box, clamp, COLORS, disc, layer, shadow, stamp, text, winnerOf } from '../engine.js';

const BEATS = 30;

/** Fairground planks, the post's track and the two losing ends. */
function ground(c, w, h) {
  const cy = h / 2;
  const travel = h * 0.3;
  backdrop(c, w, h, '#33222a', '#33222a', () => {
    for (let x = 0; x < w; x += 45) {
      box(c, x + 1, 0, 43, h, (x / 45) % 2 ? '#3b2a2c' : '#44302e', 0);
      c.fillStyle = '#0004';
      for (const y of [(x * 7) % h, (x * 7 + h / 2) % h]) c.fillRect(x + 1, y, 43, 2);
    }
    for (const p of [0, 1]) {
      c.save();
      c.translate(w / 2, cy);
      if (p) c.rotate(Math.PI);
      box(c, -w / 2, travel, w, cy - travel, p ? '#4a2030' : '#17325a', 0);
      c.beginPath();
      c.rect(-w / 2, travel, w, 8);
      c.clip();
      box(c, -w / 2, travel, w, 8, '#ffe36b', 0);
      c.fillStyle = '#1a1208';
      for (let x = -w / 2; x < w / 2; x += 20) {
        c.beginPath();
        c.moveTo(x, travel + 8);
        c.lineTo(x + 8, travel);
        c.lineTo(x + 18, travel);
        c.lineTo(x + 10, travel + 8);
        c.fill();
      }
      c.restore();
    }
    box(c, w / 2 - 7, cy - travel, 14, travel * 2, '#0006', 7);
    c.fillStyle = '#ffffff30';
    for (let i = -3; i <= 3; i++) c.fillRect(w / 2 - 14, cy + (i * travel) / 4, 28, 2);
    text(c, 'RED SIDE LOSES HERE', w / 2, cy - travel - 17, 11, '#ff9aa5', Math.PI);
    text(c, 'BLUE SIDE LOSES HERE', w / 2, cy + travel + 17, 11, '#a8d2ff');
  });
}

/** End grain of the post, radius 30. */
function log(c) {
  disc(c, 32, 34, 30, '#3d2412');
  disc(c, 32, 32, 30, '#7a4f2a');
  disc(c, 32, 31, 24, '#d9a869');
  c.strokeStyle = '#9a6a38';
  c.lineWidth = 2;
  for (const r of [18, 11, 5]) {
    c.beginPath();
    c.arc(32 + (18 - r) / 8, 31, r, 0, 7);
    c.stroke();
  }
}

/** Mallet standing on its handle, head up, in a 48x72 box. */
function mallet(c, color) {
  box(c, 20, 22, 8, 48, '#8a5a30', 4);
  box(c, 20, 58, 8, 12, color, 3);
  box(c, 4, 6, 40, 24, '#5a3a20', 6);
  box(c, 4, 4, 40, 22, '#c28d4b', 6);
  box(c, 11, 4, 5, 22, '#8d93a8', 0);
  box(c, 32, 4, 5, 22, '#8d93a8', 0);
  c.fillStyle = '#ffffff40';
  c.fillRect(6, 6, 36, 2);
}

export default {
  id: 'hammer',
  name: 'Rhythm Hammer',
  icon: '🔨',
  opaque: true,
  rule: `Hit on the beat to drive the post into your rival's side. ${BEATS} beats.`,
  control: 'Tap HIT when the ring meets the circle. It speeds up.',
  help: [
    'Tap HIT, or your half of the screen, when the ring meets the circle. The beat speeds up.',
    'Perfect is 3 points, good is 1, off the beat is -1. Only your first tap per beat counts.',
    'Your points push the post towards your rival. A lead of 24 wins at once.',
    'After 30 beats, whoever the post has been pushed away from wins. A centred post is a draw.',
  ],
  controls: [{ id: 'hit', label: '🔨 HIT', aria: 'hammer' }],
  create(api) {
    const { W, H } = api;
    const sides = [0, 1].map(() => ({ used: -1, points: 0, label: '', flash: 0, swing: 0 }));
    let time = 0;
    let beat = 0;
    let at = 1.6;
    let prev = 0;
    let gap = 1;
    let post = 0; // positive: pushed towards red (up)
    let bonk = 0; // visual only: the post squashes when struck
    let still = null;
    function hit(p) {
      // Judge against the closer of the previous and next beat.
      const usePrev = beat > 0 && time - prev < at - time;
      const id = usePrev ? beat - 1 : beat;
      const err = Math.abs(time - (usePrev ? prev : at));
      const s = sides[p];
      s.swing = 0.15;
      if (s.used === id) return;
      s.used = id;
      const pts = err < 0.08 ? 3 : err < 0.16 ? 1 : -1;
      s.label = pts === 3 ? 'PERFECT' : pts === 1 ? 'GOOD' : 'MISS';
      s.flash = 0.5;
      s.points += pts;
      post += (p ? -1 : 1) * pts;
      api.sfx(pts > 0 ? 'hit' : 'bad');
      if (pts > 0) {
        bonk = 0.15;
        api.burst(W / 2, H / 2 - clamp(post / 24, -1, 1) * H * 0.3, '#fff', 1, 'ring');
      }
      if (pts === 3) { api.shake(4); api.burst(W / 2, H / 2 - (post / 24) * (H * 0.3), COLORS[p], 12); }
    }
    return {
      press: (p) => hit(p),
      down({ y }) { hit(y < H / 2 ? 1 : 0); },
      update(dt) {
        time += dt;
        bonk = Math.max(0, bonk - dt);
        sides.forEach((s) => { s.flash -= dt; s.swing -= dt; });
        if (time >= at && beat < BEATS) {
          api.sfx('tap');
          prev = at;
          beat++;
          gap = Math.max(0.45, gap * 0.965);
          at += gap;
        }
        const over = Math.abs(post) >= 24 || (beat >= BEATS && time > prev + 0.3);
        if (over) api.end(winnerOf(post, 0), `Points ${sides[0].points} to ${sides[1].points}`);
        sides.forEach((s, p) => api.status(p, `${s.points} pts · ${BEATS - beat} beats left`));
      },
      draw(g) {
        const cy = H / 2;
        const travel = H * 0.3;
        still ??= matchMedia('(prefers-reduced-motion: reduce)');
        layer(g, 'hammer|ground', H, (c) => ground(c, W, H), true);
        const y = cy - clamp(post / 24, -1, 1) * travel;
        shadow(g, W / 2, y + 3, 32, 0.55);
        const s = still.matches ? 0 : (bonk / 0.15) * 0.12;
        g.save();
        g.translate(W / 2, y);
        g.scale(1 + s, 1 - s);
        stamp(g, 'hammer|log', 0, 0, 64, 68, log);
        g.restore();
        // Beat ring closes onto the target circle.
        const left = beat < BEATS ? clamp((at - time) / gap, 0, 1) : 0;
        g.lineWidth = 4;
        g.strokeStyle = '#fff';
        g.beginPath();
        g.arc(W / 2, y, 36, 0, 7);
        g.stroke();
        g.strokeStyle = '#ffe36b';
        g.beginPath();
        g.arc(W / 2, y, 36 + left * 90, 0, 7);
        g.stroke();
        sides.forEach((s, p) => {
          const side = p ? -1 : 1;
          const rot = p ? Math.PI : 0;
          const x = W / 2 + side * 110;
          const my = cy + side * 60;
          shadow(g, x, my + side * 24, 18, 0.4);
          if (s.swing > 0 && !still.matches) {
            g.lineWidth = 5;
            g.strokeStyle = '#ffffff55';
            g.beginPath();
            g.arc(x, my, 38, rot - Math.PI / 2 - 0.9, rot - Math.PI / 2);
            g.stroke();
          }
          const size = s.swing > 0 ? 1.2 : 1;
          stamp(g, `hammer|mallet|${p}`, x, my, 48 * size, 72 * size, (c) => mallet(c, COLORS[p]), rot - (s.swing > 0 ? 0.9 : 0));
          if (s.flash > 0) text(g, s.label, W / 2 - side * 100, cy + side * 70, 24, s.label === 'MISS' ? '#999' : '#ffe36b', rot);
        });
      },
    };
  },
};
