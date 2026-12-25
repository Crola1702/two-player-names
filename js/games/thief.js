import { avatar, backdrop, box, bump, cached, clamp, COLORS, disc, layer, NAMES, shadow, text, W, winnerOf } from '../engine.js';

export const TURNS = 4; // even, so each player is the thief twice
const TURN = 25;
const RANGE = 135;
const HALF = 0.55; // half angle of the flashlight, radians
export const CATCH = 0.4; // seconds in the light
const PR = 11;
const EXIT = 34;

/** Distance along the unit ray to an [x, y, w, h] rectangle, or Infinity. */
export function rayRect(ox, oy, dx, dy, [x, y, w, h]) {
  // One block per axis and no arrays: this runs for every ray and wall on every frame.
  let near = 0;
  let far = Infinity;
  if (dx) {
    const a = (x - ox) / dx;
    const b = (x + w - ox) / dx;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  } else if (ox < x || ox > x + w) return Infinity;
  if (dy) {
    const a = (y - oy) / dy;
    const b = (y + h - oy) / dy;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  } else if (oy < y || oy > y + h) return Infinity;
  return near <= far ? near : Infinity;
}
function rayCircle(ox, oy, dx, dy, c) {
  const x = ox - c.x;
  const y = oy - c.y;
  const b = x * dx + y * dy;
  const k = x * x + y * y - c.r * c.r;
  if (k <= 0) return 0;
  const disc2 = b * b - k;
  return disc2 < 0 || b > 0 ? Infinity : -b - Math.sqrt(disc2);
}
/** How far the light travels at this angle before a wall or a smoke cloud stops it. */
export function lightReach(o, angle, walls, smokes = []) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let d = RANGE;
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    // A wall out of range cannot shorten the ray.
    const nx = Math.max(w[0] - o.x, 0, o.x - w[0] - w[2]);
    const ny = Math.max(w[1] - o.y, 0, o.y - w[1] - w[3]);
    if (nx * nx + ny * ny < (RANGE + 1) ** 2) d = Math.min(d, rayRect(o.x, o.y, dx, dy, w));
  }
  for (let i = 0; i < smokes.length; i++) d = Math.min(d, rayCircle(o.x, o.y, dx, dy, smokes[i]));
  return d;
}
/** Is the thief inside the cone with a clear line of sight from the guard? */
export function seen(guard, thief, walls, smokes = []) {
  const x = thief.x - guard.x;
  const y = thief.y - guard.y;
  const d = Math.hypot(x, y);
  const off = Math.atan2(y, x) - guard.a;
  if (d > RANGE || Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > HALF) return false;
  return lightReach(guard, Math.atan2(y, x), walls, smokes) >= d;
}

/** Loot and turns: banked loot counts, carried loot is lost when the turn ends. */
export const newMatch = () => ({ turn: 0, scores: [0, 0], carried: 0 });
export const thiefOf = (m) => m.turn % 2;
export function bank(m) {
  const got = m.carried;
  m.scores[thiefOf(m)] += got;
  m.carried = 0;
  return got;
}
/** Returns null while turns remain, otherwise the winner (-1 for a draw). */
export function nextTurn(m) {
  m.carried = 0;
  m.turn++;
  return m.turn < TURNS ? null : winnerOf(...m.scores);
}

/** Walls and loot, mirrored both ways so that neither end of the museum is better. */
export function museum(H) {
  const walls = [[52, H * 0.22, 68, 14], [52, H * 0.22, 14, H * 0.12], [0, H * 0.43, 58, 14], [104, H * 0.36, 14, H * 0.1]]
    .flatMap(([x, y, w, h]) => [[x, y, w, h], [W - x - w, y, w, h]])
    .flatMap(([x, y, w, h]) => [[x, y, w, h], [x, H - y - h, w, h]]);
  walls.push([W / 2 - 34, H / 2 - 40, 68, 14], [W / 2 - 34, H / 2 + 26, 68, 14]);
  const quarter = [[28, 0.13], [88, 0.3], [30, 0.34], [146, 0.19]];
  const loot = quarter.flatMap(([x, f]) => [[x, H * f], [W - x, H * f], [x, H * (1 - f)], [W - x, H * (1 - f)]])
    .map(([x, y]) => ({ x, y }));
  loot.push({ x: W / 2, y: H / 2, gem: true });
  return { walls, loot };
}

