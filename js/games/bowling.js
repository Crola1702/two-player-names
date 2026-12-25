import { clamp, COLORS, NAMES, text, W, winnerOf } from '../engine.js';
import { createView, mat } from './three-view.js';

export const FRAMES = 5;
export const HALF = 0.53; // half lane width
export const HEAD = 11; // distance to the head pin
const BR = 0.109;
const PR = 0.06;
const PH = 0.38;
const BALL_MASS = 6;
const PIN_MASS = 1.5;
const KICK = 0.66; // side walls of the pin deck
const CLOCK = 20;
export const AUTO = { x: 0.12, angle: 0, speed: 5.5, spin: 0 };

// ---------- scoring ----------
/** What happens next in a frame: finished, or whether the next ball faces a fresh rack. */
export function frameState(rolls, last) {
  const [a, b] = rolls;
  const n = rolls.length;
  if (!last) return { done: a === 10 || n === 2, fresh: n === 0 };
  if (n === 0) return { done: false, fresh: true };
  if (n === 1) return { done: false, fresh: a === 10 };
  if (n === 2 && (a === 10 || a + b === 10)) return { done: false, fresh: a === 10 ? b === 10 : true };
  return { done: true, fresh: true };
}

/** Running totals per frame; a frame still waiting for its bonus balls counts what it has. */
export function totals(frames) {
  let sum = 0;
  return frames.map((rolls, i) => {
    let score = rolls.reduce((x, y) => x + y, 0);
    if (i < FRAMES - 1 && score === 10) {
      const next = frames.slice(i + 1).flat();
      score += (next[0] || 0) + (rolls.length === 1 ? next[1] || 0 : 0);
    }
    return (sum += score);
  });
}
export const total = (frames) => totals(frames).at(-1) || 0;

export function marks(rolls) {
  let left = 10;
  let fresh = true;
  return rolls.map((r) => {
    const mark = r === left ? (fresh ? 'X' : '/') : r ? String(r) : '-';
    if (!fresh || r === 10) { fresh = true; left = 10; } else { fresh = false; left -= r; }
    return mark;
  }).join(' ');
}

// ---------- pins ----------
export function rack() {
  const pins = [];
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i <= row; i++) pins.push({ x: (i - row / 2) * 0.3048, d: HEAD + row * 0.264, vx: 0, vd: 0, tip: 0, w: 0, fx: 0, fd: 1, down: false, gone: false, wobble: 0 });
  }
  return pins;
}

/** A throw: start position, direction in radians, speed in m/s and spin from -1 to 1 (positive curves out right, hooks left). */
export function launch(pins, { x, angle, speed, spin }) {
  return {
    pins: pins.filter((p) => !p.gone),
    ball: { x, d: 0, vx: speed * (Math.sin(angle) + spin * 0.04), vd: speed * Math.cos(angle), hook: -spin * speed * speed * 0.019, spin, gutter: false, gone: false },
    t: 0,
    hits: 0,
  };
}

/** Knocks a standing pin over if the change of speed is large enough, else it only wobbles. */
function shove(q, dvx, dvd) {
  if (!q.down) {
    const v = Math.hypot(dvx, dvd);
    if (v < 0.7) { q.wobble = Math.max(q.wobble, v); return; }
    q.down = true;
    q.fx = dvx / v;
    q.fd = dvd / v;
    q.w = clamp(2 + v * 3, 2, 9);
  }
  q.vx += dvx;
  q.vd += dvd;
}

/** A falling or fallen pin is a segment from its base along the fall direction. */
const along = (q, k) => {
  const reach = PH * Math.sin(q.tip) * k;
  const tipSpeed = q.tip < Math.PI / 2 ? PH * Math.cos(q.tip) * q.w * k : 0;
  return { x: q.x + q.fx * reach, d: q.d + q.fd * reach, vx: q.vx + q.fx * tipSpeed, vd: q.vd + q.fd * tipSpeed };
};
function closest(q, o) {
  const end = along(q, 1);
  const sx = end.x - q.x;
  const sd = end.d - q.d;
  const len = sx * sx + sd * sd;
  return along(q, len ? clamp(((o.x - q.x) * sx + (o.d - q.d) * sd) / len, 0, 1) : 0);
}

