// The 3D view. The room is one mesh, each kind of toy one instanced mesh, the shadows another.
// Every toy the seeker sees, the hider's included, goes through the same loop from the same list.
import { CARD, EYE, HIDER, HX, HZ, KINDS, REVEAL, SEEKER, STEP, TOYS, TURNS, aimed, DOOR } from './sim.js';

export const COLORS = [0x3b9dff, 0xff4d5e];
const CAPACITY = TOYS + 2;

/** Merges coloured primitives into one non indexed geometry. */
function merge(THREE, parts) {
  const position = [];
  const normal = [];
  const color = [];
  const c = new THREE.Color();
  for (const [geometry, hex, x = 0, y = 0, z = 0, rx = 0, rz = 0] of parts) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (rx) g.rotateX(rx);
    if (rz) g.rotateZ(rz);
    g.translate(x, y, z);
    c.set(hex);
    for (let i = 0; i < g.attributes.position.count; i++) {
      position.push(g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i));
      normal.push(g.attributes.normal.getX(i), g.attributes.normal.getY(i), g.attributes.normal.getZ(i));
      color.push(c.r, c.g, c.b);
    }
    g.dispose();
    if (g !== geometry) geometry.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return out;
}

/** The eight toys. All face -z, so that turning one shows. */
function toys(THREE) {
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cyl = (top, bottom, h, n = 8) => new THREE.CylinderGeometry(top, bottom, h, n);
  const ball = (r) => new THREE.IcosahedronGeometry(r, 0);
  const ring = (r, tube) => new THREE.TorusGeometry(r, tube, 4, 8);
  const white = 0xfff4dc;
  const dark = 0x2e2433;
  const gold = 0xffc53d;
  return [
    // Block
    [[box(0.58, 0.58, 0.58), 0x55b86a, 0, 0.29, 0], [box(0.34, 0.34, 0.02), white, 0, 0.29, -0.3], [box(0.1, 0.24, 0.02), dark, 0, 0.29, -0.315],
      [box(0.34, 0.02, 0.34), gold, 0, 0.59, 0]],
    // Ball
    [[new THREE.IcosahedronGeometry(0.34, 1), 0xf08a2c, 0, 0.33, 0], [cyl(0.35, 0.35, 0.09, 10), white, 0, 0.33, 0]],
    // Teddy
    [[box(0.42, 0.42, 0.3), 0xb9783f, 0, 0.27, 0], [ball(0.24), 0xc98a4e, 0, 0.66, 0], [ball(0.09), 0xa0632f, -0.19, 0.86, 0], [ball(0.09), 0xa0632f, 0.19, 0.86, 0],
      [box(0.16, 0.11, 0.08), white, 0, 0.6, -0.22], [box(0.05, 0.05, 0.02), dark, -0.09, 0.72, -0.22], [box(0.05, 0.05, 0.02), dark, 0.09, 0.72, -0.22],
      [box(0.15, 0.13, 0.26), 0xc98a4e, -0.17, 0.07, -0.16], [box(0.15, 0.13, 0.26), 0xc98a4e, 0.17, 0.07, -0.16]],
    // Drum
    [[cyl(0.36, 0.36, 0.42, 10), 0x8b5fbf, 0, 0.26, 0], [cyl(0.39, 0.39, 0.07, 10), gold, 0, 0.04, 0], [cyl(0.39, 0.39, 0.07, 10), gold, 0, 0.48, 0],
      [cyl(0.33, 0.33, 0.02, 10), white, 0, 0.525, 0], [box(0.05, 0.3, 0.02), white, 0, 0.26, -0.37], [cyl(0.02, 0.02, 0.55, 4), 0xb9783f, 0.05, 0.56, 0, 0, 1.4]],
    // Rocket
    [[cyl(0.2, 0.2, 0.66), 0xe6e9f2, 0, 0.47, 0], [new THREE.ConeGeometry(0.21, 0.35, 8), 0xf08a2c, 0, 0.975, 0], [box(0.58, 0.28, 0.07), 0x2fa59a, 0, 0.14, 0],
      [box(0.07, 0.28, 0.58), 0x2fa59a, 0, 0.14, 0], [cyl(0.09, 0.09, 0.03), 0x2fa59a, 0, 0.62, -0.2, Math.PI / 2]],
    // Duck
    [[ball(0.33), 0xffd83a, 0, 0.26, 0.04], [ball(0.19), 0xffe35c, 0, 0.53, -0.14], [box(0.17, 0.07, 0.15), 0xf08a2c, 0, 0.5, -0.33],
      [box(0.05, 0.05, 0.02), dark, -0.09, 0.59, -0.3], [box(0.05, 0.05, 0.02), dark, 0.09, 0.59, -0.3], [new THREE.ConeGeometry(0.12, 0.24, 6), 0xffd83a, 0, 0.36, 0.33, 0.9]],
    // Rings
    [[cyl(0.34, 0.34, 0.08, 10), 0xb9783f, 0, 0.04, 0], [ring(0.25, 0.09), 0x2fa59a, 0, 0.16, 0, Math.PI / 2], [ring(0.2, 0.085), gold, 0, 0.32, 0, Math.PI / 2],
      [ring(0.15, 0.08), 0x55b86a, 0, 0.47, 0, Math.PI / 2], [cyl(0.04, 0.04, 0.3, 6), 0xb9783f, 0, 0.6, 0], [ball(0.09), 0x8b5fbf, 0, 0.72, 0]],
    // Robot
    [[box(0.44, 0.4, 0.3), 0x93a0bf, 0, 0.4, 0], [box(0.32, 0.26, 0.26), 0xb9c4de, 0, 0.76, 0], [box(0.22, 0.07, 0.02), 0x35e0c0, 0, 0.79, -0.14],
      [box(0.13, 0.2, 0.18), dark, -0.12, 0.1, 0], [box(0.13, 0.2, 0.18), dark, 0.12, 0.1, 0], [box(0.09, 0.34, 0.12), 0x6c7794, -0.28, 0.4, 0],
      [box(0.09, 0.34, 0.12), 0x6c7794, 0.28, 0.4, 0], [box(0.04, 0.14, 0.04), dark, 0, 0.95, 0], [box(0.2, 0.12, 0.02), gold, 0, 0.42, -0.16]],
  ].map((parts) => merge(THREE, parts));
}

