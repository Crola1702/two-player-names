import { avatar, box, COLORS, disc, dist, NAMES, text, winnerOf } from '../engine.js';

const METAL = [[1, '#2c315f'], [0.45, '#3d447b']]; // two fills only: large discs are the cost here

/**
 * Grooved metal bowl out to `ring`. Drawn as shapes on every frame: a cached picture of this size
 * costs more to copy than these few fills.
 */
function drawBowl(g, x, y, ring, max) {
  disc(g, x, y, max + 7, '#05060c');
  disc(g, x, y, ring + 4, '#ffe36b');
  for (const [k, color] of METAL) disc(g, x, y, ring * k, color);
  const arc = (r, from = 0, to = 7) => {
    g.beginPath();
    g.arc(x, y, r, from, to);
    g.stroke();
  };
  // Two hairline grooves and a few scratches: wider strokes of this size are slow in software.
  g.lineWidth = 0.45;
  g.strokeStyle = '#fff5';
  arc(ring * 0.64);
  arc(ring * 0.82);
  for (let i = 0; i < 8; i++) arc(ring * (0.86 + ((i * 7) % 10) * 0.01), i * 2.4, i * 2.4 + 0.15 + (i % 4) * 0.08);
  disc(g, x, y, Math.min(5, ring), '#ffffff22');
}

/** The spinning part under the avatar: a steel hub and three blades reaching r + 6. */
function drawTop(g, t, r, color) {
  disc(g, t.x, t.y + 3, r + 3, '#0006');
  g.save();
  g.translate(t.x, t.y);
  g.rotate(t.a);
  disc(g, 0, 0, r - 1, '#c9cfee');
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i < 3; i++) {
    g.rotate((Math.PI * 2) / 3);
    g.moveTo(0, -r - 6);
    g.quadraticCurveTo(9, -r - 1, 11, -r + 8);
    g.lineTo(-8, -r + 6);
  }
  g.fill();
  g.restore();
}

export default {
  id: 'whirlwind',
  name: 'Whirlwind Battle',
  icon: '🌪️',
  rule: 'Knock the other top out of the ring. Best of 5. The ring shrinks.',
  control: 'Tilt your joystick to push your top. Speed hits harder.',
  help: [
    'Tilt your joystick to push your top.',
    'Crashes knock both back, and the faster top shoves harder.',
    'Leave the ring and you lose the round. Both out at once scores nothing.',
    'After 8 seconds the ring shrinks.',
    'First to 3 rounds, at most 7. Then most rounds wins, or it is a draw.',
  ],
  controls: ['stick'],
  create(api) {
    const { W, H } = api;
    const max = Math.min(W, H) / 2 - 8;
    const r = 18;
    const score = [0, 0];
    let round = 0;
    let tops;
    let time;
    let ring;
    let wait = 0;
    let message = '';
    const reset = () => {
      tops = [0, 1].map((p) => ({ x: W / 2, y: H / 2 + (p ? -90 : 90), vx: p ? -40 : 40, vy: 0, a: 0 }));
      time = 0;
      ring = max;
      message = '';
    };
    reset();
    return {
      update(dt) {
        if (wait > 0) {
          wait -= dt;
          if (wait <= 0) {
            if (Math.max(...score) >= 3 || round >= 7) api.end(winnerOf(...score), `Rounds ${score[0]} to ${score[1]}`);
            else reset();
          }
          return;
        }
        time += dt;
        if (time > 8) ring = Math.max(0, max - (time - 8) * 9);
        tops.forEach((t, p) => {
          const s = api.stick(p);
          // Slight bowl pull towards the centre keeps the fight together.
          t.vx += (s.x * 300 + (W / 2 - t.x) * 0.35) * dt;
          t.vy += (s.y * 300 + (H / 2 - t.y) * 0.35) * dt;
          const drag = Math.exp(-0.7 * dt);
          t.vx *= drag;
          t.vy *= drag;
          t.x += t.vx * dt;
          t.y += t.vy * dt;
          t.a += dt * (14 + Math.hypot(t.vx, t.vy) / 30) * (p ? -1 : 1);
        });
        const [a, b] = tops;
        const d = dist(a, b);
        if (d < r * 2 && d > 0) {
          const nx = (b.x - a.x) / d;
          const ny = (b.y - a.y) / d;
          const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
          if (rel > 0) {
            // The faster top gives a bigger shove; spin adds a base kick.
            const sa = Math.hypot(a.vx, a.vy);
            const sb = Math.hypot(b.vx, b.vy);
            const toB = rel + 55 + Math.max(0, sa - sb) * 0.5;
            const toA = rel + 55 + Math.max(0, sb - sa) * 0.5;
            a.vx -= nx * toA;
            a.vy -= ny * toA;
            b.vx += nx * toB;
            b.vy += ny * toB;
            api.burst((a.x + b.x) / 2, (a.y + b.y) / 2, '#ffe36b', 12);
            api.shake(Math.min(8, rel / 40));
            api.sfx('hit');
          }
          const push = (r * 2 - d) / 2;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
        const out = tops.map((t) => Math.hypot(t.x - W / 2, t.y - H / 2) > ring);
        if (out[0] || out[1]) {
          const w = out[0] && out[1] ? -1 : out[0] ? 1 : 0;
          if (w >= 0) score[w]++;
          message = w < 0 ? 'BOTH OUT' : `${NAMES[w]} +1`;
          round++;
          wait = 1.3;
          api.sfx('boom');
          tops.forEach((t, p) => out[p] && api.burst(t.x, t.y, COLORS[p], 24));
        }
        for (const p of [0, 1]) api.status(p, `${score[p]} of 3 rounds`);
      },
      draw(g) {
        drawBowl(g, W / 2, H / 2, ring, max);
        tops.forEach((t, p) => {
          drawTop(g, t, r, COLORS[p]); // shapes: a turning picture is slow in software
          avatar(g, t.x, t.y, r - 3, p);
        });
        if (message) {
          for (const p of [0, 1]) {
            const y = H / 2 + (p ? -30 : 30);
            box(g, W / 2 - 90, y - 23, 180, 46, '#000c', 12);
            text(g, message, W / 2, y, 28, '#fff', p ? Math.PI : 0);
          }
        }
      },
    };
  },
};
