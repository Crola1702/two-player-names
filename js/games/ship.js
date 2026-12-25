import { backdrop, box, clamp, COLORS, disc, dist, layer, shadow, stamp, winnerOf } from '../engine.js';

const WAVES = 20;

/** Deep water with shallows, foam and the islands themselves. Isles stop at their exact radius. */
function sea(c, w, h, isles) {
  backdrop(c, w, h, '#0e3654', '#0e3654', () => {
    const deep = c.createLinearGradient(0, 0, 0, h);
    for (const [at, color] of [[0, '#0e3654'], [0.5, '#17557f'], [1, '#0e3654']]) deep.addColorStop(at, color);
    c.fillStyle = deep;
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffffff12';
    for (let i = 0; i < 60; i++) c.fillRect((i * 137) % w, (i * 89) % h, 8, 1.5);
    isles.forEach(({ x, y, r }, i) => {
      disc(c, x, y, r + 9, '#3a86b866');
      c.strokeStyle = '#ffffff66';
      c.lineWidth = 2;
      c.setLineDash([7, 5]);
      c.beginPath();
      c.arc(x, y, r + 3, 0, 7);
      c.stroke();
      c.setLineDash([]);
      disc(c, x, y, r, '#a98f55');
      disc(c, x, y - 1.5, r - 1.5, '#d9c07a');
      disc(c, x, y, r * 0.62, '#2f7d45');
      disc(c, x - 2, y - 2, r * 0.4, '#3f9b54');
      if (i % 2) rock(c, x, y);
      else palm(c, x, y);
    });
  });
}

function palm(c, x, y) {
  c.fillStyle = '#1f5c33';
  for (let i = 0; i < 5; i++) {
    c.beginPath();
    c.ellipse(x + Math.cos(i * 1.26) * 8, y + Math.sin(i * 1.26) * 8, 10, 3.5, i * 1.26, 0, 7);
    c.fill();
  }
  disc(c, x, y, 3.5, '#7a5433');
}

function rock(c, x, y) {
  disc(c, x + 2, y + 3, 9, '#0005');
  disc(c, x, y, 9, '#777f8c');
  disc(c, x - 2, y - 2, 5, '#a3abb8');
}

/** Hull pointing right, centred in a 48x34 box. The sail is the team's shape. */
function paintShip(c, p) {
  c.translate(24, 17);
  const hull = (s) => {
    c.beginPath();
    c.moveTo(22 * s, 0);
    c.quadraticCurveTo(8 * s, -13 * s, -18 * s, -10 * s);
    c.lineTo(-18 * s, 10 * s);
    c.quadraticCurveTo(8 * s, 13 * s, 22 * s, 0);
  };
  hull(1);
  c.fillStyle = '#5a3620';
  c.fill();
  c.strokeStyle = '#2e1a0e';
  c.lineWidth = 1.5;
  c.stroke();
  hull(0.76);
  c.fillStyle = '#b9854f';
  c.fill();
  c.lineWidth = 2;
  c.strokeStyle = '#fff';
  c.fillStyle = COLORS[p];
  c.beginPath();
  if (p) c.roundRect(-8, -11, 13, 22, 3);
  else c.arc(-1, 0, 10, 0, 7);
  c.fill();
  c.stroke();
  disc(c, -1, 0, 3, '#fff');
}

export default {
  id: 'ship',
  name: 'Ship Battle',
  icon: '⛵',
  opaque: true,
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
    let splashes = []; // visual only: balls that fell into the water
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
          } else if (b.life <= 0) splashes.push({ x: b.x, y: b.y, at: time });
        }
        splashes = splashes.filter((s) => time - s.at < 0.3);
        balls = balls.filter((b) => b.life > 0);
        const [a, b] = ships;
        if (a.hp <= 0 || b.hp <= 0 || time >= 75) api.end(winnerOf(a.hp, b.hp), time >= 75 ? 'Time! Strongest hull wins' : 'Sunk!');
        ships.forEach((s, p) => api.status(p, `Hull ${Math.max(0, Math.round((s.hp / 6) * 100))}% · ${Math.max(0, Math.ceil(75 - time))}s`));
      },
      draw(g) {
        layer(g, 'ship|sea', H, (c) => sea(c, W, H, isles), true);
        g.strokeStyle = '#ffffff30';
        g.lineWidth = 2;
        // One stroke per wave: a single path across the screen is far slower to raster.
        for (let i = 0; i < WAVES; i++) {
          const x = ((i * 137 + 40) % W) + Math.sin(time + i) * 6;
          const y = ((i + 0.5) / WAVES) * H;
          if (isles.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + 16)) continue;
          g.beginPath();
          g.arc(x, y, 9, 0.3, 2.8);
          g.stroke();
        }
        for (const s of splashes) {
          const k = (time - s.at) / 0.3;
          g.strokeStyle = `rgba(220,240,255,${0.8 * (1 - k)})`;
          g.beginPath();
          g.arc(s.x, s.y, 3 + k * 7, 0, 7);
          g.stroke();
        }
        ships.forEach((s, p) => {
          g.save();
          g.translate(s.x, s.y);
          g.rotate(s.a);
          const wake = s.speed / 85;
          if (wake > 0.15) {
            g.strokeStyle = '#ffffff55';
            g.lineWidth = 2;
            g.beginPath();
            for (const side of [-1, 1]) {
              g.moveTo(-18, side * 6);
              g.lineTo(-18 - 26 * wake, side * (8 + 6 * wake));
            }
            g.stroke();
          }
          shadow(g, 0, 0, 17, 0.4);
          stamp(g, `ship|hull|${p}`, 0, 0, 48, 34, (c) => paintShip(c, p));
          g.restore();
          box(g, s.x - 18, s.y + (p ? 22 : -27), 36, 5, '#0008', 2);
          box(g, s.x - 18, s.y + (p ? 22 : -27), Math.max(0, s.hp) * 6, 5, COLORS[p], 2);
        });
        for (const b of balls) {
          shadow(g, b.x + 2, b.y + 4, 3.5, 0.5);
          disc(g, b.x, b.y, 3.5, '#111');
          disc(g, b.x - 1, b.y - 1, 1.2, '#aab');
        }
      },
    };
  },
};
