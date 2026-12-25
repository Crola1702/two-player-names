import { avatar, backdrop, clamp, COLORS, disc, dist, glow, layer, rand, shadow, stamp, text, winnerOf } from '../engine.js';

const TINT = ['#b3dcff', '#ffb3ba'];

/** Cracked night ground. Fixed scatter: a painter must not draw game random numbers. */
function paintGround(c, W, H) {
  // Looks scattered, but is the same on every repaint.
  const hash = (n) => (Math.sin(n * 127.1) * 43758.5453) % 1;
  const at = (n) => Math.abs(hash(n));
  backdrop(c, W, H, '#1c1f3a', '#141529', () => {
    for (let i = 0; i < 60; i++) {
      c.fillStyle = i % 2 ? '#ffffff07' : '#0000001f';
      c.beginPath();
      c.ellipse(at(i + 1) * W, at(i + 101) * H, 6 + at(i + 201) * 26, 4 + at(i + 301) * 14, at(i + 401) * 3, 0, 7);
      c.fill();
    }
    for (let i = 0; i < 90; i++) { // pebbles
      c.fillStyle = '#0006';
      c.fillRect(at(i + 11) * W, at(i + 511) * H, 3, 3);
      c.fillStyle = '#ffffff1a';
      c.fillRect(at(i + 11) * W, at(i + 511) * H, 3, 1);
    }
    for (let i = 0; i < 18; i++) {
      let x = at(i + 601) * W;
      let y = at(i + 701) * H;
      let dir = at(i + 801) * 7;
      c.beginPath();
      c.moveTo(x, y);
      for (let k = 0; k < 5; k++) {
        dir += hash(i * 7 + k) * 1.3;
        x += Math.cos(dir) * 11;
        y += Math.sin(dir) * 11;
        c.lineTo(x, y);
      }
      c.lineWidth = 2;
      c.strokeStyle = '#000a';
      c.stroke();
      c.lineWidth = 1;
      c.strokeStyle = '#ffffff14';
      c.translate(0, 1.5);
      c.stroke();
      c.translate(0, -1.5);
    }
  });
}

/** Creature of radius 10 facing down the canvas. Frame 1 is squished. */
function paintBlob(c, frame) {
  c.translate(13, 13);
  c.scale(frame ? 1.06 : 0.96, frame ? 0.92 : 1.03);
  disc(c, 0, 0, 10, '#8ee04a');
  disc(c, 0, -1.5, 7.5, '#a9f06a');
  c.lineWidth = 1.5;
  c.strokeStyle = '#1d3a10';
  c.beginPath();
  c.arc(0, 0, 9.5, 0, 7);
  c.stroke();
  for (const s of [-1, 1]) {
    disc(c, s * 3.8, 1.5, 2.8, '#fff');
    disc(c, s * 3.3, 2.3, 1.6, '#111');
    c.beginPath(); // angry brow
    c.moveTo(s * 7, -3.5);
    c.lineTo(s * 1.5, -0.8);
    c.lineWidth = 2;
    c.stroke();
  }
}

