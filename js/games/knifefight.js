import { avatar, backdrop, box, COLORS, disc, layer, NAMES, text, winnerOf } from '../engine.js';

/** Dark plank floor around the mat: the outside of the ring stays quiet. */
function dojo(c, w, h) {
  backdrop(c, w, h, '#2b2034', '#2b2034', () => {
    for (let x = 0; x < w; x += 40) {
      c.fillStyle = (x / 40) % 2 ? '#2f2238' : '#271c30';
      c.fillRect(x, 0, 39, h);
      c.fillStyle = '#0005';
      c.fillRect(x, (x * 11) % h, 39, 2);
    }
  });
}

export const R = 21; // body radius
export const REACH = 66;
const HP = 3;
const LUNGE = 240; // the stab steps forward, which is what catches a landing dodger
export const ROUND = 25;
/** Seconds each state lasts, and what follows it. */
export const MOVES = {
  windup: [0.3, 'strike'], strike: [0.1, 'recover'], recover: [0.3, 'idle'],
  parry: [0.24, 'whiff'], whiff: [0.45, 'idle'],
  dash: [0.18, 'land'], land: [0.45, 'idle'],
  stun: [0.8, 'idle'], hurt: [0.25, 'idle'],
};

export const newFighter = (x, y, fy) => ({ x, y, fx: 0, fy, hp: HP, state: 'idle', t: 0, inv: 0, done: false, dx: 0, dy: 0 });
const set = (f, state) => { f.state = state; f.t = MOVES[state]?.[0] ?? 0; };
const aim = (f, foe) => {
  const d = Math.hypot(foe.x - f.x, foe.y - f.y);
  if (d) { f.fx = (foe.x - f.x) / d; f.fy = (foe.y - f.y) / d; }
};

/**
 * 'attack' or 'guard', accepted only while idle. Guard parries when the stick is centred or points at
 * the rival, and dodges in the stick direction otherwise.
 */
export function command(f, foe, cmd, stick) {
  if (f.state !== 'idle') return false;
  aim(f, foe);
  if (cmd === 'attack') {
    set(f, 'windup');
    f.done = false;
    return true;
  }
  const m = Math.hypot(stick.x, stick.y);
  if (m > 0.3 && (stick.x * f.fx + stick.y * f.fy) / m < 0.5) {
    set(f, 'dash');
    f.dx = stick.x / m;
    f.dy = stick.y / m;
  } else set(f, 'parry');
  return true;
}

/** What a strike does to a defender right now: null (out of reach), 'evade', 'parry' or 'hit'. */
export function outcome(att, def) {
  if (att.state !== 'strike' || att.done) return null;
  const x = def.x - att.x;
  const y = def.y - att.y;
  const d = Math.hypot(x, y);
  if (d > REACH || (d && (x * att.fx + y * att.fy) / d < 0.7)) return null;
  if (def.state === 'dash' || def.inv > 0) return 'evade';
  return def.state === 'parry' ? 'parry' : 'hit';
}