/** Floor boards, walls, the door and the furniture with things on top. */
function roomMesh(THREE, room, material) {
  const parts = [];
  const box = (hex, x, y, z, w, h, d) => parts.push([new THREE.BoxGeometry(w, h, d), hex, x, y, z]);
  const boards = [0x8d6a4c, 0x80603f];
  for (let i = 0; i < 2 * HZ; i++) {
    const g = new THREE.PlaneGeometry(2 * HX, 1).rotateX(-Math.PI / 2);
    parts.push([g, boards[i % 2], 0, 0, i - HZ + 0.5]);
  }
  for (const s of [-1, 1]) {
    box(0x3f6f73, 0, 1.3, s * (HZ + 0.15), 2 * HX + 0.6, 2.6, 0.3);
    box(0x356064, s * (HX + 0.15), 1.3, 0, 0.3, 2.6, 2 * HZ);
    box(0xe8d9b5, 0, 0.12, s * (HZ - 0.01), 2 * HX, 0.24, 0.04);
    box(0xe8d9b5, s * (HX - 0.01), 0.12, 0, 0.04, 0.24, 2 * HZ);
    // High shelves along the side walls, out of reach.
    for (const z of [-3.5, 0, 3.5]) {
      box(0xb9783f, s * (HX - 0.14), 1.9, z, 0.28, 0.07, 2);
      for (let k = 0; k < 4; k++) box([0x55b86a, 0xf08a2c, 0x8b5fbf, 0xffc53d][(k + (z > 0)) % 4], s * (HX - 0.14), 2.07, z - 0.7 + k * 0.45, 0.22, 0.26, 0.26);
    }
    // Windows.
    for (const x of [-4.5, 4.5]) {
      box(0xe8d9b5, x, 1.65, s * (HZ - 0.01), 2.2, 1.3, 0.02);
      box(0x9fdcff, x, 1.65, s * (HZ - 0.03), 2, 1.1, 0.02);
      box(0xe8d9b5, x, 1.65, s * (HZ - 0.05), 0.08, 1.1, 0.02);
    }
  }
  box(0x6b4326, DOOR.x, 1.05, HZ - 0.02, 1.3, 2.1, 0.04);
  box(0xffc53d, DOOR.x + 0.4, 1, HZ - 0.06, 0.1, 0.1, 0.05);
  room.forEach((b, i) => {
    const w = b.hw * 2;
    const d = b.hd * 2;
    box(0x9a6236, b.x, (b.h - 0.08) / 2, b.z, w - 0.06, b.h - 0.08, d - 0.06);
    box(0xd9a45c, b.x, b.h - 0.04, b.z, w, 0.08, d);
    box(0x6b4326, b.x, b.h * 0.5, b.z, w, 0.06, d);
    box(0x6b4326, b.x, 0.05, b.z, w, 0.1, d);
    const along = b.hw > b.hd;
    for (let k = -1; k <= 1; k += 2) {
      const at = k * (along ? b.hw : b.hd) * 0.5;
      box([0x2fa59a, 0x8b5fbf, 0xf08a2c, 0x55b86a, 0xffc53d][(i + k + 5) % 5], b.x + (along ? at : 0), b.h + 0.09, b.z + (along ? 0 : at), 0.34, 0.18, 0.34);
    }
  });
  const flat = merge(THREE, parts);
  return new THREE.Mesh(flat, material);
}

