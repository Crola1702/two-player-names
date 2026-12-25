import { avatar, box, clamp, dist } from '../engine.js';

const FALL = 300; // ms a lost tile takes to drop out of sight
const FACES = { solid: ['#4a5590', '#2b3160'], cracked: ['#b98a3c', '#6e4c1c'], going: ['#c0532f', '#73261a'] };

/**
 * Raised stone tile with a side face, cracked unless solid. Plain shapes without overlap: copying a
 * picture of the whole floor costs more than drawing it.
 */
function drawTile(g, x, y, w, h, state) {
  const [top, side] = FACES[state];
  g.fillStyle = top; // square corners: rounded ones on every tile cost milliseconds
  g.fillRect(x + 2, y + 2, w - 4, h - 9);
  g.fillStyle = side;
  g.fillRect(x + 4, y + h - 7, w - 8, 5);
  g.fillStyle = '#ffffff30';
  g.fillRect(x + 7, y + 3, w - 14, 1.5);
  if (state === 'solid') return;
  g.strokeStyle = '#2a1608';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x + w * 0.2, y + h * 0.2);
  g.lineTo(x + w * 0.55, y + h * 0.5);
  g.lineTo(x + w * 0.4, y + h * 0.76);
  g.moveTo(x + w * 0.55, y + h * 0.5);
  g.lineTo(x + w * 0.85, y + h * 0.4);
  if (state === 'going') {
    g.moveTo(x + w * 0.55, y + h * 0.5);
    g.lineTo(x + w * 0.62, y + h * 0.14);
    g.moveTo(x + w * 0.4, y + h * 0.7);
    g.lineTo(x + w * 0.1, y + h * 0.6);
  }
  g.stroke();
}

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
    const look = [{ dx: 0, dy: -1 }, { dx: 0, dy: 1 }];
    const still = !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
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
          if (s.x || s.y) { look[p].dx = s.x; look[p].dy = s.y; }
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
        tiles.forEach((t) => {
          if (!(t.crack > 0)) return;
          t.crack -= dt;
          if (t.crack <= 0) t.fell = performance.now(); // drawing only
        });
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
        const now = performance.now();
        tiles.forEach((t, i) => {
          const x = (i % cols) * tw;
          const y = Math.floor(i / cols) * th;
          const gone = t.crack !== null && t.crack <= 0;
          if (!gone) return drawTile(g, x, y, tw, th, t.crack === null ? 'solid' : t.crack < 0.35 ? 'going' : 'cracked');
          box(g, x + 2, y + 2, tw - 4, th - 4, '#1a1b30');
          box(g, x + 5, y + 7, tw - 10, th - 12, '#05050c', 5);
          const left = still ? 0 : 1 - (now - t.fell) / FALL;
          if (left <= 0) return;
          g.globalAlpha = left;
          drawTile(g, x + (tw * (1 - left)) / 2, y + (th * (1 - left)) / 2, tw * left, th * left, 'going');
          g.globalAlpha = 1;
        });
        players.forEach((pl, p) => avatar(g, pl.x, pl.y, 14, p, look[p]));
      },
    };
  },
};
