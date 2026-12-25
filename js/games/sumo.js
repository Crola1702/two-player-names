import { avatar, COLORS, NAMES, text, W, winnerOf } from '../engine.js';
import { blob, createView, mat } from './three-view.js';

export const R = 5; // platform radius
export const INNER = 3.1; // the part that never breaks off, it only shrinks
export const BALL = 0.6;
const THRUST = 9;
const GRAVITY = 16;
const DASH = 5.5;
const COOLDOWN = 2.5;
const ROUND_CAP = 45;
const BREAK_AT = 8; // first pair of pieces
const BREAK_EVERY = 4;
const WARN = 1.6;
const SHRINK_AT = BREAK_AT + BREAK_EVERY * 4;
// Point-symmetric bumps, so both starts see the same ground.
export const BUMPS = [{ x: 0, z: 0, s: 1.5, h: 0.34 }, { x: 2.6, z: 0, s: 1.1, h: 0.3 }, { x: -2.6, z: 0, s: 1.1, h: 0.3 }];

/** Height and slope of the bumps at a point of the platform. */
export function ground(x, z, radius = R) {
  let h = 0;
  let gx = 0;
  let gz = 0;
  for (const b of BUMPS) {
    const dx = x - b.x;
    const dz = z - b.z;
    const k = 1 - (dx * dx + dz * dz) / (b.s * b.s);
    if (k <= 0 || Math.hypot(b.x, b.z) > radius) continue;
    h += b.h * k * k;
    const d = (-4 * b.h * k) / (b.s * b.s);
    gx += d * dx;
    gz += d * dz;
  }
  return { h, gx, gz };
}