/** Museum parquet, two rugs and the ring of the gem's plinth. */
function floor(c, w, h) {
  backdrop(c, w, h, '#2b211f', '#2b211f', () => {
    for (let y = 0; y < h; y += 40) {
      for (let x = 0; x < w; x += 40) {
        const flat = ((x + y) / 40) % 2;
        for (let i = 0; i < 4; i++) box(c, x + (flat ? 0 : i * 10), y + (flat ? i * 10 : 0), flat ? 39 : 9, flat ? 9 : 39, i % 2 ? '#342724' : '#3a2c27', 1);
      }
    }
    for (const y of [h * 0.3, h * 0.7]) {
      box(c, w / 2 - 70, y - 30, 140, 60, '#35294a', 6);
      c.strokeStyle = '#8d7bb055';
      c.lineWidth = 2;
      c.strokeRect(w / 2 - 63, y - 23, 126, 46);
    }
    disc(c, w / 2, h / 2, 22, '#1d1716');
    disc(c, w / 2, h / 2, 17, '#4a3a5e');
  });
}

/** Vase, framed painting or gem in a 30x30 box. */
function paintLoot(c, kind) {
  c.translate(15, 15);
  c.lineWidth = 1.5;
  c.strokeStyle = '#000a';
  if (kind === 'painting') {
    box(c, -11, -9, 22, 18, '#e8b84a', 2);
    c.strokeRect(-11, -9, 22, 18);
    box(c, -8, -6, 16, 12, '#8fd3f4', 0);
    box(c, -8, 1, 16, 5, '#4fa85f', 0);
    disc(c, 3, -2, 2.5, '#fff1a0');
    return;
  }
  c.beginPath();
  if (kind === 'vase') {
    c.moveTo(-4, -11);
    c.lineTo(4, -11);
    c.lineTo(3, -6);
    c.bezierCurveTo(12, -1, 9, 9, 4, 11);
    c.lineTo(-4, 11);
    c.bezierCurveTo(-9, 9, -12, -1, -3, -6);
    c.closePath();
    c.fillStyle = '#e07a4a';
    c.fill();
    c.stroke();
    box(c, -8, 0, 16, 3, '#ffe1b0', 0);
    box(c, -5, -12, 10, 3, '#b8532f', 1);
    return;
  }
  c.moveTo(0, 13);
  c.lineTo(-13, -3);
  c.lineTo(-7, -11);
  c.lineTo(7, -11);
  c.lineTo(13, -3);
  c.closePath();
  c.fillStyle = '#56e0ff';
  c.fill();
  c.stroke();
  c.strokeStyle = '#ffffffcc';
  c.beginPath();
  c.moveTo(-13, -3);
  c.lineTo(13, -3);
  c.moveTo(-5, -3);
  c.lineTo(0, 13);
  c.lineTo(5, -3);
  c.stroke();
}

/** Flashlight falloff around 0, 0, built once. It stays visible up to the very end of its range. */
function lightFill(g, color) {
  const f = g.createRadialGradient(0, 0, 0, 0, 0, RANGE);
  f.addColorStop(0, `${color}cc`);
  f.addColorStop(1, `${color}4d`);
  return f;
}

