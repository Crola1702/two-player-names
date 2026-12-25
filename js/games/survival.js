import { avatar, box, clamp, dist } from '../engine.js';

export default {
  id: 'survival',
  name: 'Survival Tile',
  icon: '🧱',
  rule: 'Tiles crack and fall. Be the last one standing.',
  control: 'Move with your joystick. Never stop.',
  help: [
    'Every tile you stand on cracks and soon falls. Never stop moving with your joystick.',
    'More tiles crack on their own, in mirrored pairs, faster and faster.',
    'Players bump into each other, so you can push your rival.',
    'Fall down a hole and you lose. Both falling at once is a draw.',
  ],
  controls: ['stick'],
  create(api) {
    const { W, H } = api;
    const cols = 6;
    const rows = Math.floor(H / 58);
    const tw = W / cols;
    const th = H / rows;
    const tiles = Array.from({ length: cols * rows }, () => ({ crack: null }));
    const players = [0, 1].map((p) => ({ x: p ? tw * 1.5 : W - tw * 1.5, y: p ? th * 1.5 : H - th * 1.5 }));
    let time = 0;
    let next = 1.5;
    const crack = (i, t) => { if (tiles[i].crack === null) tiles[i].crack = t; };
    return {
      update(dt) {
        time += dt;
        next -= dt;
        if (next <= 0) {
          next = Math.max(0.18, 1.1 - time * 0.025);
          const solid = tiles.map((t, i) => i).filter((i) => tiles[i].crack === null);
          if (solid.length) {
            // Mirrored pair keeps the map fair for both.
            const i = solid[Math.floor(Math.random() * solid.length)];
            crack(i, 1.4);
            crack(tiles.length - 1 - i, 1.4);
          }
        }
        players.forEach((pl, p) => {
          const s = api.stick(p);
          pl.x = clamp(pl.x + s.x * 135 * dt, 8, W - 8);
          pl.y = clamp(pl.y + s.y * 135 * dt, 8, H - 8);
        });
        const [a, b] = players;
        const d = dist(a, b);
        if (d < 28 && d > 0) {
          const push = (28 - d) / 2;
          const nx = (b.x - a.x) / d;
          const ny = (b.y - a.y) / d;
          a.x = clamp(a.x - nx * push, 8, W - 8);
          a.y = clamp(a.y - ny * push, 8, H - 8);
          b.x = clamp(b.x + nx * push, 8, W - 8);
          b.y = clamp(b.y + ny * push, 8, H - 8);
        }
        const fell = players.map((pl) => {
          const i = Math.floor(pl.y / th) * cols + Math.floor(pl.x / tw);
          crack(i, 0.8);
          return tiles[i].crack <= 0;
        });
        tiles.forEach((t) => { if (t.crack > 0) t.crack -= dt; });
        if (fell[0] || fell[1]) {
          fell.forEach((f, p) => f && api.burst(players[p].x, players[p].y, '#c9a', 20));
          api.shake(8);
          api.sfx('boom');
          api.end(fell[0] && fell[1] ? -1 : fell[0] ? 1 : 0, 'Down the hole!');
        }
        const left = `${tiles.filter((t) => t.crack === null).length} solid tiles left`;
        api.status(0, left);
        api.status(1, left);
      },
      draw(g) {
        tiles.forEach((t, i) => {
          const x = (i % cols) * tw;
          const y = Math.floor(i / cols) * th;
          if (t.crack !== null && t.crack <= 0) return box(g, x + 2, y + 2, tw - 4, th - 4, '#06060f');
          const cracking = t.crack !== null;
          box(g, x + 2, y + 2, tw - 4, th - 4, cracking ? (t.crack < 0.35 ? '#c0532f' : '#b98a3c') : '#4a5590');
          if (cracking) {
            g.strokeStyle = '#2a1608';
            g.lineWidth = 2;
            g.beginPath();
            g.moveTo(x + tw * 0.2, y + th * 0.2);
            g.lineTo(x + tw * 0.55, y + th * 0.5);
            g.lineTo(x + tw * 0.4, y + th * 0.8);
            g.moveTo(x + tw * 0.55, y + th * 0.5);
            g.lineTo(x + tw * 0.85, y + th * 0.4);
            g.stroke();
          }
        });
        players.forEach((pl, p) => avatar(g, pl.x, pl.y, 14, p));
      },
    };
  },
};
