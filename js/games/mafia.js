import { avatar, box, clamp, COLORS, disc, text, winnerOf } from '../engine.js';

export default {
  id: 'mafia',
  name: 'Italian Mafia Battle',
  icon: '🎩',
  rule: 'Four hits take the family business. Cover breaks. 60s limit.',
  control: 'Joystick to strafe, 💥 to shoot. 6 bullets, then reload.',
  help: [
    'Strafe with your joystick. Press or hold 💥 to shoot straight ahead.',
    'Four hits take your rival out.',
    'You have 6 bullets, then an automatic reload.',
    'Crates and tables block bullets and break after 3 hits.',
    'After 60 seconds more hearts wins. Equal hearts is a draw.',
  ],
  controls: ['stick', { id: 'fire', label: '💥', aria: 'shoot' }],
  create(api) {
    const { W, H } = api;
    const players = [0, 1].map((p) => ({ x: p ? W * 0.3 : W * 0.7, y: p ? 34 : H - 34, hp: 4, ammo: 6, reload: 0, cool: 0 }));
    // Mirrored cover, half per side.
    const cover = [[40, H * 0.27, 'crate'], [150, H * 0.34, 'table'], [270, H * 0.24, 'crate']]
      .flatMap(([x, y, kind]) => {
        const w = kind === 'table' ? 70 : 42;
        return [{ x, y: y - 14, w, h: 28, hp: 3, kind }, { x: W - x - w, y: H - y - 14, w, h: 28, hp: 3, kind }];
      });
    let bullets = [];
    let time = 0;
    function fire(p) {
      const pl = players[p];
      if (pl.cool > 0 || pl.reload > 0) return;
      const dir = p ? 1 : -1;
      bullets.push({ x: pl.x, y: pl.y + dir * 20, vy: dir * 380, p });
      pl.cool = 0.32;
      pl.ammo--;
      if (!pl.ammo) pl.reload = 1.4;
      api.sfx('shot');
    }
    return {
      press: (p) => fire(p),
      update(dt) {
        time += dt;
        players.forEach((pl, p) => {
          const s = api.stick(p);
          pl.x = clamp(pl.x + s.x * 150 * dt, 18, W - 18);
          pl.y = clamp(pl.y + s.y * 90 * dt, p ? 20 : H * 0.62, p ? H * 0.38 : H - 20);
          pl.cool -= dt;
          if (pl.reload > 0) {
            pl.reload -= dt;
            if (pl.reload <= 0) pl.ammo = 6;
          }
          if (api.held(p, 'fire')) fire(p);
        });
        for (const b of bullets) {
          const from = b.y;
          b.y += b.vy * dt;
          const lo = Math.min(from, b.y);
          const hi = Math.max(from, b.y);
          const c = cover.find((o) => o.hp > 0 && b.x > o.x && b.x < o.x + o.w && hi > o.y && lo < o.y + o.h);
          const foe = players[1 - b.p];
          if (c) {
            c.hp--;
            b.dead = true;
            api.burst(b.x, b.vy > 0 ? c.y : c.y + c.h, '#c28d4b', 7);
            api.sfx('hit');
          } else if (Math.abs(b.x - foe.x) < 17 && hi > foe.y - 17 && lo < foe.y + 17) {
            foe.hp--;
            b.dead = true;
            api.burst(foe.x, foe.y, '#ffe36b', 16);
            api.shake(7);
            api.sfx('boom');
          }
        }
        bullets = bullets.filter((b) => !b.dead && b.y > -10 && b.y < H + 10);
        const [a, b] = players;
        if (a.hp <= 0 || b.hp <= 0 || time >= 60) api.end(winnerOf(a.hp, b.hp), time >= 60 ? 'Time! Healthiest boss wins' : 'Capito?');
        players.forEach((pl, p) => api.status(p, `${'♥'.repeat(Math.max(0, pl.hp))} · ${pl.reload > 0 ? 'RELOADING' : '•'.repeat(pl.ammo)} · ${Math.max(0, Math.ceil(60 - time))}s`));
      },
      draw(g) {
        for (let y = 0; y < H; y += 30) box(g, 0, y, W, 29, y % 60 ? '#3b2a26' : '#44302b', 0);
        for (const c of cover) {
          if (c.hp <= 0) continue;
          g.globalAlpha = 0.4 + c.hp * 0.2;
          if (c.kind === 'table') {
            box(g, c.x, c.y, c.w, c.h, '#e9e2d0', 12);
            for (let x = c.x + 6; x < c.x + c.w - 8; x += 16) box(g, x, c.y + 3, 8, c.h - 6, '#b8323f', 2);
            disc(g, c.x + c.w / 2, c.y + c.h / 2, 6, '#2fbf71');
          } else {
            box(g, c.x, c.y, c.w, c.h, '#b8834a', 4);
            g.strokeStyle = '#6d4724';
            g.lineWidth = 3;
            g.strokeRect(c.x + 4, c.y + 4, c.w - 8, c.h - 8);
            g.beginPath();
            g.moveTo(c.x + 4, c.y + 4);
            g.lineTo(c.x + c.w - 4, c.y + c.h - 4);
            g.stroke();
          }
          g.globalAlpha = 1;
        }
        players.forEach((pl, p) => {
          g.save();
          g.translate(pl.x, pl.y);
          if (p) g.rotate(Math.PI);
          box(g, -17, -4, 34, 24, '#15151c', 8); // suit
          box(g, -4, -4, 8, 6, '#fff', 1);
          box(g, -2.5, 0, 5, 15, COLORS[p], 1); // tie
          box(g, 9, -20, 5, 18, '#777', 1); // pistol
          disc(g, 0, -9, 11, '#e8b48c');
          box(g, -6, -8, 12, 3, '#222', 1); // moustache
          box(g, -15, -19, 30, 5, '#22222c', 2); // fedora
          box(g, -9, -29, 18, 12, '#22222c', 4);
          box(g, -9, -22, 18, 3, COLORS[p], 0);
          g.restore();
          avatar(g, pl.x - 25, pl.y, 8, p);
        });
        for (const b of bullets) box(g, b.x - 3, b.y - 7, 6, 14, '#ffe36b', 3);
        text(g, 'CAFFÈ', W / 2, H / 2 - 9, 16, '#ffffff30');
        text(g, 'CAFFÈ', W / 2, H / 2 + 9, 16, '#ffffff30', Math.PI);
      },
    };
  },
};
