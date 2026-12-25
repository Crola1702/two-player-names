// The 3D view: the archipelago is one merged mesh with baked colours, the moving things are few.
import { blob } from '../games/three-view.js';
import { CLOUDS, CRATES, DOWN_TIME, ground, ISLANDS, RADIUS, RINGS, wrap } from './sim.js';

export const COLORS = [0x3b9dff, 0xff4d5e];
const SKY = 0x9fdcff;
const PUFFS = 70;
const TRACERS = 5; // per plane

/** Collects coloured triangles into one geometry. */
function builder(THREE) {
  const position = [];
  const color = [];
  const c = new THREE.Color();
  const tri = (a, b, d, hex) => {
    c.set(hex);
    for (const p of [a, b, d]) {
      position.push(...p);
      color.push(c.r, c.g, c.b);
    }
  };
  const quad = (a, b, d, e, hex) => { tri(a, b, d, hex); tri(a, d, e, hex); };
  /** Box by centre and size, sides shaded so it reads without lights. */
  const box = (x, y, z, w, h, d, hex) => {
    const at = (i, j, k) => [x + (i * w) / 2, y + (j * h) / 2, z + (k * d) / 2];
    const shade = (f) => c.set(hex).multiplyScalar(f).getHex();
    const [top, side, end] = [shade(1), shade(0.78), shade(0.6)];
    quad(at(-1, 1, -1), at(-1, 1, 1), at(1, 1, 1), at(1, 1, -1), top);
    quad(at(-1, -1, 1), at(1, -1, 1), at(1, -1, -1), at(-1, -1, -1), end);
    quad(at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1), end);
    quad(at(1, -1, -1), at(-1, -1, -1), at(-1, 1, -1), at(1, 1, -1), end);
    quad(at(1, -1, 1), at(1, -1, -1), at(1, 1, -1), at(1, 1, 1), side);
    quad(at(-1, -1, -1), at(-1, -1, 1), at(-1, 1, 1), at(-1, 1, -1), side);
  };
  /** Flat circle (n = 12) or square (n = 4) facing up. */
  const disc = (x, y, z, r, hex, n) => {
    const turn = n === 4 ? Math.PI / 4 : 0;
    const size = n === 4 ? r * 1.25 : r;
    const at = (i) => [x + Math.cos((i / n) * Math.PI * 2 + turn) * size, y, z + Math.sin((i / n) * Math.PI * 2 + turn) * size];
    for (let i = 0; i < n; i++) tri([x, y, z], at(i + 1), at(i), hex);
  };
  const geometry = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    g.computeVertexNormals();
    return g;
  };
  return { tri, quad, box, disc, geometry };
}

/** Islands, sea ripples and the buoys round the edge of the map. */
function land(THREE, material) {
  const b = builder(THREE);
  ISLANDS.forEach((s, n) => {
    const ring = (k, y) => (i) => {
      const a = (i / 12) * Math.PI * 2;
      return [s.x + Math.cos(a) * s.r * k, y, s.z + Math.sin(a) * s.r * k];
    };
    // The same slope the rules collide with: flat top inside 0.286 of the radius.
    const at = (h) => ring(1 - h / 1.4, s.h * h);
    const bands = [[ring(1.12, 0.05), at(0), 0xbfeff0], [at(0), at(0.18), 0xf2dc9b], [at(0.18), at(0.72), 0x5fae4b], [at(0.72), at(1), n % 4 < 2 ? 0x8d7a66 : 0x4f9a42]];
    for (const [low, high, hex] of bands) {
      for (let i = 0; i < 12; i++) b.quad(low(i), high(i), high(i + 1), low(i + 1), i % 2 ? hex : new THREE.Color(hex).multiplyScalar(0.9).getHex());
    }
    const top = at(1);
    for (let i = 0; i < 12; i++) b.tri([s.x, s.h, s.z], top(i + 1), top(i), 0x6fbf52);
    for (let t = 0; t < 4; t++) {
      const a = t * 1.9 + (n >> 1);
      const d = s.r * (0.15 + 0.12 * t);
      const x = s.x + Math.cos(a) * d * (n % 2 ? -1 : 1);
      const z = s.z + Math.sin(a) * d * (n % 2 ? -1 : 1);
      const y = ground(x, z) - 0.2;
      const rim = (i) => [x + Math.cos((i / 5) * Math.PI * 2) * 1.6, y + 0.6, z + Math.sin((i / 5) * Math.PI * 2) * 1.6];
      for (let i = 0; i < 5; i++) b.tri(rim(i + 1), rim(i), [x, y + 4, z], i % 2 ? 0x2f8f54 : 0x23744a);
    }
  });
  for (let i = 0; i < 220; i++) {
    const r = Math.sqrt((i + 0.5) / 220) * 230;
    const a = i * 2.39996;
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    const w = 2 + (i % 4);
    b.quad([x - w, 0.04, z], [x, 0.04, z + 0.7], [x + w, 0.04, z], [x, 0.04, z - 0.7], i % 3 ? 0x4a9ac4 : 0x8cc9e2);
  }
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const x = Math.cos(a) * (RADIUS + 12);
    const z = Math.sin(a) * (RADIUS + 12);
    b.box(x, 2, z, 1.6, 4, 1.6, i % 2 ? 0xffc53d : 0xffffff);
    b.box(x, 4.6, z, 2.6, 1.2, 2.6, 0x39405a);
  }
  return new THREE.Mesh(b.geometry(), material);
}

