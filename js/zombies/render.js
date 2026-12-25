// The 3D view: a small lumber yard at night. The yard is one mesh with its light baked in, zombies
// are three instanced meshes (one silhouette per kind). No shadow maps.
import { blob } from '../games/three-view.js';
import { BOARDS, EYE, GATE, GATES, HALF, KINDS, POOL, STACKS } from './sim.js';

export const COLORS = [0x3b9dff, 0xff4d5e];
const NIGHT = 0x141d3d;
const SKIN = 0xa9d36b;
const LAMPS = [[-10.5, -10.5], [10.5, -10.5], [10.5, 10.5], [-10.5, 10.5]];
const SHOTS = 8;
const BITS = 72;
const PLANKS = 3;

/** Coloured boxes and quads merged into one geometry. */
function builder(THREE) {
  const position = [];
  const color = [];
  const c = new THREE.Color();
  const quad = (a, b, d, e, hex, k = 1) => {
    c.set(hex);
    for (const p of [a, b, d, a, d, e]) {
      position.push(...p);
      color.push(c.r * k, c.g * k, c.b * k);
    }
  };
  /** Box by centre and size, turned by `yaw` and tipped forward by `tip`; sides shaded so it reads in the dark. */
  const box = (x, y, z, w, h, d, hex, yaw = 0, tip = 0) => {
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const at = (i, j, k) => {
      const px = (i * w) / 2;
      const py = ((j * h) / 2) * Math.cos(tip) - ((k * d) / 2) * Math.sin(tip);
      const pz = ((j * h) / 2) * Math.sin(tip) + ((k * d) / 2) * Math.cos(tip);
      return [x + px * cos + pz * sin, y + py, z - px * sin + pz * cos];
    };
    quad(at(-1, 1, -1), at(-1, 1, 1), at(1, 1, 1), at(1, 1, -1), hex);
    quad(at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1), hex, 0.8);
    quad(at(1, -1, -1), at(-1, -1, -1), at(-1, 1, -1), at(1, 1, -1), hex, 0.8);
    quad(at(1, -1, 1), at(1, -1, -1), at(1, 1, -1), at(1, 1, 1), hex, 0.62);
    quad(at(-1, -1, -1), at(-1, -1, 1), at(-1, 1, 1), at(-1, 1, -1), hex, 0.62);
  };
  const geometry = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    g.computeVertexNormals();
    return g;
  };
  return { quad, box, geometry };
}

/** Ground, fence, lumber stacks, trees and lamp posts. */
function yard(THREE) {
  const b = builder(THREE);
  const c = new THREE.Color();
  // Ground with pools of lamp light baked into its squares.
  const size = 2.5;
  for (let x = -20; x < 20; x += size) {
    for (let z = -20; z < 20; z += size) {
      const mx = x + size / 2;
      const mz = z + size / 2;
      const inside = Math.abs(mx) < HALF && Math.abs(mz) < HALF;
      let light = 0;
      for (const [lx, lz] of [...LAMPS, [0, 0]]) light = Math.max(light, 1 - Math.hypot(mx - lx, mz - lz) / 10);
      const odd = (Math.round(x / size) + Math.round(z / size)) % 2;
      c.set(inside ? (odd ? 0x5a4a38 : 0x544534) : (odd ? 0x26402f : 0x223a2b));
      c.lerp(new THREE.Color(0xb08a50), Math.max(0, light) * 0.45);
      b.quad([x, 0, z], [x, 0, z + size], [x + size, 0, z + size], [x + size, 0, z], c.getHex());
    }
  }
  // Fence with an opening in the middle of each side.
  for (const g of GATES) {
    const at = (along, up, w, h, d, hex) => b.box(g.x + g.oz * along + g.ox * 0.15, up, g.z + g.ox * along + g.oz * 0.15,
      g.ox ? d : w, h, g.ox ? w : d, hex);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const along = side * (GATE + 0.55 + i * 1.18);
        if (Math.abs(along) > HALF) break;
        at(along, 0.85 + (i % 2) * 0.08, 0.95, 1.7 + (i % 2) * 0.16, 0.14, i % 2 ? 0x8a6a45 : 0x7a5c3b);
      }
      at(side * (GATE + 0.12), 1.15, 0.28, 2.3, 0.3, 0xc9a26a);
    }
    at(0, 2.45, GATE * 2 + 0.6, 0.22, 0.22, 0xc9a26a);
  }
  // Piles of planks.
  for (const s of STACKS) {
    for (let i = 0; i < 4; i++) {
      const w = s.r * 1.8 - i * 0.1;
      b.box(s.x, 0.15 + i * 0.3, s.z, i % 2 ? w : w * 0.72, 0.27, i % 2 ? w * 0.72 : w, i % 2 ? 0xd8b27a : 0xb98d55);
    }
  }
  for (let i = 0; i < 28; i++) {
    const side = i % 4;
    const along = -17 + ((i * 37) % 35);
    if (Math.abs(along) < 3.5) continue; // keep the gates in view
    const out = 17 + ((i * 13) % 4);
    const x = side === 1 ? out : side === 3 ? -out : along;
    const z = side === 0 ? -out : side === 2 ? out : along;
    const h = 3 + ((i * 7) % 5) * 0.5;
    for (let n = 0; n < 3; n++) b.box(x, 0.9 + n * h * 0.27, z, 2.4 - n * 0.7, h * 0.3, 2.4 - n * 0.7, n % 2 ? 0x1f4438 : 0x1a3a31, i);
  }
  for (const [x, z] of LAMPS) b.box(x, 1.8, z, 0.18, 3.6, 0.18, 0x39405a);
  return b.geometry();
}