/** Moves both fighters inside a ring around (cx, cy). Returns this frame's events. */
export function duelStep(fighters, sticks, radius, cx, cy, dt) {
  fighters.forEach((f, p) => {
    f.inv -= dt;
    if (f.state === 'idle') {
      f.x += sticks[p].x * 90 * dt;
      f.y += sticks[p].y * 90 * dt;
      aim(f, fighters[1 - p]);
      return;
    }
    if (f.state === 'dash') {
      f.x += f.dx * 300 * dt;
      f.y += f.dy * 300 * dt;
    } else if (f.state === 'strike') {
      f.x += f.fx * LUNGE * dt;
      f.y += f.fy * LUNGE * dt;
    }
    f.t -= dt;
    if (f.t <= 0) set(f, MOVES[f.state][1]);
  });
  const [a, b] = fighters;
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  if (d < R * 2) {
    const nx = d ? (b.x - a.x) / d : 0;
    const ny = d ? (b.y - a.y) / d : -1;
    const push = (R * 2 - d) / 2;
    a.x -= nx * push;
    a.y -= ny * push;
    b.x += nx * push;
    b.y += ny * push;
  }
  for (const f of fighters) {
    const r = Math.hypot(f.x - cx, f.y - cy);
    const max = radius - R;
    if (r > max) {
      f.x = cx + ((f.x - cx) * max) / r;
      f.y = cy + ((f.y - cy) * max) / r;
    }
  }
  // Both outcomes are read before either is applied, so simultaneous strikes trade.
  const results = [outcome(a, b), outcome(b, a)];
  const events = [];
  results.forEach((kind, p) => {
    if (!kind || kind === 'evade') return;
    const att = fighters[p];
    const def = fighters[1 - p];
    att.done = true;
    events.push({ kind, p, x: (att.x + def.x) / 2, y: (att.y + def.y) / 2 });
    if (kind === 'parry') {
      set(att, 'stun');
      set(def, 'idle');
    } else {
      def.hp--;
      def.inv = 0.7;
      set(def, 'hurt');
      def.x += att.fx * 18;
      def.y += att.fy * 18;
    }
  });
  return events;
}

