import { box, clamp, COLORS, disc, dist, text, winnerOf } from '../engine.js';

export default {
  id: 'ship',
  name: 'Ship Battle',
  icon: '⛵',
  rule: 'Sink the other ship. Cannons fire from both sides. 75s limit.',
  control: 'Point the joystick where you want to sail. 💣 fires broadsides.',
  help: [
    'Point the joystick where you want to sail. The ship turns gradually.',
    'Press or hold 💣 to fire from both sides, with a short reload.',
    'Islands stop ships and cannonballs.',
    'Each hit takes about 8% of the hull. Sink your rival to win.',
    'After 75 seconds the stronger hull wins. Equal is a draw.',
  ],
  controls: ['stick', { id: 'fire', label: '💣', aria: 'fire cannons' }],
  create(api) {
    const { W, H } = api;
    const ships = [0, 1].map((p) => ({ x: W / 2, y: p ? 50 : H - 50, a: p ? 0 : Math.PI, hp: 6, cool: 0, speed: 0 }));
    const isles = [[80, H * 0.32, 26], [W * 0.5, H * 0.5, 22]].flatMap(([x, y, r]) =>
      (x === W / 2 ? [{ x, y, r }] : [{ x, y, r }, { x: W - x, y: H - y, r }]));
    let balls = [];
    let time = 0;
    function fire(p) {
      const s = ships[p];
      if (s.cool > 0) return;
      s.cool = 1.1;
      for (const side of [-1, 1]) {
        for (const along of [-9, 9]) {
          const a = s.a + (side * Math.PI) / 2;
          balls.push({ x: s.x + Math.cos(s.a) * along, y: s.y + Math.sin(s.a) * along, vx: Math.cos(a) * 210, vy: Math.sin(a) * 210, p, life: 0.85 });
        }
      }
      api.sfx('boom');
    }
    return {
      press: (p) => fire(p),
      update(dt) {
        time += dt;
        ships.forEach((s, p) => {
          const stick = api.stick(p);
          const power = Math.min(1, Math.hypot(stick.x, stick.y));
          if (power > 0) {
            const turn = Math.atan2(Math.sin(Math.atan2(stick.y, stick.x) - s.a), Math.cos(Math.atan2(stick.y, stick.x) - s.a));
            s.a += clamp(turn, -2.6 * dt, 2.6 * dt);
          }
          s.speed += (power * 85 - s.speed) * Math.min(1, 2 * dt);
          s.x = clamp(s.x + Math.cos(s.a) * s.speed * dt, 18, W - 18);
          s.y = clamp(s.y + Math.sin(s.a) * s.speed * dt, 18, H - 18);
          for (const i of isles) {
            const d = dist(s, i);
            if (d < i.r + 14 && d > 0) {
              s.x = i.x + ((s.x - i.x) / d) * (i.r + 14);
              s.y = i.y + ((s.y - i.y) / d) * (i.r + 14);
            }
          }
          s.cool -= dt;
          if (api.held(p, 'fire')) fire(p);
        });
        for (const b of balls) {
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.life -= dt;
          const foe = ships[1 - b.p];
          if (isles.some((i) => dist(b, i) < i.r)) {
            b.life = 0;
            api.burst(b.x, b.y, '#d9c07a', 5);
          } else if (b.life > 0 && dist(b, foe) < 17) {
            b.life = 0;
            foe.hp -= 0.5;
            api.burst(b.x, b.y, '#ff8a1f', 14);
            api.shake(5);
            api.sfx('hit');
          }
        }
        balls = balls.filter((b) => b.life > 0);
        const [a, b] = ships;
        if (a.hp <= 0 || b.hp <= 0 || time >= 75) api.end(winnerOf(a.hp, b.hp), time >= 75 ? 'Time! Strongest hull wins' : 'Sunk!');
        ships.forEach((s, p) => api.status(p, `Hull ${Math.max(0, Math.round((s.hp / 6) * 100))}% · ${Math.max(0, Math.ceil(75 - time))}s`));
      },
      draw(g) {
        box(g, 0, 0, W, H, '#12466b', 0);
        g.strokeStyle = '#ffffff1c';
        g.lineWidth = 2;
        for (let y = 20; y < H; y += 46) {
          for (let x = ((y / 46) % 2) * 30; x < W; x += 66) {
            g.beginPath();
            g.arc(x + Math.sin(time + y) * 4, y, 9, 0.3, 2.8);
            g.stroke();
          }
        }
        for (const i of isles) {
          disc(g, i.x, i.y, i.r, '#d9c07a');
          disc(g, i.x, i.y, i.r * 0.6, '#3f9b54');
          text(g, '🌴', i.x, i.y, 18);
        }
        ships.forEach((s, p) => {
          g.save();
          g.translate(s.x, s.y);
          g.rotate(s.a);
          g.fillStyle = '#8a5a34';
          g.beginPath();
          g.moveTo(22, 0);
          g.quadraticCurveTo(8, -13, -18, -10);
          g.lineTo(-18, 10);
          g.quadraticCurveTo(8, 13, 22, 0);
          g.fill();
          if (p) box(g, -7, -11, 12, 22, COLORS[p], 2);
          else disc(g, -1, 0, 10, COLORS[p]);
          disc(g, -1, 0, 3, '#fff');
          g.restore();
          box(g, s.x - 18, s.y + (p ? 22 : -27), 36, 5, '#0008', 2);
          box(g, s.x - 18, s.y + (p ? 22 : -27), Math.max(0, s.hp) * 6, 5, COLORS[p], 2);
        });
        for (const b of balls) disc(g, b.x, b.y, 3.5, '#111');
      },
    };
  },
};