/** Lamp heads and the moon: unlit, so they glow. */
function glows(THREE) {
  const b = builder(THREE);
  for (const [x, z] of LAMPS) b.box(x, 3.7, z, 0.6, 0.4, 0.6, 0xffdc8a);
  const rim = (i) => [-22 + Math.cos((i / 6) * Math.PI) * 2.4, 16 + Math.sin((i / 6) * Math.PI) * 2.4, -38];
  for (let i = 0; i < 12; i += 2) b.quad([-22, 16, -38], rim(i), rim(i + 1), rim(i + 2), 0xf4f1dc);
  return b.geometry();
}

/** Each kind has its own outline: upright with arms out, thin and leaning, huge with a small head. */
function zombie(THREE, kind) {
  const b = builder(THREE);
  const eyes = (y, z, gap) => {
    for (const x of [-gap, gap]) b.box(x, y, z, 0.09, 0.07, 0.02, 0xfff27a);
  };
  if (kind === 1) {
    for (const x of [-0.17, 0.17]) b.box(x, 0.4, x * 0.5, 0.24, 0.8, 0.26, 0x4a4e63);
    b.box(0, 1.1, 0, 0.66, 0.66, 0.38, 0xa0673f);
    b.box(0.03, 1.63, -0.03, 0.42, 0.4, 0.4, SKIN, 0.15);
    for (const x of [-0.42, 0.42]) {
      b.box(x, 1.28, -0.34, 0.15, 0.16, 0.72, 0xa0673f);
      b.box(x, 1.28, -0.77, 0.17, 0.18, 0.18, SKIN);
    }
    eyes(1.67, -0.24, 0.11);
  } else if (kind === 2) {
    b.box(-0.12, 0.38, 0.14, 0.14, 0.78, 0.15, 0x33364a, 0, -0.45);
    b.box(0.12, 0.42, -0.1, 0.14, 0.8, 0.15, 0x33364a, 0, 0.35);
    b.box(0, 0.98, -0.1, 0.38, 0.66, 0.24, 0x8d74c4, 0, -0.55);
    b.box(0, 1.36, -0.42, 0.32, 0.3, 0.32, SKIN);
    for (let i = 0; i < 3; i++) b.box((i - 1) * 0.1, 1.57, -0.36 + i * 0.03, 0.06, 0.22, 0.06, 0xd9e36b, 0, 0.5);
    for (const x of [-0.26, 0.26]) b.box(x, 1.02, 0.2, 0.09, 0.1, 0.66, SKIN, 0, 0.4); // arms swept back
    eyes(1.39, -0.59, 0.08);
  } else {
    for (const x of [-0.34, 0.34]) b.box(x, 0.45, 0, 0.42, 0.9, 0.46, 0x3f4a39);
    b.box(0, 1.35, 0, 1.15, 0.95, 0.72, 0x66794f);
    b.box(0, 1.98, 0, 1.55, 0.42, 0.7, 0x56663f);
    b.box(0, 2.34, -0.24, 0.4, 0.36, 0.38, SKIN);
    for (const x of [-0.86, 0.86]) {
      b.box(x, 1.42, -0.06, 0.34, 1.05, 0.36, SKIN, 0, 0.18);
      b.box(x, 0.8, -0.2, 0.52, 0.46, 0.52, 0x8fb356);
    }
    b.box(0, 1.55, -0.38, 0.5, 0.5, 0.04, 0xd8b27a); // a plank strapped to its chest
    eyes(2.36, -0.44, 0.09);
  }
  return b.geometry();
}

