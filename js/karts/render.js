// The 3D view: the track is a few merged meshes with baked colours, everything else is small.
// No shadow maps or textures beyond the two number plates.
import { blob } from '../games/three-view.js';
import { HALF, LENGTH, locate, point, sampleAt, TRACK, WALL } from './track.js';
import { BOXES, CHARGE, MUD, PADS } from './sim.js';

export const COLORS = [0x3b9dff, 0xff4d5e];
const SKY = 0x8fd0f0;
const GROUND = -3;
const ROW = 4; // metres of track per row of polygons
const CHUNKS = 16; // small enough for the camera to cull most of the lap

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
  /** Box by centre and size, turned by `yaw`, sides shaded so it reads without lights. */
  const box = (x, y, z, w, h, d, hex, yaw = 0) => {
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const at = (i, j, k) => [x + (i * w * cos + k * d * sin) / 2, y + (j * h) / 2, z + (-i * w * sin + k * d * cos) / 2];
    const shade = (f) => c.set(hex).multiplyScalar(f).getHex();
    const top = shade(1);
    const side = shade(0.78);
    const end = shade(0.6);
    quad(at(-1, 1, -1), at(-1, 1, 1), at(1, 1, 1), at(1, 1, -1), top);
    quad(at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1), end);
    quad(at(1, -1, -1), at(-1, -1, -1), at(-1, 1, -1), at(1, 1, -1), end);
    quad(at(1, -1, 1), at(1, -1, -1), at(1, 1, -1), at(1, 1, 1), side);
    quad(at(-1, -1, -1), at(-1, -1, 1), at(-1, 1, 1), at(-1, 1, -1), side);
  };
  const geometry = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    g.computeVertexNormals();
    return g;
  };
  return { tri, quad, box, geometry };
}

const xyz = (s, lat, up = 0) => {
  const p = point(s, lat);
  return [p.x, p.y + up, p.z];
};

/** One cross-section of the whole corridor at s: bank, wall, grass, kerb, road, racing line and back. */
function section(s) {
  const p = sampleAt(s);
  // The bank must not fold over itself inside a tight bend.
  const reach = (side) => Math.max(WALL + 0.5, Math.min(WALL + 5, p.curve * side < 0 ? 1 / Math.abs(p.curve) - 0.5 : Infinity));
  const foot = (side) => {
    const q = point(s, side * reach(side));
    return [q.x, GROUND, q.z];
  };
  return [foot(-1), xyz(s, -WALL, 1), xyz(s, -WALL), xyz(s, -HALF - 0.9, 0.02), xyz(s, -HALF, 0.03),
    xyz(s, p.line - 0.45, 0.04), xyz(s, p.line + 0.45, 0.04),
    xyz(s, HALF, 0.03), xyz(s, HALF + 0.9, 0.02), xyz(s, WALL), xyz(s, WALL, 1), foot(1)];
}

function track(THREE, material) {
  const rows = Math.ceil(LENGTH / ROW);
  const step = LENGTH / rows;
  const meshes = [];
  for (let n = 0; n < CHUNKS; n++) {
    const b = builder(THREE);
    for (let r = Math.floor((n * rows) / CHUNKS); r < Math.floor(((n + 1) * rows) / CHUNKS); r++) {
      const a = section(r * step);
      const z = section((r + 1) * step);
      const odd = r % 2;
      const slab = r % 4 < 2;
      const bank = slab ? 0x5c9c46 : 0x549142;
      const wall = slab ? 0xe8e2d0 : 0x6c7488;
      const grass = slab ? 0x6fbf52 : 0x67b34c;
      const kerb = odd ? 0xffffff : 0xffc53d;
      const road = slab ? 0x565b6e : 0x4f5466;
      const line = odd ? 0x8f96ad : road;
      [bank, wall, grass, kerb, road, line, road, kerb, grass, wall, bank].forEach((hex, i) => b.quad(a[i], a[i + 1], z[i + 1], z[i], hex));
    }
    meshes.push(new THREE.Mesh(b.geometry(), material));
  }
  return meshes;
}