function pinPins(a, b) {
  for (const k of a.down ? [1, 0.5, 0] : [0]) {
    const p = along(a, k);
    const o = closest(b, p);
    const dx = o.x - p.x;
    const dd = o.d - p.d;
    const dist = Math.hypot(dx, dd);
    if (dist >= PR * 2 || dist === 0) continue;
    const nx = dx / dist;
    const nd = dd / dist;
    const rel = (p.vx - o.vx) * nx + (p.vd - o.vd) * nd;
    if (rel <= 0.02) continue;
    const j = rel * 0.82;
    if (a.down) { a.vx -= nx * j; a.vd -= nd * j; a.w *= 0.7; } else shove(a, -nx * j, -nd * j);
    if (b.down) { b.vx += nx * j; b.vd += nd * j; b.w *= 0.7; } else shove(b, nx * j, nd * j);
    return;
  }
}

function ballPin(shot, q) {
  const b = shot.ball;
  const o = closest(q, b);
  const dx = o.x - b.x;
  const dd = o.d - b.d;
  const dist = Math.hypot(dx, dd);
  if (dist >= BR + PR || dist === 0) return;
  const nx = dx / dist;
  const nd = dd / dist;
  const rel = (b.vx - o.vx) * nx + (b.vd - o.vd) * nd;
  if (rel <= 0) return;
  const j = (1.65 * rel) / (1 / BALL_MASS + 1 / PIN_MASS);
  // Spin makes the ball drive through the pins and throw them harder.
  const grip = Math.min(1, Math.abs(b.spin));
  const keep = 1 - 0.45 * grip;
  const throwing = (j / PIN_MASS) * (1 + 0.3 * grip);
  b.vx -= (nx * j * keep) / BALL_MASS;
  b.vd -= (nd * j * keep) / BALL_MASS;
  shove(q, nx * throwing, nd * throwing);
  shot.hits++;
}

/** Advances a throw. Returns true once everything has settled; never takes more than 8 seconds. */
export function rollStep(shot, dt) {
  const n = Math.max(1, Math.ceil(dt * 300));
  const h = dt / n;
  const { ball: b, pins } = shot;
  for (let i = 0; i < n; i++) {
    shot.t += h;
    if (!b.gone) {
      if (!b.gutter && b.d > 4) b.vx += b.hook * h;
      b.x += b.vx * h;
      b.d += b.vd * h;
      if (!b.gutter && Math.abs(b.x) > HALF) {
        b.gutter = true;
        b.x = Math.sign(b.x) * (HALF + 0.09);
        b.vx = 0;
      }
      if (b.d > HEAD + 1.5 || b.vd < 0.4) b.gone = true;
      else if (!b.gutter) for (const q of pins) ballPin(shot, q);
    }
    for (const q of pins) {
      q.wobble *= Math.exp(-2 * h);
      if (!q.down) continue;
      if (q.tip < Math.PI / 2) {
        q.w += (9.8 / PH) * Math.sin(q.tip + 0.15) * h;
        q.tip = Math.min(Math.PI / 2, q.tip + q.w * h);
      }
      const v = Math.hypot(q.vx, q.vd);
      const k = v ? Math.max(0, v - (q.tip < Math.PI / 2 ? 2 : 4.2) * h) / v : 0;
      q.vx *= k;
      q.vd *= k;
      q.x += q.vx * h;
      q.d += q.vd * h;
      if (Math.abs(q.x) > KICK) { q.x = Math.sign(q.x) * KICK; q.vx *= -0.55; }
      if (q.d > HEAD + 1.4) { q.d = HEAD + 1.4; q.vd *= -0.2; }
    }
    for (let k = 0; k < pins.length; k++) {
      for (let m = k + 1; m < pins.length; m++) {
        const a = pins[k];
        const c = pins[m];
        if (!a.down && !c.down) continue;
        if (Math.abs(a.x - c.x) > PH * 2 || Math.abs(a.d - c.d) > PH * 2) continue;
        if (a.down) pinPins(a, c);
        else pinPins(c, a);
      }
    }
  }
  if (shot.t >= 8) return true;
  return b.gone && pins.every((q) => !q.down || (q.tip >= Math.PI / 2 && Math.hypot(q.vx, q.vd) < 0.05));
}
export const fallen = (shot) => shot.pins.filter((q) => q.down).length;