/** White number on the player's colour: a circle for 1, a square for 2. */
function badge(THREE, side) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d');
  c.fillStyle = `#${COLORS[side].toString(16).padStart(6, '0')}`;
  c.strokeStyle = '#fff';
  c.lineWidth = 6;
  c.beginPath();
  if (side) c.rect(4, 4, 56, 56);
  else c.arc(32, 32, 29, 0, Math.PI * 2);
  c.fill();
  c.stroke();
  c.fillStyle = '#fff';
  c.font = '900 40px system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(String(side + 1), 32, 35);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

/** The partner: a round helmet for 1, a square one for 2, a lamp-bright vest in their colour. */
function defender(THREE, side) {
  const b = builder(THREE);
  const color = COLORS[side];
  for (const x of [-0.17, 0.17]) b.box(x, 0.38, 0, 0.24, 0.76, 0.28, 0x2c3150);
  b.box(0, 1.08, 0, 0.62, 0.66, 0.36, color);
  b.box(0, 1.55, 0, 0.36, 0.34, 0.36, 0xf0c9a0);
  b.box(0, 1.57, -0.19, 0.26, 0.07, 0.02, 0x222637);
  for (const x of [-0.4, 0.4]) b.box(x, 1.14, -0.16, 0.16, 0.2, 0.56, color);
  b.box(0.2, 1.14, -0.55, 0.12, 0.14, 0.62, 0x9aa4bd);
  if (side) b.box(0, 1.8, 0, 0.5, 0.2, 0.5, color);
  else {
    for (let i = 0; i < 4; i++) b.box(0, 1.78, 0, 0.46, 0.14, 0.2, color, (i * Math.PI) / 4);
    b.box(0, 1.9, 0, 0.26, 0.1, 0.26, color, Math.PI / 4);
  }
  return b.geometry();
}

function guns(THREE) {
  const pistol = builder(THREE);
  pistol.box(0, 0, -0.1, 0.09, 0.11, 0.34, 0xaab3cc);
  pistol.box(0, 0.075, -0.24, 0.03, 0.04, 0.03, 0xffe36b);
  pistol.box(0, -0.005, -0.28, 0.096, 0.05, 0.03, 0x4a5070);
  pistol.box(0, -0.13, 0.03, 0.08, 0.18, 0.1, 0x4a5070);
  pistol.box(0, -0.2, 0.08, 0.13, 0.13, 0.2, 0xf0c9a0);
  const rifle = builder(THREE);
  rifle.box(0, 0, -0.1, 0.11, 0.13, 0.46, 0x5d8a70);
  rifle.box(0, 0.01, -0.48, 0.05, 0.05, 0.34, 0xaab3cc);
  rifle.box(0, -0.15, -0.14, 0.08, 0.2, 0.11, 0x4a5070);
  rifle.box(0, 0.09, -0.08, 0.04, 0.05, 0.2, 0xffe36b);
  rifle.box(0, -0.13, 0.1, 0.13, 0.13, 0.18, 0xf0c9a0);
  return [pistol.geometry(), rifle.geometry()];
}

