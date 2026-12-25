import { box, clamp, COLORS, disc, text, winnerOf } from '../engine.js';

const BEATS = 30;

export default {
  id: 'hammer',
  name: 'Rhythm Hammer',
  icon: '🔨',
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
      if (pts === 3) { api.shake(4); api.burst(W / 2, H / 2 - (post / 24) * (H * 0.3), COLORS[p], 12); }
    }
    return {
      press: (p) => hit(p),
      down({ y }) { hit(y < H / 2 ? 1 : 0); },
      update(dt) {
        time += dt;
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
        box(g, 0, 0, W, cy - travel, '#4a2030', 0);
        box(g, 0, cy + travel, W, cy - travel, '#17325a', 0);
        text(g, 'RED SIDE LOSES HERE', W / 2, cy - travel - 12, 11, '#ff9aa5', Math.PI);
        text(g, 'BLUE SIDE LOSES HERE', W / 2, cy + travel + 12, 11, '#a8d2ff');
        box(g, W / 2 - 4, cy - travel, 8, travel * 2, '#ffffff18');
        const y = cy - clamp(post / 24, -1, 1) * travel;
        disc(g, W / 2, y, 30, '#9aa0b5');
        disc(g, W / 2, y, 20, '#c9cede');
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
          text(g, '🔨', W / 2 + side * 110, cy + side * 60, s.swing > 0 ? 56 : 44, '#fff', rot - (s.swing > 0 ? 0.9 : 0));
          if (s.flash > 0) text(g, s.label, W / 2 - side * 100, cy + side * 70, 24, s.label === 'MISS' ? '#999' : '#ffe36b', rot);
        });
      },
    };
  },
};
