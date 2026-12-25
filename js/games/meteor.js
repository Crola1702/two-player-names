import { avatar, clamp, disc, rand, text, winnerOf } from '../engine.js';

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
          pl.x = clamp(pl.x + s.x * 145 * dt, 13, W - 13);
          pl.y = clamp(pl.y + s.y * 145 * dt, 13, H - 13);
          pl.safe -= dt;
        });
        for (const m of rocks) {
          m.t += dt;
          if (m.t < m.fuse) continue;
          api.burst(m.x, m.y, '#ff8a1f', 14);
          api.shake(4);
          api.sfx('boom');
          for (const pl of players) {
            if (pl.safe <= 0 && Math.hypot(pl.x - m.x, pl.y - m.y) < m.r + 7) { pl.hp--; pl.safe = 1.2; }
          }
          m.done = true;
        }
        rocks = rocks.filter((m) => !m.done);
        const [a, b] = players;
        if (a.hp <= 0 || b.hp <= 0 || time > 90) api.end(winnerOf(a.hp, b.hp), `Survived ${Math.floor(time)} seconds`);
        players.forEach((pl, p) => api.status(p, `${'♥'.repeat(Math.max(0, pl.hp))} · ${Math.floor(time)}s`));
      },
      draw(g) {
        for (let i = 0; i < 40; i++) disc(g, (i * 97) % W, (i * 223) % H, 1.2, '#ffffff55');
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
            disc(g, m.x + fall * 0.4, m.y - fall, 6 + m.r * 0.3, '#8a5a44');
            disc(g, m.x + fall * 0.4 - 3, m.y - fall - 3, 4, '#ffb020');
          }
        }
        players.forEach((pl, p) => {
          if (pl.safe > 0 && Math.floor(pl.safe * 10) % 2) return;
          avatar(g, pl.x, pl.y, 13, p);
          text(g, '♥'.repeat(Math.max(0, pl.hp)), pl.x, pl.y + (p ? 22 : -22), 11, '#ff8fa0', p ? Math.PI : 0);
        });
      },
    };
  },
};