export function createView(THREE, { mine, calm }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(NIGHT);
  scene.fog = new THREE.Fog(NIGHT, 16, 48);
  const moon = new THREE.DirectionalLight(0xcfdcff, 1.5);
  moon.position.set(-6, 10, 4);
  scene.add(new THREE.HemisphereLight(0xc4d2ff, 0x6a5a48, 2.1), moon);
  const camera = new THREE.PerspectiveCamera(62, 2, 0.08, 70);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  const lit = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide });
  scene.add(new THREE.Mesh(yard(THREE), lit), new THREE.Mesh(glows(THREE), glow));

  const o = new THREE.Object3D();
  o.rotation.order = 'YXZ';
  const place = (mesh, i, x, y, z, yaw, sx = 1, sy = sx, sz = sx, tip = 0, roll = 0) => {
    o.position.set(x, y, z);
    o.rotation.set(tip, yaw, roll);
    o.scale.set(sx, sy, sz);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  };
  const instanced = (geometry, material, count) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);
    return mesh;
  };

  // Zombies glow a little, so they stand out against the dark.
  const undead = lit.clone();
  undead.emissive.set(0x26331c);
  const planks = instanced(new THREE.BoxGeometry(GATE * 2, 0.16, 0.08), new THREE.MeshLambertMaterial({ color: 0xd8a55c }), GATES.length * PLANKS);
  const white = new THREE.Color(1, 1, 1);
  const flash = new THREE.Color(3, 3, 3);
  const herd = [1, 2, 3].map((kind) => {
    const mesh = instanced(zombie(THREE, kind), undead, POOL);
    for (let i = 0; i < POOL; i++) mesh.setColorAt(i, white);
    return mesh;
  });
  const soft = blob(THREE, 1, 0.55);
  const shadows = instanced(soft.geometry, soft.material, POOL + 1);
  const hp = new Float32Array(POOL);
  const hurt = new Float32Array(POOL); // seconds a zombie stays bright after being hit
  const walked = new Float32Array(POOL);
  const last = Array.from({ length: POOL }, () => [0, 0]);

  const other = 1 - mine;
  const mate = new THREE.Mesh(defender(THREE, other), lit);
  mate.rotation.order = 'YXZ';
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: badge(THREE, other), depthTest: false }));
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.25, 24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x6bff9a, side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false }));
  ring.position.y = 0.04;
  scene.add(mate, tag, ring);

  const held = guns(THREE).map((geometry) => new THREE.Mesh(geometry, lit));
  const muzzle = new THREE.Mesh(new THREE.OctahedronGeometry(0.08), new THREE.MeshBasicMaterial({ color: 0xffd36b }));
  const hands = new THREE.Group();
  hands.scale.setScalar(0.6);
  hands.add(...held, muzzle);
  camera.add(hands);

  const tracerPos = new Float32Array(SHOTS * 6);
  const tracerGeo = new THREE.BufferGeometry();
  tracerGeo.setAttribute('position', new THREE.BufferAttribute(tracerPos, 3));
  const tracers = new THREE.LineSegments(tracerGeo, new THREE.LineBasicMaterial({ color: 0xffe9a0 }));
  tracers.frustumCulled = false;
  const life = new Float32Array(SHOTS);
  let shotAt = 0;

  const bitPos = new Float32Array(BITS * 3).fill(-50);
  const bitColor = new Float32Array(BITS * 3);
  const bitVel = new Float32Array(BITS * 3);
  const bitLife = new Float32Array(BITS);
  const bitGeo = new THREE.BufferGeometry();
  bitGeo.setAttribute('position', new THREE.BufferAttribute(bitPos, 3));
  bitGeo.setAttribute('color', new THREE.BufferAttribute(bitColor, 3));
  const bits = new THREE.Points(bitGeo, new THREE.PointsMaterial({ size: 0.17, vertexColors: true }));
  bits.frustumCulled = false;
  scene.add(tracers, bits);
  const tint = new THREE.Color();
  let bitAt = 0;

  let time = 0;
  let kick = 0;
  let flare = 0;
  let walk = 0;
  const was = { x: 0, z: 0 };

  return {
    scene,
    camera,
    /** A burst of chips at a point. */
    puff(x, y, z, hex, n = 8) {
      tint.set(hex);
      for (let i = 0; i < (calm ? n / 2 : n); i++) {
        const k = bitAt * 3;
        bitPos.set([x, y, z], k);
        bitColor.set([tint.r, tint.g, tint.b], k);
        bitVel.set([(Math.random() - 0.5) * 4, Math.random() * 3.5, (Math.random() - 0.5) * 4], k);
        bitLife[bitAt] = 0.5;
        bitAt = (bitAt + 1) % BITS;
      }
      bitGeo.attributes.color.needsUpdate = true;
    },
    tracer(from, to) {
      // Starts a little ahead, so your own line does not cross the whole screen.
      const d = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) || 1;
      const k = Math.min(0.5, 1.1 / d);
      tracerPos.set([from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, from[2] + (to[2] - from[2]) * k, ...to], shotAt * 6);
      life[shotAt] = 0.07;
      shotAt = (shotAt + 1) % SHOTS;
    },
    fire() {
      kick = calm ? 0.3 : 1;
      flare = 0.05;
    },
    plank(g) {
      const at = GATES[g];
      this.puff(at.x, 1, at.z, 0xd8a55c, 6);
    },
    draw(state, poses, dt) {
      time += dt;
      const me = state.bodies[mine];
      const p = poses[mine];
      camera.position.set(p.x, me.down ? 0.55 : EYE, p.z);
      // Own look straight from the body: it is already this phone's prediction.
      camera.rotation.set(me.pitch, p.yaw, me.down && !calm ? 0.35 : 0);

      for (let g = 0; g < GATES.length; g++) {
        const at = GATES[g];
        for (let i = 0; i < PLANKS; i++) {
          const up = state.boards[g] > (BOARDS / PLANKS) * i ? 1 : 0;
          place(planks, g * PLANKS + i, at.x + at.ox * 0.1, 0.55 + i * 0.5, at.z + at.oz * 0.1, at.ox ? Math.PI / 2 : 0, up, up, up, 0, (i - 1) * 0.07);
        }
      }
      planks.instanceMatrix.needsUpdate = true;

      const count = [0, 0, 0];
      let shade = 0;
      for (let n = 0; n < POOL; n++) {
        const z = state.bodies[2 + n];
        if (!z.kind) {
          hp[n] = walked[n] = 0;
          continue;
        }
        const q = poses[2 + n];
        const kind = z.kind - 1;
        if (z.hp < hp[n]) hurt[n] = 0.09;
        hp[n] = z.hp;
        hurt[n] -= dt;
        const moved = Math.hypot(q.x - last[n][0], q.z - last[n][1]);
        last[n][0] = q.x;
        last[n][1] = q.z;
        if (moved < 1) walked[n] += moved;
        const gait = walked[n] * [3.4, 2.6, 2.4][kind];
        const bob = Math.abs(Math.sin(gait)) * [0.07, 0.14, 0.08][kind];
        const sway = calm ? 0 : Math.sin(gait) * [0.09, 0.05, 0.11][kind];
        const lunge = z.cool > KINDS[z.kind].every - 0.45 ? -0.35 : 0; // tipping into a swing
        const i = count[kind]++;
        place(herd[kind], i, q.x, bob, q.z, q.yaw, 1, 1, 1, lunge, sway);
        herd[kind].setColorAt(i, hurt[n] > 0 ? flash : white);
        const r = KINDS[z.kind].r * 1.5;
        place(shadows, shade++, q.x, 0.02, q.z, 0, r);
      }
      herd.forEach((mesh, i) => {
        mesh.count = count[i];
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
      });

      const them = state.bodies[other];
      const t = poses[other];
      mate.position.set(t.x, them.down ? 0.2 : 0, t.z);
      mate.rotation.set(them.down ? Math.PI / 2 : 0, t.yaw, 0);
      place(shadows, shade++, t.x, 0.02, t.z, 0, 0.7);
      shadows.count = shade;
      shadows.instanceMatrix.needsUpdate = true;
      const far = Math.hypot(t.x - p.x, t.z - p.z);
      tag.position.set(t.x, them.down ? 1.3 : 2.3 + far * 0.01, t.z);
      tag.scale.setScalar(Math.max(0.34, far * 0.035));
      tag.visible = them.down > 0 || far > 3;
      const fallen = them.down ? t : me.down ? p : null;
      ring.visible = !!fallen;
      if (fallen) {
        const rev = them.down ? them.rev : me.rev;
        ring.position.set(fallen.x, 0.05, fallen.z);
        ring.scale.setScalar(1.6 - rev * 0.9); // closes in as the revive fills
      }

      kick = Math.max(0, kick - dt * 8);
      flare -= dt;
      const speed = Math.hypot(p.x - was.x, p.z - was.z);
      was.x = p.x;
      was.z = p.z;
      if (speed > 0.005 && speed < 1) walk += speed * 2.6;
      const bob = calm ? 0 : Math.sin(walk) * 0.012;
      hands.visible = !me.down;
      hands.position.set(0.19 + bob, -0.17 - Math.abs(bob) - (me.reload > 0 ? 0.09 : 0), -0.52 + kick * 0.05);
      hands.rotation.set(0.04 + kick * 0.14 - (me.reload > 0 ? 0.7 : 0), 0.13, 0);
      held[0].visible = me.gun === 0;
      held[1].visible = me.gun === 1;
      muzzle.visible = flare > 0;
      muzzle.position.set(0, 0.01, me.gun ? -0.7 : -0.31);
      muzzle.rotation.z = time * 40;

      for (let i = 0; i < SHOTS; i++) {
        if (life[i] > 0 && (life[i] -= dt) <= 0) {
          tracerPos.fill(0, i * 6, i * 6 + 6);
          tracerPos[i * 6 + 1] = tracerPos[i * 6 + 4] = -50;
        }
      }
      tracerGeo.attributes.position.needsUpdate = true;
      for (let i = 0; i < BITS; i++) {
        if (bitLife[i] <= 0) continue;
        bitLife[i] -= dt;
        bitVel[i * 3 + 1] -= 11 * dt;
        for (let k = 0; k < 3; k++) bitPos[i * 3 + k] += bitVel[i * 3 + k] * dt;
        if (bitLife[i] <= 0) bitPos[i * 3 + 1] = -50;
      }
      bitGeo.attributes.position.needsUpdate = true;
    },
  };
}