/** Start line and arch, boost pads, mud and the arrow boards before the sharp bends. */
function props(THREE, material) {
  const b = builder(THREE);
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 10; j++) {
      const at = (s, lat) => xyz(s, -HALF + (lat * HALF) / 5, 0.07);
      b.quad(at(i * 1.3, j), at(i * 1.3, j + 1), at((i + 1) * 1.3, j + 1), at((i + 1) * 1.3, j), (i + j) % 2 ? 0xffffff : 0x1a1d2b);
    }
  }
  const gate = point(1.3);
  for (const side of [-1, 1]) {
    const q = point(1.3, side * (WALL - 0.4));
    b.box(q.x, q.y + 3, q.z, 0.6, 6, 0.6, 0x39405a, gate.yaw);
  }
  b.box(gate.x, gate.y + 6.2, gate.z, WALL * 2, 1.1, 0.5, 0x2b3050, gate.yaw);
  for (let i = -6; i <= 6; i++) {
    const q = point(1.3, i * 1.3);
    b.box(q.x, q.y + 6.2, q.z, 0.65, 0.65, 0.62, i % 2 ? 0xffc53d : 0xffffff, gate.yaw);
  }
  for (const pad of PADS) {
    for (let i = 0; i < 3; i++) {
      const s = pad.s - 2.4 + i * 1.7;
      const tip = xyz(s + 1.6, pad.lat, 0.09);
      for (const side of [-1, 1]) b.quad(xyz(s, pad.lat + side * 2, 0.09), xyz(s + 0.9, pad.lat + side * 2, 0.09), tip, xyz(s + 0.7, pad.lat, 0.09), 0xffa21f);
    }
  }
  for (const m of MUD) {
    const rim = (i) => {
      const a = (i / 10) * Math.PI * 2;
      const r = m.r * (i % 2 ? 0.82 : 1.1);
      return xyz(m.s + Math.sin(a) * r, m.lat + Math.cos(a) * r, 0.08);
    };
    for (let i = 0; i < 10; i++) b.tri(xyz(m.s, m.lat, 0.08), rim(i), rim((i + 1) % 10), i % 2 ? 0x6b4a2e : 0x7a5636);
  }
  // Arrow boards on the outside of each sharp bend, pointing the way.
  for (let s = 0, last = -30; s < LENGTH; s++) {
    if (Math.abs(TRACK[s].curve) < 0.04 || s - last < 14) continue;
    last = s;
    const turn = Math.sign(TRACK[s].curve); // positive: left
    const lat = turn * (WALL + 0.7);
    const p = point(s, lat);
    b.box(p.x, p.y + 2.2, p.z, 2.6, 1.5, 0.2, 0x22263a, p.yaw);
    const at = (dx, dy) => [p.x + Math.cos(p.yaw) * dx + Math.sin(p.yaw) * 0.13, p.y + 2.2 + dy, p.z - Math.sin(p.yaw) * dx + Math.cos(p.yaw) * 0.13];
    for (const o of [-0.55, 0.45]) {
      b.quad(at(o - turn * 0.35, 0), at(o + turn * 0.1, 0.55), at(o + turn * 0.45, 0.55), at(o, 0), 0xffe36b);
      b.quad(at(o - turn * 0.35, 0), at(o, 0), at(o + turn * 0.45, -0.55), at(o + turn * 0.1, -0.55), 0xffe36b);
    }
  }
  return new THREE.Mesh(b.geometry(), material);
}

/** Trees and poles beyond the walls: the things that show how fast you go. */
function trees(THREE, material) {
  const b = builder(THREE);
  for (let i = 0; i < 3; i++) b.tri([-0.3, 0, 0], [0.3, 0, 0], [0, 1.4, 0], 0x7a5433);
  for (const [y, r, h, hex] of [[0.8, 1.6, 2.2, 0x2f8f54], [2, 1.15, 1.9, 0x3fa565]]) {
    const rim = (i) => [Math.cos((i / 6) * Math.PI * 2) * r, y, Math.sin((i / 6) * Math.PI * 2) * r];
    for (let i = 0; i < 6; i++) b.tri(rim(i), rim((i + 1) % 6), [0, y + h, 0], i % 2 ? hex : 0x277a47);
  }
  const count = 44;
  const mesh = new THREE.InstancedMesh(b.geometry(), material, count);
  const o = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? 1 : -1;
    const s = (i / count) * LENGTH + ((i * 37) % 11);
    const bend = sampleAt(s).curve * side < 0;
    const out = bend ? 2.4 : 2.6 + ((i * 53) % 7) * 0.4; // clear of the wall, branches included
    const q = point(s, side * (WALL + out));
    // Stand on the bank that falls away behind the wall.
    o.position.set(q.x, q.y + 1 - (q.y + 1 - GROUND) * (out / 5) - 0.4, q.z);
    o.scale.setScalar(0.8 + ((i * 29) % 10) / 18);
    o.rotation.y = i;
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  }
  return mesh;
}

