import { avatar, backdrop, box, clamp, COLORS, layer, stamp, text, W, winnerOf } from '../engine.js';

export const PR = 12;
export const SPEED = 140; // walking speed
export const SUDDEN = 45;
const CAP = 70;
export const DASH = { time: 0.3, cool: 1.4, speed: 360 };
const EDGE = 12;
const THICK = 7; // half depth of a line of spikes
const DASHES = [10, 6];

/** Longest walk along a side of length `len` to reach one of the two gaps at f and 1 - f. */
export const travel = (len, f) => len * Math.max(f, 0.5 - f);

/**
 * Wave number n for a w by h arena. A line with axis 'x' moves along x and has its gaps at y
 * positions. All lines on one axis share their gaps, so a player standing in a gap is safe from
 * every one of them, and both gap sets are symmetric so neither end is favoured.
 */
export function makeWave(n, sudden, w, h, rnd = Math.random) {
  const speed = Math.min(230, 140 + n * 6);
  if (sudden) {
    // No gaps: two lines too close together for one dash.
    const axis = rnd() < 0.5 ? 'x' : 'y';
    const lines = [{ axis, dir: 1, delay: 0 }, { axis, dir: -1, delay: 0 }, { axis, dir: 1, delay: 0.5 }, { axis, dir: -1, delay: 0.5 }];
    return { lines, gaps: { x: [], y: [] }, gapW: 0, warn: 0.9, speed: 230 };
  }
  const kind = n < 3 ? 'side' : n < 7 ? (n % 2 ? 'ends' : 'sides') : ['cross', 'ends', 'sides'][n % 3];
  const axes = kind === 'cross' ? ['x', 'y'] : kind === 'ends' ? ['y'] : ['x'];
  const dirs = kind === 'side' ? [rnd() < 0.5 ? 1 : -1] : [1, -1];
  const gaps = { x: [], y: [] };
  let dist = 0;
  for (const axis of axes) {
    const len = axis === 'x' ? h : w; // the side the gaps sit on
    const f = 0.18 + rnd() * 0.14;
    gaps[axis] = [len * f, len * (1 - f)];
    dist = Math.hypot(dist, travel(len, f));
  }
  return {
    lines: axes.flatMap((axis) => dirs.map((dir) => ({ axis, dir, delay: 0 }))),
    gaps,
    gapW: Math.max(48, 84 - n * 3),
    warn: dist / SPEED + Math.max(0.3, 0.9 - n * 0.05), // walking time plus reaction slack
    speed,
  };
}

/** Where a line is, `t` seconds after its wave began, or null before it leaves the wall. */
export function linePos(wave, line, t, w, h) {
  const run = (t - wave.warn - line.delay) * wave.speed;
  const len = line.axis === 'x' ? w : h;
  if (run < 0 || run > len) return null;
  return line.dir > 0 ? run : len - run;
}
export const inGap = (wave, axis, at) => wave.gaps[axis].some((c) => Math.abs(at - c) <= wave.gapW / 2 - PR * 0.6);
export function struck(wave, line, t, pl, w, h) {
  const pos = linePos(wave, line, t, w, h);
  if (pos === null) return false;
  const along = line.axis === 'x' ? pl.x : pl.y;
  const across = line.axis === 'x' ? pl.y : pl.x;
  return Math.abs(along - pos) < THICK + PR * 0.7 && !inGap(wave, line.axis, across);
}
export const waveEnd = (wave, w, h) => wave.warn + Math.max(...wave.lines.map((l) => l.delay + (l.axis === 'x' ? w : h) / wave.speed));

/** Stone floor inside a bevelled frame, which turns red in sudden death. */
function paintRoom(c, width, H, sudden) {
  const w = width - EDGE * 2;
  const h = H - EDGE * 2;
  c.fillStyle = sudden ? '#5c2230' : '#585d76';
  c.fillRect(0, 0, width, H);
  c.translate(EDGE, EDGE);
  backdrop(c, w, h, '#24263f', '#1e2036', () => {
    for (let row = 0; row * 36 < h; row++) {
      for (let x = row % 2 ? -26 : 0; x < w; x += 52) {
        const shade = (row * 7 + Math.floor(x / 52) * 3 + 20) % 3;
        c.fillStyle = ['#ffffff05', '#ffffff0b', '#00000018'][shade];
        c.fillRect(x + 1, row * 36 + 1, 50, 34);
        c.fillStyle = '#0005';
        c.fillRect(x + 1, row * 36 + 35, 50, 1);
      }
    }
  });
  c.lineWidth = 2;
  c.strokeStyle = '#0009';
  c.strokeRect(-1, -1, w + 2, h + 2);
  c.strokeStyle = sudden ? '#ff8a95' : '#a4aac8';
  c.strokeRect(-EDGE + 2, -EDGE + 2, width - 4, H - 4);
}