export default {
  id: 'knifefight',
  name: 'Knife Fight',
  icon: '🗡️',
  opaque: true,
  rule: 'Foam knives, real nerves. Attack, parry, dodge. Best of 5.',
  control: 'Joystick to move, 🗡️ to stab, 🛡️ to parry. Push away + 🛡️ dodges.',
  help: [
    'Move with your joystick. You always face your rival.',
    '🗡️ stabs after a short wind-up, shown by a red "!" and a wedge. Stepping or dodging out of it works.',
    '🛡️ with the stick still or towards your rival parries. A parried attacker sees stars and is wide open.',
    '🛡️ with the stick pushed away or sideways dodges. You cannot be hit mid-dodge, but you can right after.',
    'A missed parry leaves you open, so sometimes the best move is to wait.',
    '3 hits take a round, first to 3 of 5 rounds. The ring closes, and at 25s more stars wins the round.',
  ],
  controls: ['stick', { id: 'attack', label: '🗡️', aria: 'attack' }, { id: 'guard', label: '🛡️', aria: 'parry or dodge' }],
  create(api) {
    const { W, H } = api;
    const cx = W / 2;
    const cy = H / 2;
    const max = Math.min(W, H) / 2 - 6;
    const score = [0, 0];
    let round = 0;
    let f;
    let time;
    let ring;
    let wait = 0;
    let message = '';
    let clock = 0;
    const reset = () => {
      f = [newFighter(cx, cy + 80, -1), newFighter(cx, cy - 80, 1)];
      time = 0;
      ring = max;
      message = '';
    };
    reset();
    return {
      press(p, id) {
        if (wait <= 0 && command(f[p], f[1 - p], id, api.stick(p))) api.sfx(id === 'attack' ? 'shot' : 'tap');
      },
      update(dt) {
        clock += dt;
        if (wait > 0) {
          wait -= dt;
          if (wait <= 0) {
            if (Math.max(...score) >= 3 || round >= 5) api.end(winnerOf(...score), `Rounds ${score[0]} to ${score[1]}`);
            else reset();
          }
          return;
        }
        time += dt;
        if (time > 8) ring = Math.max(56, max - ((time - 8) / 12) * (max - 56));
        for (const e of duelStep(f, [api.stick(0), api.stick(1)], ring, cx, cy, dt)) {
          if (e.kind === 'parry') {
            api.burst(e.x, e.y, '#fff', 14, 'spark');
            api.sfx('good');
          } else {
            api.burst(e.x, e.y, '#ffe36b', 14);
            api.burst(e.x, e.y, '#ffffff', 6);
            api.sfx('hit');
            api.shake(6);
          }
        }
        const [a, b] = f;
        if (a.hp <= 0 || b.hp <= 0 || time >= ROUND) {
          const w = winnerOf(a.hp, b.hp);
          if (w >= 0) score[w]++;
          message = w < 0 ? 'DRAW ROUND' : `${NAMES[w]} +1`;
          round++;
          wait = 1.5;
          api.sfx('boom');
        }
        for (const p of [0, 1]) api.status(p, `${'★'.repeat(Math.max(0, f[p].hp))} · rounds ${score[p]} to ${score[1 - p]} · ${Math.max(0, Math.ceil(ROUND - time))}s`);
      },
      draw(g) {
        layer(g, 'knifefight|dojo', H, (c) => dojo(c, W, H), true);
        disc(g, cx, cy + 4, ring + 6, '#0007');
        disc(g, cx, cy, ring + 5, '#ffe36b');
        disc(g, cx, cy, ring, '#335a43');
        disc(g, cx, cy, ring - 8, '#3d6b4f');
        disc(g, cx, cy, ring * 0.5, '#467a5a');
        // Starting marks.
        g.fillStyle = '#ffffff30';
        for (const y of [-34, 30]) g.fillRect(cx - 18, cy + y, 36, 4);
        f.forEach((pl, p) => {
          const ang = Math.atan2(pl.fy, pl.fx);
          g.save();
          g.translate(pl.x, pl.y);
          if (pl.state === 'windup' || pl.state === 'strike') {
            g.fillStyle = pl.state === 'strike' ? '#ffffffaa' : '#ff3b3b55';
            g.beginPath();
            g.moveTo(0, 0);
            g.arc(0, 0, REACH + (pl.state === 'windup' ? LUNGE * MOVES.strike[0] : 0), ang - 0.8, ang + 0.8);
            g.fill();
          }
          if (pl.state === 'parry') {
            g.strokeStyle = '#7ef3ff';
            g.lineWidth = 6;
            g.beginPath();
            g.arc(0, 0, R + 9, ang - 1.2, ang + 1.2);
            g.stroke();
          }
          // Foam knife: raised behind during the wind-up, thrust on the strike.
          const swing = pl.state === 'windup' ? -1.5 : pl.state === 'strike' ? 0 : pl.state === 'whiff' ? 1.8 : 0.8;
          const reach = pl.state === 'strike' ? 27 : 12;
          g.save();
          g.rotate(ang + swing);
          box(g, reach, -5, 11, 10, '#6d4724', 2);
          box(g, reach + 11, -10, 4, 20, '#ffd34d', 1);
          box(g, reach + 15, -6, 27, 12, '#dfe8f5', 6);
          g.restore();
          if (pl.state === 'strike') {
            g.strokeStyle = '#fff';
            g.lineWidth = 4;
            g.beginPath();
            g.arc(0, 0, R + 30, ang - 0.7, ang + 0.7);
            g.stroke();
          }
          if (pl.state === 'dash') g.globalAlpha = 0.45;
          if (pl.inv > 0 && Math.floor(pl.inv * 12) % 2) g.globalAlpha = 0.35;
          avatar(g, 0, 0, R, p, { dx: pl.fx, dy: pl.fy, squash: pl.state === 'dash' ? 0.12 : 0 });
          g.globalAlpha = 1;
          if (pl.state === 'windup') text(g, '!', 0, p ? R + 16 : -R - 16, 28, '#ff5a5a', p ? Math.PI : 0);
          if (pl.state === 'stun') {
            for (let i = 0; i < 3; i++) text(g, '⭐', Math.cos(clock * 7 + i * 2.1) * 24, Math.sin(clock * 7 + i * 2.1) * 9 + (p ? 20 : -20), 14);
          }
          if (pl.state === 'land' || pl.state === 'whiff') text(g, '💧', 18, p ? 16 : -16, 14, '#fff', p ? Math.PI : 0);
          g.restore();
        });
        if (message) {
          text(g, message, cx, cy + 30, 28);
          text(g, message, cx, cy - 30, 28, '#fff', Math.PI);
        }
      },
    };
  },
};