/** Turns a swipe (points in the thrower's view, pixels and ms) into a throw, or null if it was not one. */
export function swipeThrow(path) {
  if (path.length < 2) return null;
  const a = path[0];
  const z = path.at(-1);
  const dx = z.x - a.x;
  const dy = z.y - a.y;
  const len = Math.hypot(dx, dy);
  if (-dy < 40) return null;
  let bow = 0;
  for (const p of path) {
    const side = ((p.x - a.x) * -dy + (p.y - a.y) * dx) / len;
    if (Math.abs(side) > Math.abs(bow)) bow = side;
  }
  const spin = Math.abs(bow) < 6 ? 0 : clamp(bow / 45, -1, 1);
  return {
    x: clamp((a.x - W / 2) / (W * 0.4), -1, 1) * 0.4,
    angle: clamp(Math.atan2(dx, -dy) * 0.12, -0.05, 0.05),
    speed: clamp(4 + (len / Math.max(60, z.t - a.t)) * 2.5, 4.5, 8),
    spin,
  };
}

// ---------- rendering ----------
const scene3d = (get) => createView((THREE, scene, camera) => {
  const box = (w, h, d, color, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(THREE, color));
    m.position.set(x, y, z);
    scene.add(m);
    return m;
  };
  const long = HEAD + 3;
  box(HALF * 2, 0.1, long, '#d9a866', 0, -0.05, 1 - long / 2);
  for (const s of [-1, 1]) {
    box(0.18, 0.04, long, '#3a3f55', s * (HALF + 0.09), -0.1, 1 - long / 2);
    box(0.08, 0.2, long, '#7d88d8', s * (HALF + 0.22), 0, 1 - long / 2);
  }
  box(HALF * 2, 0.012, 0.05, '#c0392b', 0, 0.002, 0);
  for (let i = -2; i <= 2; i++) {
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.25, 3), mat(THREE, '#8a5a2b'));
    arrow.rotation.x = -Math.PI / 2;
    arrow.position.set(i * 0.17, 0.005, -(3.6 - Math.abs(i) * 0.25));
    scene.add(arrow);
  }
  box(1.9, 0.8, 0.1, '#141838', 0, 0.2, -(HEAD + 2));
  box(1.9, 0.16, 0.12, '#ffcf4a', 0, 0.68, -(HEAD + 1.95));
  const profile = [[0, 0], [0.038, 0], [0.058, 0.07], [0.062, 0.12], [0.05, 0.19], [0.028, 0.255], [0.03, 0.29], [0.038, 0.33], [0.028, 0.37], [0, PH]].map(([x, y]) => new THREE.Vector2(x, y));
  const pinGeo = new THREE.LatheGeometry(profile, 10);
  const white = mat(THREE, '#ffffff', { emissive: '#333333' });
  const stripeGeo = new THREE.CylinderGeometry(0.031, 0.031, 0.025, 10, 1, true);
  const red = mat(THREE, '#e0283c');
  const pins = Array.from({ length: 10 }, () => {
    const g = new THREE.Group();
    const stripe = new THREE.Mesh(stripeGeo, red);
    stripe.position.y = 0.27;
    g.add(new THREE.Mesh(pinGeo, white), stripe);
    scene.add(g);
    return g;
  });
  const ball = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(BR, 2), mat(THREE, COLORS[0]));
  ball.add(shell);
  const holeGeo = new THREE.SphereGeometry(0.018, 6, 4);
  const hole = mat(THREE, '#10122a');
  for (const [x, y, z] of [[0.3, 1, 0.3], [-0.2, 1, 0.3], [0.05, 1, -0.2]]) {
    const m = new THREE.Mesh(holeGeo, hole);
    m.position.set(x, y, z).setLength(BR);
    ball.add(m);
  }
  scene.add(ball);
  const axis = new THREE.Vector3();
  return () => {
    const { pins: state, ball: b, p, shot } = get();
    state.forEach((q, i) => {
      const g = pins[i];
      g.visible = !q.gone;
      g.position.set(q.x, Math.sin(q.tip) * 0.05, -q.d);
      // Tip over towards (fx, -fd).
      const tilt = q.down ? q.tip : Math.sin(performance.now() / 45 + i) * q.wobble * 0.4;
      g.quaternion.setFromAxisAngle(axis.set(-q.fd, 0, -q.fx).normalize(), tilt);
    });
    ball.position.set(b.x, b.gutter ? 0.02 : BR, -b.d);
    ball.rotation.set(-b.d / BR, 0, shot ? b.d * b.spin * 2 : 0);
    ball.visible = !shot || !shot.ball.gone;
    shell.material.color.set(COLORS[p]);
    const z = clamp(b.d - 2.2, 0, HEAD - 2.6);
    const near = z / (HEAD - 2.6);
    camera.fov = 48;
    camera.updateProjectionMatrix();
    camera.position.set(0, 1.35 + near * 0.25, 1.9 - z);
    camera.lookAt(0, 0, -(z + 4.2 + near * (HEAD + 0.3 - z - 4.2)));
  };
});

