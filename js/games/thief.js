import { avatar, box, bump, clamp, COLORS, disc, NAMES, text, W, winnerOf } from '../engine.js';

export const TURNS = 4; // even, so each player is the thief twice
const TURN = 25;
const RANGE = 135;
const HALF = 0.55; // half angle of the flashlight, radians
export const CATCH = 0.4; // seconds in the light
const PR = 11;
const EXIT = 34;

/** Distance along the unit ray to an [x, y, w, h] rectangle, or Infinity. */
export function rayRect(ox, oy, dx, dy, [x, y, w, h]) {
  let near = 0;
  let far = Infinity;
  for (const [o, d, lo, hi] of [[ox, dx, x, x + w], [oy, dy, y, y + h]]) {
    if (!d) {
      if (o < lo || o > hi) return Infinity;
      continue;
    }
    const a = (lo - o) / d;
    const b = (hi - o) / d;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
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
  return Math.min(RANGE, ...walls.map((w) => rayRect(o.x, o.y, dx, dy, w)), ...smokes.map((s) => rayCircle(o.x, o.y, dx, dy, s)));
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

export default {
  id: 'thief',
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
        box(g, 0, 0, W, H, '#1a1c33', 0);
        for (let y = 0; y < H; y += 40) for (let x = (y / 40) % 2 ? 40 : 0; x < W; x += 80) box(g, x, y, 40, 40, '#1f2240', 0);
        for (const p of [0, 1]) {
          box(g, W / 2 - 55, exitY(p), 110, EXIT, p === t ? '#2fbf7155' : '#ffffff0a', 4);
          if (p === t) text(g, 'EXIT', W / 2, exitY(p) + EXIT / 2, 16, '#8dffb8', p ? Math.PI : 0);
        }
        // Flashlight cone, cut by walls and smoke.
        g.fillStyle = meter > 0 ? '#ff6b6b77' : '#fff3a855';
        g.beginPath();
        g.moveTo(guard.x, guard.y);
        for (let i = 0; i <= 40; i++) {
          const a = guard.a - HALF + (i / 40) * HALF * 2;
          const d = lightReach(guard, a, walls, smokes);
          g.lineTo(guard.x + Math.cos(a) * d, guard.y + Math.sin(a) * d);
        }
        g.fill();
        for (const [x, y, w, h] of walls) {
          box(g, x, y, w, h, '#8d93c4', 3);
          box(g, x + 2, y + 2, w - 4, h - 4, '#565c8f', 2);
        }
        for (const l of loot) {
          // Vases are worth 1, framed paintings 2, the gem 4.
          text(g, l.gem ? '💎' : l.value > 1 ? '🖼️' : '🏺', l.x, l.y + 1, l.gem ? 24 : 18, '#fff', t ? Math.PI : 0);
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
