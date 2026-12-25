import { avatar, backdrop, box, clamp, COLORS, disc, glow, layer, shadow, stamp, text, winnerOf } from '../engine.js';

/** Café floor: checker tiles, the family rug and two hanging lamps' light pools. */
function floor(c, w, h) {
  backdrop(c, w, h, '#3b2a26', '#3b2a26', () => {
    c.fillStyle = '#48342c';
    for (let y = 0; y < h; y += 36) for (let x = (y / 36) % 2 ? 36 : 0; x < w; x += 72) c.fillRect(x, y, 36, 36);
    box(c, 92, h / 2 - 44, w - 184, 88, '#52292d', 10);
    c.strokeStyle = '#c28d4b55';
    c.lineWidth = 2;
    c.strokeRect(100, h / 2 - 36, w - 200, 72);
    for (const x of [30, w - 30]) glow(c, x, h / 2, 90, '#ffd58a22');
    text(c, 'CAFFÈ', w / 2, h / 2 - 11, 18, '#ffe9c766');
    text(c, 'CAFFÈ', w / 2, h / 2 + 11, 18, '#ffe9c766', Math.PI);
  });
}

/** Cover seen from above, in a box 8px larger than the w by h it blocks. */
function paintCover(c, kind, w, h) {
  c.translate(4, 4);
  if (kind === 'table') {
    box(c, 0, 3, w, h, '#0007', 12);
    box(c, 0, 0, w, h, '#a89f8c', 12);
    box(c, 0, 0, w, h - 4, '#e9e2d0', 12);
    for (let x = 6; x < w - 8; x += 16) box(c, x, 1, 8, h - 6, '#b8323f', 1);
    disc(c, w / 2, h / 2 - 2, 7, '#1d7a4a');
    disc(c, w / 2, h / 2 - 3, 4, '#5ad496');
  } else {
    box(c, 0, 3, w, h, '#0007', 4);
    box(c, 0, 0, w, h, '#6d4724', 4);
    box(c, 0, 0, w, h - 4, '#b8834a', 4);
    c.strokeStyle = '#6d4724';
    c.lineWidth = 3;
    c.strokeRect(4, 4, w - 8, h - 12);
    c.beginPath();
    c.moveTo(4, 4);
    c.lineTo(w - 4, h - 8);
    c.stroke();
    c.fillStyle = '#ffffff30';
    c.fillRect(2, 1, w - 4, 1.5);
  }
}

/** The boss facing up, in a 44x54 box whose middle is 5px above his position. */
function paintBoss(c, color) {
  c.translate(22, 32);
  box(c, -17, -4, 34, 24, '#15151c', 8); // suit
  c.strokeStyle = '#ffffff55';
  c.lineWidth = 1;
  c.stroke();
  box(c, -4, -4, 8, 6, '#fff', 1);
  box(c, -2.5, 0, 5, 15, color, 1); // tie
  box(c, 9, -20, 5, 18, '#8a8d99', 1); // pistol
  box(c, 10, -20, 1.5, 18, '#d5d8e2', 0);
  disc(c, 0, -9, 11, '#e8b48c');
  box(c, -6, -8, 12, 3, '#222', 1); // moustache
  box(c, -15, -19, 30, 5, '#22222c', 2); // fedora
  box(c, -9, -29, 18, 12, '#3a3a4a', 4);
  box(c, -9, -22, 18, 3, color, 0);
}


export default {
  id: 'mafia',
  name: 'Italian Mafia Battle',
  icon: '🎩',
  opaque: true,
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
    // Visual only: when each boss last shot and was last hit.
    const shotAt = [-1, -1];
    const hurtAt = [-1, -1];
    let still = null;
    function fire(p) {
      const pl = players[p];
      if (pl.cool > 0 || pl.reload > 0) return;
      const dir = p ? 1 : -1;
      bullets.push({ x: pl.x, y: pl.y + dir * 20, vy: dir * 380, p });
      pl.cool = 0.32;
      shotAt[p] = time;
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
            api.burst(b.x, b.vy > 0 ? c.y : c.y + c.h, '#c28d4b', 7, 'chip');
            api.sfx('hit');
          } else if (Math.abs(b.x - foe.x) < 17 && hi > foe.y - 17 && lo < foe.y + 17) {
            foe.hp--;
            hurtAt[1 - b.p] = time;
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
        still ??= matchMedia('(prefers-reduced-motion: reduce)');
        layer(g, 'mafia|floor', H, (c) => floor(c, W, H), true);
        for (const c of cover) {
          if (c.hp <= 0) continue;
          g.globalAlpha = 0.4 + c.hp * 0.2;
          stamp(g, `mafia|${c.kind}`, c.x + c.w / 2, c.y + c.h / 2, c.w + 8, c.h + 8, (k) => paintCover(k, c.kind, c.w, c.h));
          g.globalAlpha = 1;
        }
        players.forEach((pl, p) => {
          // Team ring under the feet: round for blue, square for red.
          shadow(g, pl.x, pl.y + (p ? -6 : 6), 20, 0.45);
          g.strokeStyle = COLORS[p];
          g.lineWidth = 3;
          g.beginPath();
          if (p) g.roundRect(pl.x - 20, pl.y - 20, 40, 40, 6);
          else g.arc(pl.x, pl.y, 22, 0, 7);
          g.stroke();
          g.save();
          g.translate(pl.x, pl.y);
          if (p) g.rotate(Math.PI);
          const hurt = time - hurtAt[p];
          if (hurt < 0.18 && !still.matches) {
            const s = 0.12 * (1 - hurt / 0.18);
            g.scale(1 + s, 1 - s);
          }
          stamp(g, `mafia|boss|${p}`, 0, -5, 44, 54, (k) => paintBoss(k, COLORS[p]));
          if (time - shotAt[p] < 0.07) {
            glow(g, 11.5, -25, 12, '#ffb03a');
            disc(g, 11.5, -23, 4, '#fff3b0');
          }
          g.restore();
          avatar(g, pl.x - 27, pl.y, 8, p);
        });
        for (const b of bullets) box(g, b.x - 3, b.y - 7, 6, 14, '#ffe36b', 3);
      },
    };
  },
};