export default {
  id: 'bowling',
  name: 'Bowling',
  icon: '🎳',
  rule: `${FRAMES} frames of ten-pin. Highest score wins.`,
  control: 'On your turn swipe up to throw. Bend the swipe to add spin.',
  help: [
    'Take turns, one frame each, for 5 frames. The view turns towards the player who is bowling.',
    'Swipe up from your half. Where you start sets the position, the direction aims, and a faster swipe rolls faster.',
    'Curve your swipe to add spin: the ball follows that shape, out first and then hooking back, and hits harder.',
    'Real scoring: a strike adds your next 2 balls, a spare your next 1. The last frame gives up to 3 balls.',
    `You have ${CLOCK} seconds to throw, or the ball is rolled for you. Higher total wins, equal totals draw.`,
  ],
  create(api) {
    const { H } = api;
    const frames = [[[]], [[]]];
    let p = Math.random() < 0.5 ? 0 : 1;
    const first = p;
    let frame = 0;
    let pins = rack();
    let shot = null;
    let path = null;
    let finger = null;
    let clock = CLOCK;
    let wait = 0;
    let message = '';
    const idle = { x: 0, d: 0.6, gutter: false, spin: 0 };
    const view = scene3d(() => ({ pins, p, shot, ball: shot ? shot.ball : idle }));
    const local = (e) => ({ x: p ? W - e.x : e.x, y: p ? H - e.y : e.y, t: e.t });
    const bowl = (how) => {
      shot = launch(pins, how);
      path = finger = null;
      api.sfx('shot');
    };
    function settle() {
      const rolls = frames[p][frame];
      const count = fallen(shot);
      const last = frame === FRAMES - 1;
      const full = shot.pins.length === 10;
      rolls.push(count);
      message = count === 10 && full ? 'STRIKE!' : count === shot.pins.length && count ? 'SPARE!' : shot.ball.gutter && !count ? 'GUTTER' : `${count} PIN${count === 1 ? '' : 'S'}`;
      api.sfx(count === shot.pins.length && count ? 'win' : count ? 'good' : 'bad');
      wait = 1.5;
      const state = frameState(rolls, last);
      for (const q of pins) if (q.down) q.gone = true;
      idle.x = 0;
      if (!state.done) return { fresh: state.fresh };
      return { fresh: true, turn: true };
    }
    let next = null;
    function advance() {
      if (next.turn) {
        if (p !== first && frame === FRAMES - 1) {
          const t = frames.map(total);
          api.end(winnerOf(...t), `Score ${t[0]} to ${t[1]}`);
          return false;
        }
        if (p !== first) frame++;
        p = 1 - p;
        frames[p][frame] = [];
      }
      if (next.fresh) pins = rack();
      return true;
    }
    return {
      down(e) {
        const at = local(e);
        if (!view.ready || shot || wait > 0 || finger !== null || at.y < H * 0.45) return;
        finger = e.id;
        path = [at];
        idle.x = clamp((at.x - W / 2) / (W * 0.4), -1, 1) * 0.4;
      },
      move(e) {
        if (finger === e.id && path.length < 200) path.push(local(e));
      },
      up(e) {
        if (finger !== e.id) return;
        finger = null;
        if (!e.cancelled) {
          path.push(local(e));
          const how = swipeThrow(path);
          if (how) return bowl(how);
        }
        path = null;
      },
      update(dt) {
        if (view.blocked(api, dt)) return;
        if (wait > 0) {
          wait -= dt;
          if (wait <= 0) {
            shot = null;
            message = '';
            if (advance()) clock = CLOCK;
            else wait = 1e9;
          }
        } else if (shot) {
          const before = shot.hits;
          const done = rollStep(shot, dt);
          if (shot.hits > before) { api.sfx('hit'); api.shake(4); }
          if (done) next = settle();
        } else {
          clock -= dt;
          if (clock <= 0) bowl(AUTO);
        }
        for (const q of [0, 1]) api.status(q, `${total(frames[q])} pts · frame ${frame + 1}/${FRAMES} · ${q !== p ? `${NAMES[p]} bowls` : shot ? 'rolling' : `THROW ${Math.max(0, Math.ceil(clock))}s`}`);
      },
      draw(g) {
        g.save();
        // The whole picture turns towards the bowler, so both players get exactly the same view.
        if (p) { g.translate(W, H); g.rotate(Math.PI); }
        if (view.draw(g, H)) {
          // Score card.
          g.fillStyle = '#0c0e26dd';
          g.fillRect(0, 0, W, 50);
          for (const [row, q] of [[0, p], [1, 1 - p]]) {
            const y = 14 + row * 22;
            text(g, q ? '■' : '●', 14, y, 15, COLORS[q]);
            for (let i = 0; i < FRAMES; i++) text(g, marks(frames[q][i] || []) || '·', 58 + i * 52, y, 15, i === frame && q === p ? '#ffe36b' : '#fff');
            text(g, String(total(frames[q])), W - 24, y, 17, COLORS[q]);
          }
          // Which pins are still up.
          pins.forEach((q, i) => {
            const row = Math.floor((Math.sqrt(8 * i + 1) - 1) / 2);
            const col = i - (row * (row + 1)) / 2;
            g.fillStyle = q.gone || q.down ? '#ffffff30' : '#fff';
            g.beginPath();
            g.arc(W - 40 + (col - row / 2) * 16, 100 - row * 13, 5.5, 0, 7);
            g.fill();
          });
          if (path?.length > 1) {
            g.strokeStyle = '#ffffffcc';
            g.lineWidth = 4;
            g.lineCap = 'round';
            g.beginPath();
            for (const q of path) g.lineTo(q.x, q.y);
            g.stroke();
          }
          if (!shot && wait <= 0 && !path) text(g, '▲ SWIPE UP, CURVE FOR SPIN ▲', W / 2, H - 16, 13, '#fff');
          if (message) text(g, message, W / 2, H * 0.3, 34, '#ffe36b');
        }
        g.restore();
      },
    };
  },
};
