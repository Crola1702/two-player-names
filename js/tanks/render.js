// The 3D view of the yard: merged and instanced geometry, small textures made in code, no shadow maps.
import { blob } from '../games/three-view.js';
import { DT } from '../duo3d-sync.js';
import { blockAt, flyShell, forward, HALF, MAPS, PICKUPS, RADIUS, SHELL_SPEED, SHELL_LIFE, STONE, LOW, CRATE } from './sim.js';

export const COLORS = [0x3b9dff, 0xff4d5e];
const PUFFS = 120;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function canvasTexture(THREE, size, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  paint(canvas.getContext('2d'), size);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

/** White number on the player's colour: a circle for 1, a square for 2. */
const badge = (THREE, side) => canvasTexture(THREE, 64, (c) => {
  c.fillStyle = `#${COLORS[side].toString(16).padStart(6, '0')}`;
  c.strokeStyle = '#fff';
  c.lineWidth = 6;
  c.beginPath();
  if (side) c.rect(5, 5, 54, 54);
  else c.arc(32, 32, 28, 0, Math.PI * 2);
  c.fill();
  c.stroke();
  c.fillStyle = '#fff';
  c.font = '900 38px system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(String(side + 1), 32, 35);
});

/** Merges boxes and other shapes into one geometry with a colour per part. */
function builder(THREE) {
  const position = [];
  const normal = [];
  const color = [];
  const c = new THREE.Color();
  const add = (geometry, hex, x = 0, y = 0, z = 0) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.translate(x, y, z);
    c.set(hex);
    position.push(...g.attributes.position.array);
    normal.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) color.push(c.r, c.g, c.b);
  };
  return {
    add,
    box: (x, y, z, w, h, d, hex) => add(new THREE.BoxGeometry(w, h, d), hex, x, y, z),
    geometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
      return g;
    },
  };
}

/** The ground: worn earth, a faint grid to judge distance by, and the pickup pads. */
const ground = (THREE, random) => canvasTexture(THREE, 256, (c, size) => {
  c.fillStyle = '#6e6450';
  c.fillRect(0, 0, size, size);
  for (let i = 0; i < 260; i++) {
    c.fillStyle = random() < 0.5 ? '#0000000e' : '#ffffff0c';
    c.beginPath();
    c.arc(random() * size, random() * size, 2 + random() * 9, 0, Math.PI * 2);
    c.fill();
  }
  c.strokeStyle = '#00000024';
  c.lineWidth = 1;
  for (let i = 0; i <= 8; i++) {
    const at = Math.min(size - 0.5, i * 32 + 0.5);
    c.beginPath();
    c.moveTo(at, 0);
    c.lineTo(at, size);
    c.moveTo(0, at);
    c.lineTo(size, at);
    c.stroke();
  }
  const k = size / (HALF * 2);
  for (const p of PICKUPS) {
    c.strokeStyle = p.kind === 'repair' ? '#8dffab' : '#ffe36b';
    c.lineWidth = 3;
    c.beginPath();
    c.arc((p.x + HALF) * k, (p.z + HALF) * k, 1.8 * k, 0, Math.PI * 2);
    c.stroke();
  }
});

const planks = (THREE) => canvasTexture(THREE, 64, (c) => {
  c.fillStyle = '#c28d4b';
  c.fillRect(0, 0, 64, 64);
  c.strokeStyle = '#6b4423';
  c.lineWidth = 7;
  c.strokeRect(3.5, 3.5, 57, 57);
  c.beginPath();
  c.moveTo(6, 6);
  c.lineTo(58, 58);
  c.moveTo(58, 6);
  c.lineTo(6, 58);
  c.stroke();
});

const bricks = (THREE) => canvasTexture(THREE, 64, (c) => {
  c.fillStyle = '#c9b8a0';
  c.fillRect(0, 0, 64, 64);
  c.fillStyle = '#a4745a';
  for (let row = 0; row < 4; row++) {
    for (let i = -1; i < 2; i++) c.fillRect(i * 32 + (row % 2) * 16 + 2, row * 16 + 2, 29, 13);
  }
});