/** Outer pieces are eighths, piece i and i + 4 break together, in the given order of pairs. */
export function createSumo(order = [0, 1, 2, 3]) {
  return {
    t: 0,
    order,
    tilt: { x: 0, z: 0, vx: 0, vz: 0 }, // downhill direction of the platform
    balls: [0, 1].map((p) => ({ x: 0, z: p ? -2.4 : 2.4, y: 0, vx: 0, vy: 0, vz: 0, out: false, cool: 0 })),
  };
}
export const pieceOf = (x, z) => Math.floor(((Math.atan2(z, x) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8;
/** Seconds until a piece breaks off; negative once gone. */
export const pieceLeft = (s, i) => BREAK_AT + BREAK_EVERY * s.order.indexOf(i % 4) - s.t;
export const innerRadius = (s) => Math.max(0, INNER - Math.max(0, s.t - SHRINK_AT) * 0.2);
export function supported(s, x, z) {
  const d = Math.hypot(x, z);
  if (s.t < SHRINK_AT && d <= R && d > INNER) return pieceLeft(s, pieceOf(x, z)) > 0;
  return d <= (s.t < SHRINK_AT ? R : innerRadius(s));
}

export function dash(ball, stick) {
  if (ball.out || ball.cool > 0) return false;
  let { x, y } = stick;
  if (!x && !y) { x = ball.vx; y = ball.vz; }
  const m = Math.hypot(x, y);
  if (!m) return false;
  ball.vx += (x / m) * DASH;
  ball.vz += (y / m) * DASH;
  ball.cool = COOLDOWN;
  return true;
}

/** Advances the match by dt. Returns the hardest crash speed of the step (0 if none). */
export function sumoStep(s, sticks, dt) {
  const n = Math.max(1, Math.ceil(dt * 120));
  const h = dt / n;
  let crash = 0;
  for (let k = 0; k < n; k++) {
    s.t += h;
    // The platform leans towards where the weight is, with some lag.
    let wx = 0;
    let wz = 0;
    for (const b of s.balls) if (!b.out) { wx += b.x; wz += b.z; }
    for (const a of ['x', 'z']) {
      const target = ((a === 'x' ? wx : wz) / R) * 0.16;
      const v = `v${a}`;
      s.tilt[v] += ((target - s.tilt[a]) * 14 - s.tilt[v] * 5) * h;
      s.tilt[a] += s.tilt[v] * h;
    }
    const radius = s.t < SHRINK_AT ? R : innerRadius(s);
    s.balls.forEach((b, p) => {
      b.cool = Math.max(0, b.cool - h);
      if (b.out) {
        b.vy -= GRAVITY * h;
        b.y += b.vy * h;
      } else {
        const g = ground(b.x, b.z, radius);
        b.vx += (sticks[p].x * THRUST + GRAVITY * (s.tilt.x - g.gx * 0.6)) * h;
        b.vz += (sticks[p].y * THRUST + GRAVITY * (s.tilt.z - g.gz * 0.6)) * h;
        const drag = Math.exp(-0.75 * h);
        b.vx *= drag;
        b.vz *= drag;
      }
      b.x += b.vx * h;
      b.z += b.vz * h;
    });
    const [a, b] = s.balls;
    if (!a.out && !b.out) {
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d > 0 && d < BALL * 2) {
        const nx = dx / d;
        const nz = dz / d;
        const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
        if (rel > 0) {
          // Equal masses, slightly bouncier than elastic: momentum is what wins.
          const j = rel * 1.05 + 0.7;
          a.vx -= nx * j;
          a.vz -= nz * j;
          b.vx += nx * j;
          b.vz += nz * j;
          crash = Math.max(crash, rel);
        }
        const push = (BALL * 2 - d) / 2;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
      }
    }
    for (const q of s.balls) if (!q.out && !supported(s, q.x, q.z)) q.out = true;
  }
  return crash;
}

/** Winner of the round: 0 or 1, -1 for nobody, null while it goes on. */
export function roundResult(s) {
  const [a, b] = s.balls;
  if (a.out && b.out) return -1;
  if (a.out) return 1;
  if (b.out) return 0;
  return s.t >= ROUND_CAP ? -1 : null;
}

const shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/** Multiplies the material colour by light(height) at each vertex. */
function shade(THREE, geo, light) {
  const { position } = geo.attributes;
  const color = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) color.fill(light(position.getY(i)), i * 3, i * 3 + 3);
  geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
  return geo;
}

function scene3d(get) {
  return createView((THREE, scene, camera) => {
    // A level ring that never moves, so the lean of the platform can be read against it.
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R + 0.2, 0.07, 6, 48), mat(THREE, '#8a90c8'));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.3;
    scene.add(ring);
    const world = new THREE.Group();
    scene.add(world);
    const slab = (inner, outer, from, length, color) => {
      const shape = new THREE.Shape();
      shape.absarc(0, 0, outer, from, from + length, false);
      shape.absarc(0, 0, inner, from + length, from, true);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.55, bevelEnabled: false, curveSegments: 6 });
      geo.rotateX(Math.PI / 2); // shape x, y become world x, z and the depth points down
      return new THREE.Mesh(shade(THREE, geo, (y) => (y < -0.3 ? 0.3 : 1)), mat(THREE, color, { vertexColors: true }));
    };
    const pieces = Array.from({ length: 8 }, (_, i) => {
      const m = slab(INNER, R, i * (Math.PI / 4), Math.PI / 4, i % 2 ? '#57c7a2' : '#f2b95c');
      world.add(m);
      return m;
    });
    const coreGeo = shade(THREE, new THREE.CylinderGeometry(INNER, INNER * 0.9, 0.54, 32), (y) => (y < 0 ? 0.3 : 1));
    const core = new THREE.Mesh(coreGeo, mat(THREE, '#8f9be8', { vertexColors: true }));
    core.position.y = -0.28;
    world.add(core);
    const bumps = BUMPS.map((b) => {
      const points = Array.from({ length: 7 }, (_, i) => {
        const d = (i / 6) * b.s;
        return new THREE.Vector2(d, b.h * (1 - (d / b.s) ** 2) ** 2 + 0.01);
      }).reverse();
      // Dark foot and bright crown, with a shade around the base: a mound, not a hole.
      const geo = shade(THREE, new THREE.LatheGeometry(points, 16), (y) => 0.65 + (0.9 * y) / b.h);
      const m = new THREE.Mesh(geo, mat(THREE, '#6f63d9', { vertexColors: true }));
      m.position.set(b.x, 0, b.z);
      const foot = blob(THREE, b.s * 1.2, 0.45);
      foot.position.y = 0.004;
      m.add(foot);
      world.add(m);
      return m;
    });
    const balls = [0, 1].map((p) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(BALL, 2), mat(THREE, COLORS[p])));
      // Round spots for blue, square patches for red, so the roll is visible too.
      const mark = p ? new THREE.BoxGeometry(0.34, 0.06, 0.34) : new THREE.CylinderGeometry(0.2, 0.2, 0.06, 12);
      const white = mat(THREE, '#ffffff');
      for (const n of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const m = new THREE.Mesh(mark, white);
        m.position.set(...n).multiplyScalar(BALL - 0.01);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...n));
        g.add(m);
      }
      world.add(g);
      return g;
    });
    const shadows = balls.map(() => {
      const m = blob(THREE, BALL * 1.15, 0.5);
      world.add(m);
      return m;
    });
    const up = new THREE.Vector3(0, 1, 0);
    const axis = new THREE.Vector3();
    const spin = new THREE.Quaternion();
    let lastT = 0;
    camera.userData.balls = balls;
    camera.fov = 44; // the view applies it with its first size
    return (H) => {
      const { s } = get();
      const dt = Math.max(0, s.t - lastT);
      lastT = s.t;
      // Drawn lean is exaggerated so it can be read on a small screen.
      world.quaternion.setFromUnitVectors(up, axis.set(s.tilt.x * 1.4, 1, s.tilt.z * 1.4).normalize());
      pieces.forEach((m, i) => {
        const left = pieceLeft(s, i);
        const fallen = Math.max(0, -left);
        m.position.y = -fallen * fallen * 8;
        m.visible = fallen < 1.5 && s.t < SHRINK_AT + 1.5;
        m.material.emissive.set(left > 0 && left < WARN && Math.floor(left * 8) % 2 ? '#c0182c' : '#000000');
      });
      const k = innerRadius(s) / INNER;
      core.scale.set(k || 0.001, 1, k || 0.001);
      bumps.forEach((m, i) => { m.visible = s.t < SHRINK_AT || Math.abs(BUMPS[i].x) <= innerRadius(s); });
      s.balls.forEach((b, p) => {
        const h = ground(b.x, b.z).h;
        balls[p].position.set(b.x, BALL + h + b.y, b.z);
        const v = Math.hypot(b.vx, b.vz);
        if (v > 0.01) balls[p].quaternion.premultiply(spin.setFromAxisAngle(axis.set(b.vz / v, 0, -b.vx / v), (v * dt) / BALL));
        shadows[p].visible = !b.out;
        shadows[p].position.set(b.x, h + 0.03, b.z);
      });
      // Seen from the side of the phone, so both players get the same (mirrored) view.
      const aspect = W / H;
      const dist = Math.max((R + 1) / Math.tan((22 * Math.PI) / 180) / Math.max(aspect, 0.2) * 0.9, 17);
      scene.fog.near = dist + 2; // fallen pieces and balls fade into the depth
      scene.fog.far = dist + 14;
      camera.up.set(0, 0, -1);
      camera.position.set(Math.sin(0.55) * dist, Math.cos(0.55) * dist, 0);
      camera.lookAt(0, -0.4, 0);
    };
  });
}