/** Kart 1 is round everywhere, kart 2 is square everywhere: told apart without colour. */
function kart(THREE, side, material, owned) {
  const color = COLORS[side];
  const group = new THREE.Group();
  const b = builder(THREE);
  const dark = 0x1c1f2e;
  b.box(0, 0.42, 0.05, 1.2, 0.34, 2, color);
  b.box(0, 0.36, -1.15, side ? 1.3 : 0.6, 0.22, 0.45, side ? color : 0xffffff);
  b.box(0, 0.66, -0.55, 0.7, 0.18, 0.7, side ? 0x22263a : color);
  b.box(0, 0.75, 0.45, 0.8, 0.4, 0.5, 0x39405a);
  b.box(0, 1.05, 0.25, 0.55, 0.45, 0.4, 0xf4f6ff); // driver
  for (const x of [-0.72, 0.72]) {
    for (const [z, r] of [[-0.75, 0.52], [0.75, 0.62]]) {
      b.box(x, r / 2, z, 0.34, r, r, dark);
      b.box(x * 1.25, r / 2, z, 0.05, r / 2.2, r / 2.2, 0xffe36b);
    }
  }
  // The helmet and the wing on its pole repeat the shape.
  const disc = (y, z, r, hex, n) => {
    const at = (i) => [Math.cos((i / n) * Math.PI * 2 + (n === 4 ? Math.PI / 4 : 0)) * r, y + Math.sin((i / n) * Math.PI * 2 + (n === 4 ? Math.PI / 4 : 0)) * r, z];
    for (let i = 0; i < n; i++) b.tri([0, y, z], at(i), at(i + 1), hex);
  };
  if (side) b.box(0, 1.46, 0.25, 0.46, 0.4, 0.46, color);
  else {
    for (const z of [0.02, 0.48]) disc(1.46, z, 0.3, color, 10);
    b.box(0, 1.46, 0.25, 0.4, 0.4, 0.44, color);
  }
  for (const x of [-0.45, 0.45]) b.box(x, 0.85, 1, 0.08, 0.5, 0.08, dark);
  b.box(0, 1.1, 1.05, 1.35, 0.09, 0.34, color);
  group.add(new THREE.Mesh(b.geometry(), material));

  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshBasicMaterial({ map: badge(THREE, side), transparent: true }));
  plate.position.set(0, 0.62, 1.23);
  group.add(plate);
  owned.push(plate);
  return group;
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