/** Tank 1 has a round turret, tank 2 a square one: told apart without colour. */
function tank(THREE, side, owned) {
  const color = COLORS[side];
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const hull = builder(THREE);
  const dark = 0x20232f;
  for (const x of [-0.95, 0.95]) {
    hull.box(x, 0.35, 0, 0.55, 0.7, 2.5, dark);
    for (const z of [-0.85, 0, 0.85]) hull.box(x * 1.31, 0.33, z, 0.06, 0.34, 0.34, 0x6c7488);
  }
  hull.box(0, 0.62, 0, 1.45, 0.45, 2.3, color);
  // The front is thick pale armour, the back a hot engine grille: the soft spot.
  hull.box(0, 0.62, -1.27, 2.1, 0.55, 0.28, 0xdfe4f2);
  hull.box(0, 0.93, -1.16, 1.7, 0.12, 0.3, 0xdfe4f2);
  hull.box(0, 0.72, 1.22, 1.4, 0.45, 0.14, 0x3a2418);
  for (const x of [-0.45, -0.15, 0.15, 0.45]) hull.box(x, 0.74, 1.31, 0.14, 0.34, 0.08, 0xffa21f);
  for (const x of [-0.4, 0.4]) hull.box(x, 0.86, 0.95, 0.28, 0.08, 0.45, 0xffa21f);
  const body = new THREE.Mesh(hull.geometry(), material);

  const top = builder(THREE);
  if (side) top.box(0, 1.12, 0.1, 1.25, 0.55, 1.25, color);
  else top.add(new THREE.CylinderGeometry(0.72, 0.8, 0.55, 12), color, 0, 1.12, 0.1);
  top.box(0, 1.14, -1.25, 0.26, 0.26, 1.7, 0x39405a);
  top.box(0, 1.14, -2.12, 0.4, 0.4, 0.22, dark);
  const turret = new THREE.Mesh(top.geometry(), material);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.05).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: badge(THREE, side), transparent: true }));
  plate.position.set(0, 1.42, 0.12);
  turret.add(plate);
  owned.push(plate);

  const group = new THREE.Group();
  group.add(body, turret);
  return { group, turret, material };
}