/** Plane 1 has a round nose, wings and badge, plane 2 square ones: told apart without colour. */
function plane(THREE, side, material) {
  const color = COLORS[side];
  const n = side ? 4 : 12;
  const b = builder(THREE);
  const dark = 0x1c1f2e;
  // Nose towards -z.
  b.box(0, 0, 0, 0.8, 0.8, 2.6, color);
  b.box(0, -0.02, 1.75, 0.45, 0.45, 0.9, color);
  b.box(0, 0, -1.45, side ? 0.9 : 0.6, side ? 0.9 : 0.6, 0.35, 0xffffff);
  b.box(0, 0.55, 0.25, 0.5, 0.35, 0.6, 0x2b3050); // cockpit
  b.box(0, 0.78, 0.3, 0.3, 0.2, 0.3, 0xffe0b0); // pilot
  b.box(0, 0.12, -0.35, 4.4, 0.16, 1.1, color);
  b.box(0, 0.05, 1.95, 1.9, 0.12, 0.6, color);
  b.box(0, 0.55, 2.05, 0.14, 0.9, 0.55, 0xffffff);
  for (const x of [-2.2, 2.2]) {
    if (side) b.box(x, 0.12, -0.35, 0.5, 0.2, 1.3, 0xffffff);
    else b.disc(x, 0.21, -0.35, 0.65, 0xffffff, 12);
    b.disc(x, 0.23, -0.35, 0.42, color, n);
    b.box(x * 0.35, -0.65, -0.3, 0.14, 0.6, 0.14, dark);
    b.box(x * 0.35, -1, -0.3, 0.2, 0.42, 0.42, dark);
  }
  const group = new THREE.Group();
  const prop = new THREE.Mesh(new THREE.BoxGeometry(2, 0.14, 0.06), new THREE.MeshBasicMaterial({ color: 0x2b3050 }));
  prop.position.z = -1.68;
  group.add(new THREE.Mesh(b.geometry(), material), prop);
  group.rotation.order = 'YXZ';
  return { group, prop };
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

/** A striped canopy with its pilot hanging below. */
function chute(THREE, side, material) {
  const b = builder(THREE);
  const rim = (i, r, y) => [Math.cos((i / 8) * Math.PI * 2) * r, y, Math.sin((i / 8) * Math.PI * 2) * r];
  for (let i = 0; i < 8; i++) {
    const hex = i % 2 ? COLORS[side] : 0xffffff;
    b.quad(rim(i, 2.4, 2), rim(i + 1, 2.4, 2), rim(i + 1, 1.5, 3.1), rim(i, 1.5, 3.1), hex);
    b.tri(rim(i, 1.5, 3.1), rim(i + 1, 1.5, 3.1), [0, 3.5, 0], hex);
    if (i % 2) b.tri(rim(i, 2.4, 2), rim(i + 0.15, 2.4, 2), [0, 0.2, 0], 0x39405a);
  }
  b.box(0, -0.2, 0, 0.6, 0.8, 0.45, COLORS[side]);
  b.box(0, 0.45, 0, 0.5, 0.5, 0.5, 0xffe0b0);
  for (const x of [-0.18, 0.18]) b.box(x, -0.85, 0, 0.2, 0.55, 0.2, 0x1c1f2e);
  return new THREE.Mesh(b.geometry(), material);
}

export function createView(THREE, { mine, calm }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 110, 330);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6a8fa0, 2), new THREE.DirectionalLight(0xfff2d0, 1.2));
  const camera = new THREE.PerspectiveCamera(62, 2, 0.5, 340);

  const baked = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const lit = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x3a86b8 }));
  scene.add(sea, land(THREE, baked));

  const o = new THREE.Object3D();
  const instances = (geometry, material, count) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  const put = (mesh, n, x, y, z, sx, sy = sx, sz = sx, yaw = 0, pitch = 0) => {
    o.position.set(x, y, z);
    o.rotation.set(pitch, yaw, 0, 'YXZ');
    o.scale.set(sx, sy, sz);
    o.updateMatrix();
    mesh.setMatrixAt(n, o.matrix);
  };

  const clouds = instances(new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x707a88, flatShading: true }), CLOUDS.length * 4);
  const lumps = CLOUDS.flatMap((c) => [[0, 0, 0, 7], [6, -1, 1, 5], [-6, -1, -1, 5], [1, 2, -2, 5]]
    .map(([x, y, z, r]) => ({ x: c.x + x, y: c.y + y, z: c.z + z, r })));
  /** Lumps near our own plane or camera melt away: the rival still sees us hidden, we are never blind. */
  const part = (me) => {
    const near = (q, at) => Math.hypot(q.x - at.x, q.y - at.y, q.z - at.z) - q.r;
    lumps.forEach((q, i) => {
      const r = q.r * Math.max(0, Math.min(1, (Math.min(near(q, me), near(q, camera.position)) - 1) / 8));
      put(clouds, i, q.x, q.y, q.z, r, r * 0.6, r);
    });
    clouds.instanceMatrix.needsUpdate = true;
  };

  const rings = instances(new THREE.TorusGeometry(5, 0.55, 5, 14), new THREE.MeshBasicMaterial({ color: 0xffc53d }), RINGS.length);
  const crate = builder(THREE);
  crate.box(0, 0, 0, 2.4, 2.4, 2.4, 0x2fbf71);
  crate.box(0, 0, 0, 2.5, 1.6, 0.55, 0xffffff);
  crate.box(0, 0, 0, 2.5, 0.55, 1.6, 0xffffff);
  crate.box(0, 0, 0, 0.55, 1.6, 2.5, 0xffffff);
  crate.box(0, 0, 0, 1.6, 0.55, 2.5, 0xffffff);
  const crates = instances(crate.geometry(), baked, CRATES.length);
  const tracers = instances(new THREE.BoxGeometry(0.28, 0.28, 3), new THREE.MeshBasicMaterial({ color: 0xffb01f }), TRACERS * 2);
  const puffs = instances(new THREE.OctahedronGeometry(1), new THREE.MeshBasicMaterial({ color: 0xffffff }), PUFFS);
  const bits = Array.from({ length: PUFFS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 1, size: 0 }));
  const color = new THREE.Color();
  for (let i = 0; i < PUFFS; i++) puffs.setColorAt(i, color.set(0xffffff));
  let nextPuff = 0;
  const puff = (x, y, z, hex, size, life, spread) => {
    const n = nextPuff++ % PUFFS;
    Object.assign(bits[n], { x, y, z, vx: (Math.random() - 0.5) * spread, vy: (Math.random() - 0.5) * spread, vz: (Math.random() - 0.5) * spread, t: life, life, size });
    puffs.setColorAt(n, color.set(hex));
    puffs.instanceColor.needsUpdate = true;
  };

  const planes = [0, 1].map((side) => {
    const view = plane(THREE, side, lit);
    const shadow = blob(THREE, 2.4, 0.4);
    const canopy = chute(THREE, side, lit);
    canopy.visible = false;
    scene.add(view.group, shadow, canopy);
    return { ...view, shadow, canopy, pitch: 0, roll: 0, yaw: null, smoke: 0, down: 0 };
  });
  // A tag over the rival, to find them at a distance.
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: badge(THREE, 1 - mine), depthTest: false, fog: false }));
  scene.add(tag);

  let camYaw = null;
  let time = 0;
  let shake = 0;

  return {
    scene,
    camera,
    bump(amount) { if (!calm) shake = Math.max(shake, amount); },
    burst(p, hex, n, size, spread) {
      for (let i = 0; i < n; i++) puff(p.x, p.y, p.z, hex, size, 0.35 + Math.random() * 0.5, spread);
    },
    draw(state, poses, dt) {
      time += dt;
      for (let i = 0; i < 2; i++) {
        const k = state.bodies[i];
        const p = poses[i];
        const v = planes[i];
        // Only x, y, z and yaw are interpolated: pitch and bank are smoothed here.
        const turning = v.yaw === null || !dt ? 0 : wrap(p.yaw - v.yaw) / dt;
        v.yaw = p.yaw;
        const ease = 1 - Math.exp(-dt * 8);
        v.pitch += (k.pitch - v.pitch) * ease;
        v.roll += (Math.max(-1, Math.min(1, turning * 0.6)) - v.roll) * ease;
        const rolling = k.roll > 0 ? (1 - k.roll / 0.8) * Math.PI * 2 : 0;
        const falling = k.down > 0 ? (DOWN_TIME - k.down) * 7 : 0;
        v.group.position.set(p.x, p.y, p.z);
        v.group.rotation.set(v.pitch, p.yaw, v.roll + rolling + falling);
        v.prop.rotation.z = time * 45;
        // Just back: smaller, then full size.
        v.group.scale.setScalar(k.safe > 1.9 ? 1 - (k.safe - 1.9) : 1);
        const floor = ground(p.x, p.z);
        v.shadow.position.set(p.x, floor + 0.15, p.z);
        v.shadow.scale.setScalar(Math.max(0.45, 1 - (p.y - floor) / 60));

        // The pilot bails out where the plane was hit and drifts down, waving.
        if (k.down > 0 && v.down <= 0) v.canopy.position.set(p.x, p.y + 1, p.z);
        v.down = k.down;
        v.canopy.visible = k.down > 0;
        if (v.canopy.visible) {
          v.canopy.position.y = Math.max(floor + 1.2, v.canopy.position.y - 2.5 * dt);
          v.canopy.rotation.set(0, time, calm ? 0 : Math.sin(time * 4) * 0.2);
        }

        v.smoke -= dt;
        if (v.smoke <= 0 && (k.hp < 45 || k.down > 0 || k.boost > 0)) {
          v.smoke = 0.06;
          const hex = k.down > 0 || k.hp < 45 ? 0x4a4f63 : 0xffffff;
          puff(p.x + Math.sin(p.yaw) * 2.4, p.y, p.z + Math.cos(p.yaw) * 2.4, hex, k.hp < 45 ? 0.6 : 0.3, 0.6, 2);
        }

        for (let n = 0; n < TRACERS; n++) {
          const t = (time * 3 + n / TRACERS) % 1;
          const d = 3 + t * 55;
          const flat = Math.cos(v.pitch) * d;
          const side = (n % 2 ? 1 : -1) * 1.5 * (1 - t);
          put(tracers, i * TRACERS + n,
            p.x - Math.sin(p.yaw) * flat + Math.cos(p.yaw) * side, p.y + Math.sin(v.pitch) * d, p.z - Math.cos(p.yaw) * flat - Math.sin(p.yaw) * side,
            k.fire ? 1 : 0, k.fire ? 1 : 0, k.fire ? 1 : 0, p.yaw, v.pitch);
        }
      }
      tracers.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < PUFFS; i++) {
        const q = bits[i];
        q.t = Math.max(0, q.t - dt);
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        q.z += q.vz * dt;
        put(puffs, i, q.x, q.y, q.z, q.size * (q.t / q.life));
      }
      puffs.instanceMatrix.needsUpdate = true;
      RINGS.forEach((r, i) => put(rings, i, r.x, r.y, r.z, state.taken[i] > 0 ? 0 : 1, undefined, undefined, r.yaw));
      rings.instanceMatrix.needsUpdate = true;
      CRATES.forEach((c, i) => {
        const gone = state.taken[RINGS.length + i] > 0 ? 0 : 1;
        put(crates, i, c.x, c.y + Math.sin(time * 2 + i) * 0.5, c.z, gone, gone, gone, time);
      });
      crates.instanceMatrix.needsUpdate = true;

      const me = state.bodies[mine];
      const p = poses[mine];
      if (camYaw === null || (me.safe > 2.3 && Math.abs(wrap(p.yaw - camYaw)) > 1)) camYaw = p.yaw;
      camYaw += wrap(p.yaw - camYaw) * (1 - Math.exp(-dt * 6));
      shake = Math.max(0, shake - dt * 3);
      const jolt = shake ? Math.sin(time * 60) * shake * 0.4 : 0;
      const pitch = planes[mine].pitch * (me.down > 0 ? 0.3 : 1);
      const x = p.x + Math.sin(camYaw) * 11 + Math.cos(camYaw) * jolt;
      const z = p.z + Math.cos(camYaw) * 11 - Math.sin(camYaw) * jolt;
      camera.position.set(x, Math.max(ground(x, z) + 2, p.y + 4 - Math.sin(pitch) * 8), z);
      camera.lookAt(p.x - Math.sin(camYaw) * 14, p.y + 1.2 + Math.sin(pitch) * 9, p.z - Math.cos(camYaw) * 14);
      camera.updateMatrixWorld();
      part(p);
      const fov = 62 + (!calm && me.boost > 0 ? 9 : 0);
      if (Math.abs(camera.fov - fov) > 0.05) {
        camera.fov += (fov - camera.fov) * Math.min(1, dt * 5);
        camera.updateProjectionMatrix();
      }

      const rival = poses[1 - mine];
      const far = Math.hypot(rival.x - p.x, rival.y - p.y, rival.z - p.z);
      tag.visible = far > 22 && state.bodies[1 - mine].down <= 0;
      tag.position.set(rival.x, rival.y + 2.5 + far * 0.03, rival.z);
      tag.scale.setScalar(Math.max(1, far * 0.038));
    },
  };
}