export default {
  id: 'assault',
  name: 'Assault Survivor',
  icon: '👾',
  rule: 'Survive the swarm. Outlive your rival, or have more kills after 60s.',
  control: 'Just move. Your blaster aims and fires by itself.',
  help: [
    'Move with your joystick. Your blaster aims at the nearest enemy and fires by itself.',
    'You have 5 hearts. Touching an enemy costs one, then you are safe for a second.',
    'Enemies come in mirrored pairs and get faster. Your shots do not hurt your rival.',
    'If your rival loses all hearts first, you win.',
    'If both are alive after 60 seconds, or both fall at once, most kills wins. Equal is a draw.',
  ],
  controls: ['stick'],
  opaque: true,
  create(api) {
    const { W, H } = api;
    const players = [0, 1].map((p) => ({ x: W / 2, y: p ? H * 0.3 : H * 0.7, hp: 5, kills: 0, safe: 0, cool: 0.5 }));
    let enemies = [];
    let shots = [];
    let time = 0;
    let next = 0.8;
    const still = !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const look = [{ dx: 0, dy: -1 }, { dx: 0, dy: 1 }]; // eyes only
    return {
      update(dt) {
        time += dt;
        next -= dt;
        if (next <= 0) {
          next = Math.max(0.35, 1.4 - time * 0.022);
          const x = rand(0, W);
          const y = Math.random() < 0.5 ? -12 : rand(0, H);
          const side = y < 0 ? x : -12;
          const speed = 34 + time * 0.8 + rand(0, 12);
          // Point-mirrored pair: both players face the same pressure.
          enemies.push({ x: side, y, speed }, { x: W - side, y: H - y, speed });
        }
        players.forEach((pl, p) => {
          const s = api.stick(p);
          if (s.x || s.y) { look[p].dx = s.x; look[p].dy = s.y; }
          pl.x = clamp(pl.x + s.x * 125 * dt, 14, W - 14);
          pl.y = clamp(pl.y + s.y * 125 * dt, 14, H - 14);
          pl.safe -= dt;
          pl.cool -= dt;
          if (pl.cool <= 0) {
            let target = null;
            for (const e of enemies) if (dist(pl, e) < 170 && (!target || dist(pl, e) < dist(pl, target))) target = e;
            if (target) {
              const d = dist(pl, target) || 1;
              shots.push({ x: pl.x, y: pl.y, vx: ((target.x - pl.x) / d) * 320, vy: ((target.y - pl.y) / d) * 320, p, life: 0.7 });
              pl.cool = 0.4;
              api.sfx('shot');
            }
          }
        });
        for (const e of enemies) {
          const [a, b] = players;
          const t = dist(e, a) < dist(e, b) ? a : b;
          const d = dist(e, t) || 1;
          e.x += ((t.x - e.x) / d) * e.speed * dt;
          e.y += ((t.y - e.y) / d) * e.speed * dt;
        }
        for (const s of shots) {
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.life -= dt;
          const e = enemies.find((en) => !en.dead && dist(s, en) < 13);
          if (e && s.life > 0) {
            e.dead = true;
            s.life = 0;
            players[s.p].kills++;
            api.burst(e.x, e.y, COLORS[s.p], 6, 'chip');
          }
        }
        shots = shots.filter((s) => s.life > 0);
        players.forEach((pl) => {
          if (pl.safe > 0) return;
          const e = enemies.find((en) => !en.dead && dist(pl, en) < 23);
          if (!e) return;
          e.dead = true;
          pl.hp--;
          pl.safe = 1;
          api.shake(5);
          api.sfx('hit');
          api.burst(pl.x, pl.y, '#fff', 12);
          api.burst(pl.x, pl.y, '#ffffffaa', 0, 'ring');
        });
        enemies = enemies.filter((e) => !e.dead);
        const [a, b] = players;
        const kills = `Kills ${a.kills} to ${b.kills}`;
        if (a.hp <= 0 || b.hp <= 0) {
          api.end(a.hp > 0 ? 0 : b.hp > 0 ? 1 : winnerOf(a.kills, b.kills), kills);
        } else if (time >= 60) api.end(winnerOf(a.kills, b.kills), kills);
        players.forEach((pl, p) => api.status(p, `${'♥'.repeat(Math.max(0, pl.hp))} · ${pl.kills} kills · ${Math.max(0, Math.ceil(60 - time))}s`));
      },
      draw(g) {
        layer(g, 'assault|ground', H, (c) => paintGround(c, W, H), true);
        const [a, b] = players;
        for (const e of enemies) {
          const t = dist(e, a) < dist(e, b) ? a : b;
          const frame = still ? 0 : Math.floor(time * 6 + e.speed) % 2;
          shadow(g, e.x, e.y + 2, 10, 0.5);
          stamp(g, `assault|blob|${frame}`, e.x, e.y, 26, 26, (c) => paintBlob(c, frame), Math.atan2(e.x - t.x, t.y - e.y));
        }
        g.lineCap = 'round';
        for (const s of shots) {
          glow(g, s.x, s.y, 10, s.p ? '#ff4d5e99' : '#3b9dff99');
          g.strokeStyle = TINT[s.p];
          g.lineWidth = 5;
          g.beginPath();
          g.moveTo(s.x, s.y);
          g.lineTo(s.x - s.vx * 0.028, s.y - s.vy * 0.028);
          g.stroke();
        }
        players.forEach((pl, p) => {
          if (pl.safe > 0 && Math.floor(pl.safe * 10) % 2) return;
          if (pl.hp > 0) avatar(g, pl.x, pl.y, 14, p, look[p]);
          text(g, '♥'.repeat(Math.max(0, pl.hp)), pl.x, pl.y + (p ? 23 : -23), 11, '#ff8fa0', p ? Math.PI : 0);
        });
      },
    };
  },
};