export function createView(THREE, { mine, calm, state }) {
  const map = MAPS[state.map];
  const scene = new THREE.Scene();
  const sky = 0x1c2142;
  scene.background = new THREE.Color(sky);
  scene.fog = new THREE.Fog(sky, 40, 80);
  const sun = new THREE.DirectionalLight(0xfff2d8, 1.6);
  sun.position.set(2, 8, 3);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x4a4660, 1.9), sun);
  const camera = new THREE.PerspectiveCamera(52, 2, 0.3, 90);
  const owned = [];
  let seed = 11;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: ground(THREE, random) }));
  const outside = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2b2d3f }));
  outside.position.y = -0.05;
  scene.add(floor, outside);
  const rim = builder(THREE);
  for (const s of [-1, 1]) {
    rim.box(0, 0.6, s * (HALF + 0.5), HALF * 2 + 2, 1.2, 1, 0x8b8fa8);
    rim.box(s * (HALF + 0.5), 0.6, 0, 1, 1.2, HALF * 2, 0x7b7f98);
    for (let i = -HALF + 4; i < HALF; i += 8) {
      rim.box(i, 1.26, s * (HALF + 0.5), 1.4, 0.14, 0.7, 0xc9a45a);
      rim.box(s * (HALF + 0.5), 1.26, i, 0.7, 0.14, 1.4, 0xc9a45a);
    }
  }
  scene.add(new THREE.Mesh(rim.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));

  const o = new THREE.Object3D();
  const instanced = (geometry, material, count) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  const place = (mesh, i, x, y, z, sx, sy = sx, sz = sx, ry = 0) => {
    o.position.set(x, y, z);
    o.rotation.set(0, ry, 0);
    o.scale.set(sx, sy, sz);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  };
  const unit = () => new THREE.BoxGeometry(1, 1, 1);
  const stoneParts = builder(THREE);
  stoneParts.box(0, -0.06, 0, 1, 0.88, 1, 0x7d8199);
  stoneParts.box(0, 0.44, 0, 1.0, 0.12, 1.0, 0xc3c7da);
  const blockMeshes = {
    [STONE]: instanced(stoneParts.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), map.blocks.length),
    [LOW]: instanced(unit(), new THREE.MeshLambertMaterial({ map: bricks(THREE) }), map.blocks.length),
    [CRATE]: instanced(unit(), new THREE.MeshLambertMaterial({ map: planks(THREE) }), map.blocks.length),
  };
  const HEIGHT = { [STONE]: 1.9, [LOW]: 1.05, [CRATE]: 1.45 };
  let standing = '';
  function blocks() {
    const now = state.hard.join('');
    if (now === standing) return;
    standing = now;
    map.blocks.forEach((b, i) => {
      for (const kind of [STONE, LOW, CRATE]) {
        // A cracked low wall slumps.
        const h = b.kind === kind && state.hard[i] ? HEIGHT[kind] * (kind === LOW && state.hard[i] === 1 ? 0.6 : 1) : 0;
        place(blockMeshes[kind], i, b.x, h / 2, b.z, h ? b.hw * 2 : 0, h, h ? b.hd * 2 : 0);
      }
    });
    for (const m of Object.values(blockMeshes)) m.instanceMatrix.needsUpdate = true;
  }

  const tanks = [0, 1].map((side) => {
    const t = tank(THREE, side, owned);
    t.shadow = blob(THREE, 1.9, 0.5);
    t.shield = new THREE.Mesh(new THREE.IcosahedronGeometry(2, 1), new THREE.MeshBasicMaterial({ color: 0x9ff3ff, wireframe: true, transparent: true, opacity: 0.45 }));
    scene.add(t.group, t.shadow, t.shield);
    return t;
  });
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: badge(THREE, 1 - mine), depthTest: false }));
  scene.add(tag);

  // Shells and mines: round for player 1, square for player 2.
  const shapes = [() => new THREE.IcosahedronGeometry(0.3, 0), () => new THREE.BoxGeometry(0.46, 0.46, 0.46)];
  const shells = [0, 1].map((i) => instanced(shapes[i](), new THREE.MeshBasicMaterial({ color: [0xbfe6ff, 0xffc4c9][i] }), 16));
  const mines = [0, 1].map((side) => {
    const b = builder(THREE);
    const sides = side ? 4 : 10;
    b.add(new THREE.CylinderGeometry(0.62, 0.7, 0.16, sides).rotateY(Math.PI / 4), 0x1b1d2a, 0, 0.08, 0);
    b.add(new THREE.CylinderGeometry(0.34, 0.4, 0.14, sides).rotateY(Math.PI / 4), COLORS[side], 0, 0.2, 0);
    b.add(new THREE.CylinderGeometry(0.1, 0.1, 0.1, 6), 0xffffff, 0, 0.3, 0);
    return instanced(b.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), 2);
  });

  const pickups = PICKUPS.map((p) => {
    const b = builder(THREE);
    if (p.kind === 'repair') {
      b.box(0, 0, 0, 1.3, 0.45, 0.4, 0x5dff8f);
      b.box(0, 0, 0, 0.45, 1.3, 0.4, 0x5dff8f);
    } else {
      const bolt = new THREE.Shape([[0.15, 0.8], [-0.5, -0.05], [-0.05, -0.05], [-0.2, -0.8], [0.5, 0.15], [0.05, 0.15]].map(([x, y]) => new THREE.Vector2(x, y)));
      b.add(new THREE.ExtrudeGeometry(bolt, { depth: 0.3, bevelEnabled: false }), 0xffd23f, 0, 0, -0.15);
    }
    const mesh = new THREE.Mesh(b.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true }));
    scene.add(mesh);
    return mesh;
  });

  // Where the gun points, up to the first thing in the way.
  const aimLine = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }));
  scene.add(aimLine);

  // One pool for smoke, sparks and debris.
  const puffs = instanced(new THREE.OctahedronGeometry(0.5), new THREE.MeshBasicMaterial(), PUFFS);
  const pool = Array.from({ length: PUFFS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 1, size: 0 }));
  const paint = new THREE.Color();
  for (let i = 0; i < PUFFS; i++) {
    place(puffs, i, 0, -5, 0, 0);
    puffs.setColorAt(i, paint.set(0xffffff));
  }
  let next = 0;
  function burst(x, y, z, hex, count, speed, size, life) {
    for (let n = 0; n < (calm ? Math.ceil(count / 3) : count); n++) {
      const p = pool[next];
      const a = random() * Math.PI * 2;
      const v = speed * (0.4 + random() * 0.6);
      Object.assign(p, { x, y, z, vx: Math.cos(a) * v, vy: random() * speed * 0.7, vz: Math.sin(a) * v, t: life, life, size: size * (0.7 + random() * 0.6) });
      puffs.setColorAt(next, paint.set(hex));
      next = (next + 1) % PUFFS;
    }
    puffs.instanceColor.needsUpdate = true;
  }

  // The guest shows its own shots at once: these fly here and only look like shells.
  const ghosts = [];
  const scratch = {};
  let seen = state.bodies[mine].shots;
  let shellCount = [0, 0];
  const turretShown = [state.bodies[0].turret, state.bodies[1].turret];
  let camYaw = state.bodies[mine].turret;
  const camAt = { x: null, z: 0 };
  let time = 0;
  let shake = 0;
  const recoil = [0, 0];

  function drawShell(x, z, by) {
    const i = shellCount[by];
    if (i >= 16) return;
    shellCount[by]++;
    place(shells[by], i, x, 1.14, z, 1, 1, 1, time * 9);
  }

  return {
    scene,
    camera,
    burst,
    /** A muzzle flash and a kick. */
    fired(side, x, z, turret) {
      const [fx, fz] = forward(turret);
      burst(x + fx * 2.3, 1.15, z + fz * 2.3, 0xffe36b, 6, 3, 0.55, 0.18);
      burst(x + fx * 2.6, 1.15, z + fz * 2.6, 0x9a9db4, 4, 1.2, 0.7, 0.45);
      recoil[side] = 1;
    },
    bump(amount) { if (!calm) shake = Math.max(shake, amount); },
    endShot(n) {
      const i = ghosts.findIndex((g) => g.n === n);
      if (i >= 0) ghosts.splice(i, 1);
    },
    /** Camera and turret jump to a new start instead of swinging there. */
    face(yaw) {
      camYaw = yaw;
      turretShown[mine] = yaw;
      camAt.x = null;
    },
    draw(poses, dt) {
      time += dt;
      blocks();
      const me = state.bodies[mine];
      const rivalPose = poses[1 - mine];

      for (let i = 0; i < 2; i++) {
        const k = state.bodies[i];
        const p = poses[i];
        const t = tanks[i];
        const dead = k.dead > 0;
        turretShown[i] += wrap(k.turret - turretShown[i]) * Math.min(1, dt * (i === mine ? 40 : 18));
        t.group.position.set(p.x, 0, p.z);
        t.group.rotation.y = p.yaw;
        t.turret.rotation.y = wrap(turretShown[i] - p.yaw);
        recoil[i] = Math.max(0, recoil[i] - dt * 6);
        const kick = calm ? 0 : recoil[i] * 0.22;
        t.turret.position.set(Math.sin(t.turret.rotation.y) * kick, 0, Math.cos(t.turret.rotation.y) * kick);
        // A wreck is dark and smokes until it comes back.
        t.material.color.setScalar(dead ? 0.22 : 1);
        if ((dead || k.hp <= 34) && random() < dt * (dead ? 14 : 6)) burst(p.x, 1.3, p.z, 0x4a4c5c, 1, 0.8, 0.8, 0.9);
        t.shadow.position.set(p.x, 0.03, p.z);
        t.shield.visible = !dead && k.safe > 0;
        t.shield.position.set(p.x, 0.8, p.z);
        t.shield.rotation.y = time * 2;
      }
      tag.visible = state.bodies[1 - mine].dead <= 0;
      const far = Math.hypot(rivalPose.x - camera.position.x, rivalPose.z - camera.position.z);
      tag.position.set(rivalPose.x, 3, rivalPose.z);
      tag.scale.setScalar(clamp(far * 0.055, 0.8, 1.8));

      // Guest: its own shots are ghosts, the host's are shown where they are by now.
      if (mine === 1 && me.shots > seen) {
        const [fx, fz] = forward(me.turret);
        ghosts.push({ x: poses[1].x, z: poses[1].z, vx: fx * SHELL_SPEED, vz: fz * SHELL_SPEED, left: 1, n: me.shots, age: 0, acc: 0 });
      }
      if (me.shots > seen) seen = me.shots;
      shellCount = [0, 0];
      for (let n = ghosts.length - 1; n >= 0; n--) {
        const g = ghosts[n];
        g.acc += dt;
        let gone = false;
        while (g.acc >= DT && !gone) {
          g.acc -= DT;
          g.age += DT;
          gone = flyShell(state, g) !== null || g.age > SHELL_LIFE
            || (state.bodies[0].dead <= 0 && Math.hypot(g.x - rivalPose.x, g.z - rivalPose.z) < RADIUS + 0.15);
        }
        if (gone) ghosts.splice(n, 1);
        else if (g.age > 0.08) drawShell(g.x, g.z, 1);
      }
      const lead = mine === 1 ? clamp(me.last - state.ack, 0, 30) : 0;
      for (const s of state.shells) {
        if (mine === 1 && s.by === 1) continue;
        Object.assign(scratch, s);
        let alive = true;
        for (let i = 0; i < lead && alive; i++) alive = flyShell(state, scratch) === null;
        // Hidden while still inside the turret.
        const out = Math.hypot(scratch.x - poses[s.by].x, scratch.z - poses[s.by].z) > 1.9;
        if (alive && (out || scratch.left === 0)) {
          drawShell(scratch.x, scratch.z, s.by);
          if (!calm && random() < dt * 30) burst(scratch.x, 1.14, scratch.z, 0xaeb2c8, 1, 0.1, 0.3, 0.25);
        }
      }
      for (let side = 0; side < 2; side++) {
        for (let i = shellCount[side]; i < 16; i++) place(shells[side], i, 0, -5, 0, 0);
        shells[side].instanceMatrix.needsUpdate = true;
        let n = 0;
        for (const m of state.mines) if (m.by === side && n < 2) place(mines[side], n++, m.x, 0, m.z, 1);
        while (n < 2) place(mines[side], n++, 0, -5, 0, 0);
        mines[side].instanceMatrix.needsUpdate = true;
      }

      pickups.forEach((mesh, i) => {
        mesh.visible = !state.picks[i];
        mesh.position.set(PICKUPS[i].x, 1.2 + Math.sin(time * 3 + i) * 0.15, PICKUPS[i].z);
        mesh.rotation.y = time * 1.6;
      });

      for (let i = 0; i < PUFFS; i++) {
        const p = pool[i];
        if (p.t <= 0) continue;
        p.t -= dt;
        p.x += p.vx * dt;
        p.y = Math.max(0.1, p.y + p.vy * dt);
        p.z += p.vz * dt;
        p.vy -= 6 * dt;
        place(puffs, i, p.x, p.y, p.z, p.t > 0 ? p.size * (0.3 + 0.7 * (p.t / p.life)) : 0, undefined, undefined, i);
      }
      puffs.instanceMatrix.needsUpdate = true;

      // The camera sits behind and above the turret.
      camYaw += wrap(turretShown[mine] - camYaw) * Math.min(1, dt * 16);
      const p = poses[mine];
      const follow = camAt.x === null ? 1 : Math.min(1, dt * 18);
      if (camAt.x === null) camAt.x = 0;
      camAt.x += (p.x - camAt.x) * follow;
      camAt.z += (p.z - camAt.z) * follow;
      shake = Math.max(0, shake - dt * 3);
      const jolt = shake ? Math.sin(time * 60) * shake * 0.3 : 0;
      const [fx, fz] = forward(camYaw);
      camera.position.set(camAt.x - fx * 8 + jolt, 7.2, camAt.z - fz * 8);
      camera.lookAt(camAt.x + fx * 4.5, 0.6, camAt.z + fz * 4.5);

      // The aim line starts at the muzzle.
      const [ax, az] = forward(turretShown[mine]);
      let length = 2.2;
      while (length < 16 && Math.abs(p.x + ax * length) < HALF && Math.abs(p.z + az * length) < HALF && blockAt(state, p.x + ax * length, p.z + az * length, 0.1) < 0) length += 0.3;
      aimLine.visible = me.dead <= 0 && length > 2.5;
      aimLine.position.set(p.x + ax * 2.2, 1.14, p.z + az * 2.2);
      aimLine.rotation.y = turretShown[mine];
      aimLine.scale.z = length - 2.2;
    },
  };
}