/** One spike pointing along +x: two-tone blade, shadow and red backing. */
function paintSpike(c, turn) {
  const tri = (x, y) => {
    c.beginPath();
    c.moveTo(THICK + 4 + x, y);
    c.lineTo(-THICK + x, -7 + y);
    c.lineTo(-THICK + x, 7 + y);
    c.closePath();
  };
  c.translate(12, 12);
  c.rotate((turn * Math.PI) / 2);
  c.fillStyle = '#0008';
  tri(1.5, 1.5);
  c.fill();
  c.fillStyle = '#f6f8ff';
  tri(0, 0);
  c.fill();
  c.fillStyle = '#aab3da';
  c.beginPath();
  c.moveTo(THICK + 4, 0);
  c.lineTo(-THICK, 7);
  c.lineTo(-THICK, 0);
  c.fill();
  c.fillStyle = '#ff5d6c';
  c.fillRect(-THICK - 3, -7, 4, 14);
}

export default {
  id: 'spikes',
  name: 'Spike Attacks',
  icon: '🔺',
  rule: 'Spike walls sweep the room. Find the gap or jump. Last one standing wins.',
  control: 'Joystick to move, 💨 to dash over spikes.',
  help: [
    'Spikes sweep across the room. Arrows warn you and green lanes show where the gaps will be.',
    'Stand in a gap, or press 💨 to leap over the spikes. The leap needs a moment to recharge.',
    'You can shove each other, and a leap shoves harder.',
    'You have 3 lives and are safe for a second after a hit. Last one standing wins.',
    'After 45 seconds the gaps close. At 70 seconds more lives wins. Equal lives is a draw.',
  ],
  controls: ['stick', { id: 'dash', label: '💨', aria: 'dash' }],
  opaque: true,
  create(api) {
    const { W: width, H } = api;
    const w = width - EDGE * 2;
    const h = H - EDGE * 2;
    const players = [0, 1].map((p) => ({ x: w / 2 + (p ? 40 : -40), y: p ? h * 0.3 : h * 0.7, vx: 0, vy: 0, lives: 3, safe: 0, dash: 0, cool: 0, dx: 0, dy: p ? 1 : -1 }));
    let time = 0;
    let n = 0;
    let t = -0.6;
    let wave = makeWave(0, false, w, h);
    return {
      press(p) {
        const pl = players[p];
        if (pl.cool > 0) return;
        const s = api.stick(p);
        const m = Math.hypot(s.x, s.y);
        if (m > 0.2) { pl.dx = s.x / m; pl.dy = s.y / m; }
        pl.dash = DASH.time;
        pl.cool = DASH.cool;
        api.sfx('shot');
      },
      update(dt) {
        time += dt;
        t += dt;
        if (t > waveEnd(wave, w, h) + 0.2) {
          wave = makeWave(++n, time > SUDDEN, w, h);
          t = 0;
          api.sfx('tap');
        }
        players.forEach((pl, p) => {
          const s = api.stick(p);
          const m = Math.hypot(s.x, s.y);
          if (m > 0.2) { pl.dx = s.x / m; pl.dy = s.y / m; }
          const leaping = pl.dash > 0;
          pl.dash -= dt;
          if (leaping && pl.dash <= 0) api.burst(pl.x + EDGE, pl.y + EDGE, '#cfd4f066', 0, 'ring');
          pl.cool -= dt;
          pl.safe -= dt;
          const vx = pl.dash > 0 ? pl.dx * DASH.speed : s.x * SPEED;
          const vy = pl.dash > 0 ? pl.dy * DASH.speed : s.y * SPEED;
          pl.x = clamp(pl.x + (vx + pl.vx) * dt, PR, w - PR);
          pl.y = clamp(pl.y + (vy + pl.vy) * dt, PR, h - PR);
          pl.vx *= Math.exp(-8 * dt);
          pl.vy *= Math.exp(-8 * dt);
        });
        const [a, b] = players;
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        if (d < PR * 2) {
          const nx = d ? (b.x - a.x) / d : 1;
          const ny = d ? (b.y - a.y) / d : 0;
          const push = (PR * 2 - d) / 2;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
          // A leaping player shoves the other one.
          if (a.dash > 0) { b.vx += nx * 90; b.vy += ny * 90; }
          if (b.dash > 0) { a.vx -= nx * 90; a.vy -= ny * 90; }
        }
        players.forEach((pl, p) => {
          if (pl.safe > 0 || pl.dash > 0 || !wave.lines.some((l) => struck(wave, l, t, pl, w, h))) return;
          pl.lives--;
          pl.safe = 1.1;
          api.shake(7);
          api.sfx('boom');
          api.burst(pl.x + EDGE, pl.y + EDGE, COLORS[p], 20);
        });
        if (a.lives <= 0 || b.lives <= 0 || time >= CAP) api.end(winnerOf(a.lives, b.lives), `Lives ${Math.max(0, a.lives)} to ${Math.max(0, b.lives)}`);
        players.forEach((pl, p) => api.status(p, `${'♥'.repeat(Math.max(0, pl.lives))} · ${pl.cool > 0 ? 'recharging' : 'LEAP READY'} · ${time > SUDDEN ? 'SUDDEN DEATH' : `wave ${n + 1}`}`));
      },
      draw(g) {
        const sudden = time > SUDDEN;
        layer(g, `spikes|room|${sudden}`, H, (c) => paintRoom(c, width, H, sudden), true);
        g.save();
        g.translate(EDGE, EDGE);
        const warning = t >= 0 && t < wave.warn;
        if (warning) {
          for (const c of wave.gaps.x) box(g, 0, c - wave.gapW / 2, w, wave.gapW, '#4dff9a2a', 0);
          for (const c of wave.gaps.y) box(g, c - wave.gapW / 2, 0, wave.gapW, h, '#4dff9a2a', 0);
          g.strokeStyle = '#4dff9aaa';
          g.lineWidth = 2;
          g.setLineDash(DASHES);
          g.beginPath();
          for (const side of [-1, 1]) {
            for (const c of wave.gaps.x) { g.moveTo(0, c + (side * wave.gapW) / 2); g.lineTo(w, c + (side * wave.gapW) / 2); }
            for (const c of wave.gaps.y) { g.moveTo(c + (side * wave.gapW) / 2, 0); g.lineTo(c + (side * wave.gapW) / 2, h); }
          }
          g.stroke();
          g.setLineDash([]);
        }
        for (const line of wave.lines) {
          const x = line.axis === 'x';
          const len = x ? w : h;
          const side = x ? h : w;
          const pos = linePos(wave, line, t, w, h);
          if (warning && Math.floor(t * 8) % 2 === 0) {
            const at = line.dir > 0 ? 16 : len - 16;
            const arrow = x ? (line.dir > 0 ? '▶' : '◀') : (line.dir > 0 ? '▼' : '▲');
            for (let k = 1; k < 6; k++) {
              const across = (side * k) / 6;
              text(g, arrow, x ? at : across, x ? across : at, 22, '#ff5d6c');
            }
          }
          if (pos === null) continue;
          const turn = (x ? 0 : 1) + (line.dir > 0 ? 0 : 2);
          const paintTurned = (c) => paintSpike(c, turn);
          for (let at = 7; at < side; at += 14) {
            if (wave.gaps[line.axis].some((c) => Math.abs(at - c) < wave.gapW / 2 + 4)) continue;
            stamp(g, `spikes|spike|${turn}`, x ? pos : at, x ? at : pos, 24, 24, paintTurned);
          }
        }
        players.forEach((pl, p) => {
          if (pl.safe > 0 && Math.floor(pl.safe * 10) % 2) return;
          const up = pl.dash > 0;
          // "Up" is away from the ground as its owner sees it; the shadow stays on the spot.
          const lift = up ? 4 + 8 * Math.sin(Math.PI * clamp(1 - pl.dash / DASH.time, 0, 1)) : 0;
          avatar(g, pl.x, pl.y + (p ? lift : -lift), up ? PR * 1.35 : PR, p, { dx: pl.dx, dy: pl.dy, lift });
          text(g, '♥'.repeat(Math.max(0, pl.lives)), pl.x, pl.y + (p ? 22 : -22), 11, '#ff8fa0', p ? Math.PI : 0);
        });
        g.restore();
      },
    };
  },
};