export function createView(THREE, { mine, calm }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 50, 140);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6a7f6a, 2), new THREE.DirectionalLight(0xfff2d0, 1.2));
  const camera = new THREE.PerspectiveCamera(58, 2, 0.3, 145);

  const baked = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const lit = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x4d8a3e }));
  ground.position.y = GROUND - 0.05;
  scene.add(ground, ...track(THREE, baked), props(THREE, baked), trees(THREE, baked));

  const owned = [];
  const karts = [0, 1].map((side) => {
    const group = kart(THREE, side, lit, owned);
    group.rotation.order = 'YXZ';
    const shadow = blob(THREE, 1.5, 0.45);
    const shield = new THREE.Mesh(new THREE.IcosahedronGeometry(1.7, 1),
      new THREE.MeshBasicMaterial({ color: 0x9ff3ff, wireframe: true, transparent: true, opacity: 0.6 }));
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.3, 6).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffa21f }));
    flame.position.set(0, 0.5, 1.8);
    group.add(flame);
    scene.add(group, shadow, shield);
    return { group, shadow, shield, flame };
  });
  // A tag over the rival, to find them at a distance.
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: badge(THREE, 1 - mine), depthTest: false }));
  scene.add(tag);

  const o = new THREE.Object3D();
  const instances = (geometry, color, count) => {
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial({ color, flatShading: true }), count);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  const boxes = instances(new THREE.OctahedronGeometry(0.85), 0xffd23f, BOXES.length);
  boxes.material.emissive.set(0x6a4a00);
  const slicks = instances(new THREE.CircleGeometry(1.3, 9).rotateX(-Math.PI / 2), 0x1b1430, 6);
  slicks.material.emissive.set(0x2a1650);
  const pucks = [0, 1].map(() => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.5, 8), new THREE.MeshBasicMaterial({ color: 0xff8a1f }));
    mesh.add(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.58, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })));
    scene.add(mesh);
    return mesh;
  });

  const SPARKS = 24;
  const sparkPos = new Float32Array(SPARKS * 3);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ size: 0.28, color: 0xffffff }));
  sparks.frustumCulled = false;
  scene.add(sparks);

  let camYaw = null;
  let time = 0;
  let shake = 0;

  return {
    scene,
    camera,
    bump(amount) { if (!calm) shake = Math.max(shake, amount); },
    draw(state, poses, dt) {
      time += dt;
      for (let i = 0; i < 2; i++) {
        const k = state.bodies[i];
        const p = poses[i];
        const view = karts[i];
        const slope = sampleAt(k.s).slope * Math.cos(p.yaw - sampleAt(k.s).yaw);
        view.group.position.set(p.x, p.y + (k.v > 2 && !calm ? Math.abs(Math.sin(time * 31 + i)) * 0.025 : 0), p.z);
        const spin = k.spin > 0 && !calm ? (1.1 - k.spin) * 11.4 : 0;
        view.group.rotation.set(Math.atan(slope), p.yaw - k.drift * 0.3 + spin, k.drift * 0.07);
        view.shadow.position.set(p.x, p.y + 0.09, p.z);
        view.shield.visible = k.shield > 0;
        view.shield.position.set(p.x, p.y + 0.8, p.z);
        view.shield.rotation.y = time * 2;
        view.flame.visible = k.boost > 0;
        view.flame.scale.z = 0.8 + Math.sin(time * 40) * 0.25;
      }
      const rival = poses[1 - mine];
      const far = Math.hypot(rival.x - poses[mine].x, rival.z - poses[mine].z);
      tag.visible = far > 14;
      tag.position.set(rival.x, rival.y + 2.4 + far * 0.012, rival.z);
      tag.scale.setScalar(Math.max(0.75, far * 0.035));

      for (let i = 0; i < BOXES.length; i++) {
        const b = BOXES[i];
        o.position.set(b.x, b.y + 1 + Math.sin(time * 3 + i) * 0.12, b.z);
        o.rotation.set(0, time * 2 + i, 0);
        o.scale.setScalar(state.boxes[i] > 0 ? 0 : 1);
        o.updateMatrix();
        boxes.setMatrixAt(i, o.matrix);
      }
      boxes.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < 6; i++) {
        const s = state.slicks[i];
        o.position.set(s ? s.x : 0, s ? s.y + 0.1 : 0, s ? s.z : 0);
        o.rotation.set(0, i, 0);
        o.scale.setScalar(s ? 1 : 0);
        o.updateMatrix();
        slicks.setMatrixAt(i, o.matrix);
      }
      slicks.instanceMatrix.needsUpdate = true;
      pucks.forEach((mesh, i) => {
        const p = poses[2 + i];
        mesh.visible = state.bodies[2 + i].on === 1;
        mesh.position.set(p.x, p.y + 0.5, p.z);
        mesh.rotation.y = time * 12;
      });

      const me = state.bodies[mine];
      const p = poses[mine];
      // Sparks under the back wheels of a drift: blue once a small boost is ready, orange for a big one.
      sparks.visible = false;
      for (let i = 0; i < 2 && !sparks.visible; i++) {
        const k = state.bodies[i === 0 ? mine : 1 - mine];
        if (!k.drift) continue;
        const q = poses[i === 0 ? mine : 1 - mine];
        const yaw = q.yaw - k.drift * 0.3;
        for (let n = 0; n < SPARKS; n++) {
          const t = (time * 3 + n / SPARKS) % 1;
          const side = n % 2 ? 0.75 : -0.75;
          const back = 1 + t * 1.3;
          sparkPos[n * 3] = q.x + Math.cos(yaw) * side + Math.sin(yaw) * back;
          sparkPos[n * 3 + 1] = q.y + 0.15 + t * (1 - t) * (1 + (n % 3) * 0.4);
          sparkPos[n * 3 + 2] = q.z - Math.sin(yaw) * side + Math.cos(yaw) * back;
        }
        sparks.material.color.set(k.charge >= CHARGE[1] ? 0xff8a1f : k.charge >= CHARGE[0] ? 0x3fe0ff : 0xfff3b0);
        sparkGeo.attributes.position.needsUpdate = true;
        sparks.visible = true;
      }

      // The camera trails the direction of travel, so a drift shows the kart sideways.
      const want = p.yaw + me.drift * 0.06;
      if (camYaw === null) camYaw = want;
      camYaw += Math.atan2(Math.sin(want - camYaw), Math.cos(want - camYaw)) * (1 - Math.exp(-dt * 7));
      shake = Math.max(0, shake - dt * 3);
      const jolt = shake ? Math.sin(time * 60) * shake * 0.25 : 0;
      const back = 6.2;
      let x = p.x + Math.sin(camYaw) * back + jolt;
      let z = p.z + Math.cos(camYaw) * back;
      // Outside the wall the bank would hide your own kart: stay over the corridor.
      const at = locate(x, z, me.s - back);
      const over = at.lat - Math.max(1 - WALL, Math.min(WALL - 1, at.lat));
      x += at.p.tz * over;
      z -= at.p.tx * over;
      camera.position.set(x, p.y + 3.1, z);
      camera.lookAt(p.x - Math.sin(camYaw) * 5, p.y + 0.9, p.z - Math.cos(camYaw) * 5);
      // A rival right behind would fill the screen: leave only its shadow until it pulls alongside.
      karts[1 - mine].group.visible = Math.hypot(rival.x - camera.position.x, rival.z - camera.position.z) > 4.5;
      const fov = 56 + (calm ? 0 : Math.max(0, me.v - 10) * 0.55 + (me.boost > 0 ? 8 : 0));
      if (Math.abs(camera.fov - fov) > 0.05) {
        camera.fov += (fov - camera.fov) * Math.min(1, dt * 6);
        camera.updateProjectionMatrix();
      }
    },
  };
}
