import { avatar, clamp, COLORS, disc, dist, rand, text, winnerOf } from '../engine.js';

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
  create(api) {
    const { W, H } = api;
    const players = [0, 1].map((p) => ({ x: W / 2, y: p ? H * 0.3 : H * 0.7, hp: 5, kills: 0, safe: 0, cool: 0.5 }));
    let enemies = [];
    let shots = [];
    let time = 0;
    let next = 0.8;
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
            api.burst(e.x, e.y, COLORS[s.p], 6);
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
        g.strokeStyle = '#ffffff10';
        g.lineWidth = 1;
        for (let x = 0; x <= W; x += 40) g.strokeRect(x, 0, 0.5, H);
        for (let y = 0; y <= H; y += 40) g.strokeRect(0, y, W, 0.5);
        for (const e of enemies) {
          disc(g, e.x, e.y, 10, '#8ee04a');
          disc(g, e.x - 4, e.y - 2, 2.5, '#111');
          disc(g, e.x + 4, e.y - 2, 2.5, '#111');
        }
        for (const s of shots) disc(g, s.x, s.y, 4, s.p ? '#ffb3ba' : '#b3dcff');
        players.forEach((pl, p) => {
          if (pl.safe > 0 && Math.floor(pl.safe * 10) % 2) return;
          if (pl.hp > 0) avatar(g, pl.x, pl.y, 14, p);
          text(g, '♥'.repeat(Math.max(0, pl.hp)), pl.x, pl.y + (p ? 23 : -23), 10, '#ff8fa0', p ? Math.PI : 0);
        });
      },
    };
  },
};