export default {
  id: 'thief',
  opaque: true,
  name: 'Guard and Thief',
  icon: '🔦',
  rule: 'Steal the art and get out before the flashlight finds you. 4 turns, roles swap.',
  control: 'Joystick to move. ⚡ drops smoke (thief) or sprints (guard).',
  help: [
    'You take turns as thief and guard, twice each. The banner shows who is who.',
    'Thief: grab loot, then walk into your EXIT to bank it. Vases are worth 1, far paintings 2, the gem 4.',
    'Loot you carry slows you down, and it is lost if you are caught or time runs out.',
    'Stay out of the flashlight: about half a second in it and you are caught. Walls hide you.',
    'Thief ⚡ drops smoke that blocks the light, twice a turn. Guard ⚡ is a short sprint.',
    'Turns last 25 seconds. Most banked loot after 4 turns wins. Equal loot is a draw.',
  ],
  controls: ['stick', { id: 'act', label: '⚡', aria: 'smoke or sprint' }],
  create(api) {
    const { H } = api;
    const { walls, loot: spots } = museum(H);
    const m = newMatch();
    let thief;
    let guard;
    let loot;
    let smokes;
    let time;
    let meter;
    let wait;
    let message;
    let over = false;
    let lights = null; // made on the first draw
    let started = false; // the banner would collide with the countdown digits
    const exitY = (p) => (p ? 0 : H - EXIT);
    const reset = () => {
      const t = thiefOf(m);
      const dir = t ? 1 : -1; // from the thief's end towards the far side
      thief = { x: W / 2, y: t ? 20 : H - 20, smoke: 2 };
      guard = { x: W / 2, y: t ? H - 24 : 24, a: -dir * (Math.PI / 2), cool: 0, sprint: 0 };
      loot = spots.map((s) => ({ ...s, value: s.gem ? 4 : (s.y - H / 2) * dir > 0 ? 2 : 1 }));
      smokes = [];
      time = TURN;
      meter = 0;
      wait = 2.5;
      message = '';
    };
    reset();
    const walk = (o, s, speed, dt) => {
      o.x = clamp(o.x + s.x * speed * dt, PR, W - PR);
      o.y = clamp(o.y + s.y * speed * dt, PR, H - PR);
      for (const w of walls) bump(o, PR, w);
    };
    const finish = (why) => {
      message = why;
      over = true;
      wait = 2;
    };
    return {
      press(p) {
        if (wait > 0) return;
        if (p === thiefOf(m)) {
          if (!thief.smoke) return;
          thief.smoke--;
          smokes.push({ x: thief.x, y: thief.y, r: 34, life: 3 });
          api.sfx('shot');
        } else if (guard.cool <= 0) {
          guard.sprint = 0.7;
          guard.cool = 4;
          api.sfx('tap');
        }
      },
      update(dt) {
        started = true;
        const t = thiefOf(m);
        if (wait > 0) {
          wait -= dt;
          if (wait <= 0 && over) {
            over = false;
            if (m.turn + 1 < TURNS) {
              nextTurn(m);
              reset();
            } else {
              wait = Infinity; // the board stays frozen behind the result
              api.end(nextTurn(m), `Loot ${m.scores[0]} to ${m.scores[1]}`);
            }
          }
        } else {
          time -= dt;
          walk(thief, api.stick(t), Math.max(64, 98 - m.carried * 4), dt);
          const s = api.stick(1 - t);
          guard.sprint -= dt;
          guard.cool -= dt;
          walk(guard, s, guard.sprint > 0 ? 140 : 68, dt);
          if (Math.hypot(s.x, s.y) > 0.2) {
            // The flashlight turns slowly towards where the guard is heading.
            const off = Math.atan2(s.y, s.x) - guard.a;
            guard.a += clamp(Math.atan2(Math.sin(off), Math.cos(off)), -2.6 * dt, 2.6 * dt);
          }
          for (const c of smokes) c.life -= dt;
          smokes = smokes.filter((c) => c.life > 0);
          loot = loot.filter((l) => {
            if (Math.hypot(l.x - thief.x, l.y - thief.y) > PR + 9) return true;
            m.carried += l.value;
            api.burst(l.x, l.y, '#ffe36b', 8);
            api.sfx('good');
            return false;
          });
          if (m.carried && (t ? thief.y < EXIT : thief.y > H - EXIT) && Math.abs(thief.x - W / 2) < 55) {
            api.burst(thief.x, thief.y, COLORS[t], 24);
            api.sfx('go');
            bank(m);
          }
          const lit = seen(guard, thief, walls, smokes);
          meter = Math.max(0, meter + (lit ? dt : -dt * 0.5));
          const touched = Math.hypot(guard.x - thief.x, guard.y - thief.y) < PR * 2;
          if (meter >= CATCH || touched) {
            api.shake(8);
            api.sfx('bad');
            api.burst(thief.x, thief.y, '#fff', 22);
            finish('CAUGHT!');
          } else if (time <= 0) finish('TIME UP');
          else if (!loot.length && !m.carried) finish('CLEANED OUT');
        }
        for (const p of [0, 1]) {
          const job = p === thiefOf(m)
            ? `THIEF · bag ${m.carried} · smoke ${thief.smoke}`
            : `GUARD · sprint ${guard.cool > 0 ? Math.ceil(guard.cool) + 's' : 'ready'}`;
          api.status(p, `${job} · ${m.scores[p]}:${m.scores[1 - p]} · ${Math.max(0, Math.ceil(time))}s`);
        }
      },
      draw(g) {
        const t = thiefOf(m);
        layer(g, 'thief|floor', H, (c) => floor(c, W, H), true);
        for (const p of [0, 1]) {
          box(g, W / 2 - 55, exitY(p), 110, EXIT, p === t ? '#2fbf7155' : '#ffffff0a', 4);
          if (p === t) text(g, 'EXIT', W / 2, exitY(p) + EXIT / 2, 16, '#8dffb8', p ? Math.PI : 0);
        }
        // Flashlight cone, cut by walls and smoke.
        lights ||= [lightFill(g, '#fff3a8'), lightFill(g, '#ff6b6b')];
        g.save();
        g.translate(guard.x, guard.y);
        g.fillStyle = lights[meter > 0 ? 1 : 0];
        g.beginPath();
        g.moveTo(0, 0);
        for (let i = 0; i <= 40; i++) {
          const a = guard.a - HALF + (i / 40) * HALF * 2;
          const d = lightReach(guard, a, walls, smokes);
          g.lineTo(Math.cos(a) * d, Math.sin(a) * d);
        }
        g.fill();
        g.restore();
        // Plain rectangles: too many walls for a stamp or a rounded box each.
        for (const [x, y, w, h] of walls) {
          g.fillStyle = '#4a5080';
          g.fillRect(x, y, w, h);
          g.fillStyle = '#aab0dc';
          g.fillRect(x, y, w, h - 4);
          g.fillStyle = '#7a81b4';
          g.fillRect(x + 2, y + 2, w - 4, h - 8);
        }
        // One cache lookup per kind, used at once: there are 33 pieces of loot.
        for (const kind of ['vase', 'painting', 'gem']) {
          const size = kind === 'gem' ? 30 : 24;
          let art = null;
          for (const l of loot) {
            if ((l.gem ? 'gem' : l.value > 1 ? 'painting' : 'vase') !== kind) continue;
            art ||= cached(g, `thief|${kind}`, size, size, (c) => {
              shadow(c, size / 2, size / 2 + 3, size * 0.38, 0.5);
              c.scale(size / 30, size / 30);
              paintLoot(c, kind);
            });
            if (t) {
              g.save();
              g.translate(l.x, l.y);
              g.rotate(Math.PI);
              g.drawImage(art, -size / 2, -size / 2, size, size);
              g.restore();
            } else g.drawImage(art, l.x - size / 2, l.y - size / 2, size, size);
          }
        }
        for (const c of smokes) {
          g.globalAlpha = Math.min(0.85, c.life);
          for (let i = 0; i < 6; i++) disc(g, c.x + Math.cos(i) * 17, c.y + Math.sin(i) * 17, 19, '#b9bfd6');
          g.globalAlpha = 1;
        }
        avatar(g, guard.x, guard.y, PR + 1, 1 - t);
        text(g, '👮', guard.x, guard.y - (t ? -22 : 22), 18, '#fff', t ? 0 : Math.PI);
        avatar(g, thief.x, thief.y, PR + 1, t);
        text(g, '🥷', thief.x, thief.y - (t ? 22 : -22), 18, '#fff', t ? Math.PI : 0);
        if (meter > 0) {
          box(g, thief.x - 18, thief.y - 3 + (t ? 36 : -36), 36, 6, '#000a', 3);
          box(g, thief.x - 18, thief.y - 3 + (t ? 36 : -36), 36 * Math.min(1, meter / CATCH), 6, '#ff4d4d', 3);
        }
        if (started && wait > 0 && wait < Infinity) {
          for (const p of [0, 1]) {
            g.save();
            g.translate(W / 2, H / 2);
            if (p) g.rotate(Math.PI);
            box(g, -150, 30, 300, 74, '#0b0c1aee', 14);
            text(g, over ? message : p === t ? 'YOU ARE THE THIEF' : 'YOU ARE THE GUARD', 0, 55, 22, COLORS[p]);
            text(g, over ? `${NAMES[0]} ${m.scores[0]} · ${NAMES[1]} ${m.scores[1]}` : `Turn ${m.turn + 1} of ${TURNS}`, 0, 84, 15);
            g.restore();
          }
        }
      },
    };
  },
};