/** Number on the player's colour: a circle for 1, a square for 2. */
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

export function createView(THREE, { mine, calm, room }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1c2150);
  const sun = new THREE.DirectionalLight(0xfff2d0, 1.3);
  sun.position.set(3, 8, 2);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x70607a, 1.9), sun);
  const camera = new THREE.PerspectiveCamera(68, 2, 0.1, 60);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  const lit = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  scene.add(roomMesh(THREE, room, lit));

  const o = new THREE.Object3D();
  const instanced = (geometry, material, count) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
  };
  const kinds = toys(THREE).map((g) => instanced(g, lit, CAPACITY));
  const shadows = instanced(new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }), CAPACITY + 1);
  const used = new Int32Array(KINDS.length);
  let floorCount = 0;

  const put = (mesh, i, x, y, z, yaw, s = 1) => {
    o.position.set(x, y, z);
    o.rotation.set(0, yaw, 0);
    o.scale.setScalar(s);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  };
  const shadow = (x, z, r) => put(shadows, floorCount++, x, 0.012, z, 0, r * 1.2);
  const toy = (type, x, z, yaw) => {
    put(kinds[type], used[type]++, x, 0, z, yaw);
    shadow(x, z, KINDS[type].r);
  };
  const wire = (t) => toy(t[0], t[1] / STEP, t[2] / STEP, (t[3] / TURNS) * Math.PI * 2);

  // The seeker as the hider sees them: a little shop clerk with a number.
  const clerk = new THREE.Mesh(merge(THREE, [
    [new THREE.CylinderGeometry(0.2, 0.3, 0.9, 8), COLORS[1 - mine], 0, 0.55, 0],
    [new THREE.IcosahedronGeometry(0.24, 1), 0xf0c49a, 0, 1.25, 0],
    [1 - mine ? new THREE.BoxGeometry(0.44, 0.2, 0.44) : new THREE.CylinderGeometry(0.25, 0.25, 0.2, 10), COLORS[1 - mine], 0, 1.52, 0],
    [new THREE.BoxGeometry(0.1, 0.1, 0.5), 0x2e2433, 0.3, 0.8, -0.2],
    [new THREE.BoxGeometry(0.06, 0.06, 0.02), 0x2e2433, -0.08, 1.28, -0.23],
    [new THREE.BoxGeometry(0.06, 0.06, 0.02), 0x2e2433, 0.08, 1.28, -0.23],
  ]), lit);
  const tagOver = new THREE.Sprite(new THREE.SpriteMaterial({ map: badge(THREE, 1 - mine), depthTest: false }));
  tagOver.scale.setScalar(0.4);
  scene.add(clerk, tagOver);
  // Only the hider sees this: which toy is theirs.
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.58, mine ? 4 : 20).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: COLORS[mine], side: THREE.DoubleSide }));
  const mineOver = new THREE.Sprite(new THREE.SpriteMaterial({ map: badge(THREE, mine), depthTest: false }));
  mineOver.scale.setScalar(0.28);
  // Shown to both once the half is over.
  const found = new THREE.Sprite(new THREE.SpriteMaterial({ map: badge(THREE, 0), depthTest: false }));
  found.scale.setScalar(0.55);
  const foundMaps = [found.material.map, badge(THREE, 1)];
  scene.add(marker, mineOver, found);

  // The tagger in the seeker's hand.
  const tagger = new THREE.Mesh(merge(THREE, [
    [new THREE.BoxGeometry(0.07, 0.09, 0.3), 0xffc53d, 0, 0, 0],
    [new THREE.BoxGeometry(0.05, 0.14, 0.07), 0x2e2433, 0, -0.1, 0.08],
    [new THREE.CylinderGeometry(0.05, 0.03, 0.09, 8), 0x2fa59a, 0, 0.01, -0.19, Math.PI / 2],
  ]), lit);
  tagger.position.set(0.22, -0.18, -0.45);
  camera.add(tagger);

  const PUFF = 24;
  const puffPos = new Float32Array(PUFF * 3);
  const puffGeo = new THREE.BufferGeometry();
  puffGeo.setAttribute('position', new THREE.BufferAttribute(puffPos, 3));
  const puff = new THREE.Points(puffGeo, new THREE.PointsMaterial({ size: 0.14, color: 0xffffff }));
  puff.frustumCulled = false;
  puff.visible = false;
  scene.add(puff);
  let puffTime = 0;
  let puffAt = [0, 0];
  let recoil = 0;
  let time = 0;
  let foundAt = null;

  return {
    scene,
    camera,
    /** Sparks on a toy: white for a wrong guess, gold for the find. */
    burst(x, z, gold) {
      puffAt = [x / STEP, z / STEP];
      puffTime = 0.6;
      puff.material.color.set(gold ? 0xffd23f : 0xffffff);
    },
    fire() { recoil = 1; },
    show(x, z) { foundAt = [x / STEP, z / STEP]; },
    /** Draws the frame and returns the index in state.list of the toy under the crosshair, or -1. */
    draw(state, poses, dt) {
      time += dt;
      const me = state.bodies[mine];
      const p = poses[mine];
      const hiding = me.role === HIDER;
      used.fill(0);
      floorCount = 0;
      clerk.visible = tagOver.visible = false;
      marker.visible = mineOver.visible = false;
      tagger.visible = !hiding;
      found.visible = false;
      if (state.phase !== REVEAL) foundAt = null;
      let target = -1;
      if (hiding) {
        for (const t of state.toys) wire(t);
        if (state.decoy) wire(state.decoy);
        toy(me.type, p.x, p.z, p.yaw);
        marker.visible = mineOver.visible = true;
        marker.position.set(p.x, 0.03, p.z);
        mineOver.position.set(p.x, KINDS[me.type].h + 0.3, p.z);
        const s = state.bodies[1 - mine];
        const q = poses[1 - mine];
        clerk.visible = tagOver.visible = s.role === SEEKER && state.phase !== CARD;
        clerk.position.set(q.x, 0, q.z);
        clerk.rotation.y = q.yaw;
        tagOver.position.set(q.x, 1.95, q.z);
        if (clerk.visible) shadow(q.x, q.z, 0.3);
        // Behind and above the toy; looking down more pulls the camera up.
        const tilt = Math.max(-1.2, Math.min(0.1, me.pitch - 0.55));
        const back = 3.2;
        const limit = (v, m) => Math.max(0.15 - m, Math.min(m - 0.15, v));
        const x = limit(p.x + Math.sin(me.cam) * Math.cos(tilt) * back, HX);
        const z = limit(p.z + Math.cos(me.cam) * Math.cos(tilt) * back, HZ);
        const y = 0.7 - Math.sin(tilt) * back;
        camera.position.set(x, y, z);
        camera.lookAt(p.x - Math.sin(me.cam) * 0.6, 0.6, p.z - Math.cos(me.cam) * 0.6);
      } else {
        for (const t of state.list) wire(t);
        camera.position.set(p.x, EYE, p.z);
        camera.rotation.set(me.pitch, me.yaw, 0);
        recoil = Math.max(0, recoil - dt * 4);
        tagger.position.z = -0.45 + (calm ? 0 : recoil * 0.08);
        tagger.rotation.z = me.stun > 0 ? 0.7 : 0;
        target = aimed(state.room, state.list, me);
        if (foundAt) {
          found.visible = true;
          found.material.map = foundMaps[1 - mine];
          found.position.set(foundAt[0], 1.55, foundAt[1]);
        }
      }
      for (let i = 0; i < kinds.length; i++) {
        kinds[i].count = used[i];
        kinds[i].instanceMatrix.needsUpdate = true;
      }
      shadows.count = floorCount;
      shadows.instanceMatrix.needsUpdate = true;
      puffTime -= dt;
      puff.visible = puffTime > 0;
      if (puff.visible) {
        const age = 0.6 - puffTime;
        for (let i = 0; i < PUFF; i++) {
          const a = i * 2.4;
          puffPos[i * 3] = puffAt[0] + Math.cos(a) * (0.25 + age * 0.9);
          puffPos[i * 3 + 1] = 0.2 + (i % 6) * 0.17 + age * 0.6 - age * age;
          puffPos[i * 3 + 2] = puffAt[1] + Math.sin(a) * (0.25 + age * 0.9);
        }
        puffGeo.attributes.position.needsUpdate = true;
      }
      return target;
    },
    dispose() { foundMaps.forEach((m) => m.dispose()); },
  };
}
