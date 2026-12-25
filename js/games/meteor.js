import { avatar, clamp, disc, rand, text, winnerOf } from '../engine.js';

const SCORCH = 2; // seconds a mark stays

const LEAN = [0.371, -0.928]; // the rocks fall along (-0.4, 1), so the tail points this way

/** Pale craters, filled and never ringed, so none looks like a warning. */
function drawCraters(g, W, H) {
  g.fillStyle = '#b9a6c812';
  for (let i = 1; i <= 11; i++) {
    // Fixed scatter: drawing must not use game random numbers.
    const r = 11 + ((i * 29) % 21);
    g.beginPath();
    g.ellipse((i * 137) % W, (i * 241) % H, r, r * 0.8, 0, 0, 7);
    g.fill();
  }
}

/** Falling rock of radius r with its fire tail. Plain shapes: cheaper than a picture this empty. */
function drawRock(g, x, y, r) {
  const [dx, dy] = LEAN;
  for (const [w, len, color] of [[1, 3.6, '#ff5b2e66'], [0.7, 2.6, '#ff8a1fcc'], [0.4, 1.9, '#ffe36b']]) {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x + dy * r * w, y - dx * r * w);
    g.lineTo(x + dx * r * len, y + dy * r * len);
    g.lineTo(x - dy * r * w, y + dx * r * w);
    g.fill();
  }
  disc(g, x, y, r, '#5a3426');
  disc(g, x - r * 0.1, y - r * 0.12, r * 0.8, '#8a5a44');
  disc(g, x - r * 0.3, y - r * 0.25, r * 0.24, '#5a3426');
  disc(g, x + r * 0.32, y + r * 0.2, r * 0.17, '#5a3426');
}

export default {
  id: 'meteor',
  name: 'Meteor Fall',
  icon: '☄️',
  rule: 'Run out of the shadows before the rocks land. Three lives. Last alive wins.',
  control: 'Move with your joystick. It only gets worse.',
  help: [
    'Move with your joystick out of the red circles before the rocks land.',
    'You have 3 hearts. A hit costs one, then you are safe for a moment.',
    'Some rocks aim right at you, and they keep getting bigger and faster.',
    'Last alive wins. Falling together is a draw.',
    'After 90 seconds more hearts wins.',
  ],
  controls: ['stick'],
  create(api) {
    const { W, H } = api;
    const players = [0, 1].map((p) => ({ x: W / 2, y: p ? H * 0.3 : H * 0.7, hp: 3, safe: 0 }));
    let rocks = [];
    let time = 0;
    let next = 0.6;
    let aimed = 2;
    const marks = []; // scorched ground, drawing only
    const look = [{ dx: 0, dy: -1 }, { dx: 0, dy: 1 }];
    const drop = (x, y, r, fuse) => rocks.push({ x, y, r, t: 0, fuse });
    return {
      update(dt) {
        time += dt;
        next -= dt;
        aimed -= dt;
        const r = rand(22, 34) + time * 0.6; // grows until there is nowhere left to hide
        const fuse = Math.max(0.75, 1.5 - time * 0.012);
        if (next <= 0) {
          next = Math.max(0.16, 0.8 - time * 0.014);
          const x = rand(0, W);
          const y = rand(0, H);
          drop(x, y, r, fuse);
          drop(W - x, H - y, r, fuse);
        }
        if (aimed <= 0) {
          aimed = 2.4;
          players.forEach((pl) => drop(pl.x, pl.y, r, fuse));
        }
        players.forEach((pl, p) => {
          const s = api.stick(p);
          if (s.x || s.y) { look[p].dx = s.x; look[p].dy = s.y; }
          pl.x = clamp(pl.x + s.x * 145 * dt, 13, W - 13);
          pl.y = clamp(pl.y + s.y * 145 * dt, 13, H - 13);
          pl.safe -= dt;
        });
        for (const m of rocks) {
          m.t += dt;
          if (m.t < m.fuse) continue;
          api.burst(m.x, m.y, '#ff8a1f', 14);
          api.burst(m.x, m.y, '#d8c8b866', 0, 'ring'); // dust, faint so it never reads as a warning
          marks.push({ x: m.x, y: m.y, r: m.r, t: SCORCH });
          api.shake(4);
          api.sfx('boom');
          for (const pl of players) {
            if (pl.safe <= 0 && Math.hypot(pl.x - m.x, pl.y - m.y) < m.r + 7) { pl.hp--; pl.safe = 1.2; }
          }
          m.done = true;
        }
        rocks = rocks.filter((m) => !m.done);
        for (const s of marks) s.t -= dt;
        while (marks[0]?.t <= 0) marks.shift(); // all last the same, so they expire in order
        const [a, b] = players;
        if (a.hp <= 0 || b.hp <= 0 || time > 90) api.end(winnerOf(a.hp, b.hp), `Survived ${Math.floor(time)} seconds`);
        players.forEach((pl, p) => api.status(p, `${'♥'.repeat(Math.max(0, pl.hp))} · ${Math.floor(time)}s`));
      },
      draw(g) {
        drawCraters(g, W, H);
        g.fillStyle = '#000';
        for (const s of marks) {
          g.globalAlpha = (s.t / SCORCH) * 0.25;
          g.beginPath();
          g.ellipse(s.x, s.y, s.r * 0.5, s.r * 0.45, 0, 0, 7);
          g.fill();
        }
        g.globalAlpha = 1;
        for (const m of rocks) {
          const k = m.t / m.fuse;
          g.globalAlpha = 0.18 + k * 0.25;
          disc(g, m.x, m.y, m.r, '#ff5b2e');
          g.globalAlpha = 1;
          disc(g, m.x, m.y, m.r * k, '#000a');
          g.strokeStyle = '#ff8a1f';
          g.lineWidth = 2;
          g.beginPath();
          g.arc(m.x, m.y, m.r, 0, 7);
          g.stroke();
          if (k > 0.6) {
            const fall = (1 - k) * 300;
            drawRock(g, m.x + fall * 0.4, m.y - fall, 6 + m.r * 0.3);
          }
        }
        players.forEach((pl, p) => {
          if (pl.safe > 0 && Math.floor(pl.safe * 10) % 2) return;
          avatar(g, pl.x, pl.y, 13, p, look[p]);
          text(g, '♥'.repeat(Math.max(0, pl.hp)), pl.x, pl.y + (p ? 22 : -22), 11, '#ff8fa0', p ? Math.PI : 0);
        });
      },
    };
  },
};