export default {
  id: 'sumo',
  name: 'Ball Sumo',
  icon: '🔮',
  rule: 'Bump the other ball off the tilting platform. First to 3 rounds.',
  control: 'Roll with your joystick. DASH for a burst of speed.',
  help: [
    'Tilt your joystick to roll your ball. DASH gives a burst of speed, then recharges for 2.5 seconds.',
    'The platform leans towards the weight, so balls near the same edge slide faster. Bumps push you off course.',
    'A faster ball hits harder. The first ball off the platform loses the round, both at once scores nothing.',
    'After 8 seconds outer pieces flash and fall in pairs, then the middle shrinks. A round lasts 45 seconds at most.',
    'First to 3 rounds, at most 7 rounds. Then most rounds wins, or it is a draw.',
  ],
  controls: ['stick', { id: 'dash', label: 'DASH', aria: 'dash' }],
  create(api) {
    const { H } = api;
    const score = [0, 0];
    let round = 0;
    let s;
    let wait = 0;
    let message = '';
    const reset = () => { s = createSumo(shuffle([0, 1, 2, 3])); message = ''; };
    reset();
    const view = scene3d(() => ({ s }));
    const gone = [false, false]; // for drawing only
    return {
      press(p, id) {
        if (id === 'dash' && view.ready && wait <= 0 && dash(s.balls[p], api.stick(p))) api.sfx('shot');
      },
      update(dt) {
        if (view.blocked(api, dt)) return;
        const crash = sumoStep(s, [api.stick(0), api.stick(1)], dt);
        if (crash > 0.8) {
          api.sfx('hit');
          api.shake(Math.min(7, crash));
        }
        if (wait > 0) {
          wait -= dt;
          if (wait <= 0) {
            if (Math.max(...score) >= 3 || round >= 7) api.end(winnerOf(...score), `Rounds ${score[0]} to ${score[1]}`);
            else reset();
          }
        } else {
          const w = roundResult(s);
          if (w !== null) {
            if (w >= 0) score[w]++;
            round++;
            wait = 1.5;
            message = w < 0 ? (s.balls[0].out ? 'BOTH OUT' : 'TIME, NO POINT') : `${NAMES[w]} +1`;
            api.sfx('boom');
          }
        }
        for (const p of [0, 1]) api.status(p, `${score[p]} of 3 · ${s.balls[p].cool > 0 ? `dash ${s.balls[p].cool.toFixed(1)}s` : 'DASH ready'}`);
      },
      draw(g) {
        if (!view.draw(g, H)) return;
        for (const p of [0, 1]) {
          const b = s.balls[p];
          const fell = b.out && !gone[p];
          gone[p] = b.out;
          // A ring takes no random numbers, so it leaves the game's sequence alone.
          if (fell) api.burst(...view.project(view.camera.userData.balls[p], H), COLORS[p], 1, 'ring');
          if (b.out) continue;
          const [x, y] = view.project(view.camera.userData.balls[p], H, 1.5);
          avatar(g, x, y, 9, p);
        }
        // Round dots at each end.
        for (const p of [0, 1]) for (let i = 0; i < 3; i++) {
          g.fillStyle = i < score[p] ? COLORS[p] : '#ffffff33';
          g.fillRect(W / 2 - 25 + i * 20, p ? 8 : H - 18, 10, 10);
        }
        if (message) {
          text(g, message, W / 2, H / 2 + 34, 28);
          text(g, message, W / 2, H / 2 - 34, 28, '#fff', Math.PI);
        }
      },
    };
  },
};
