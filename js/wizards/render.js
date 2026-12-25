// The arena and everything that flies over it. All meshes and art are made here in code; the static
// scenery is one merged mesh, spells come from small pools.
import { blob } from '../games/three-view.js';
import { FAR, HALF_X, NEAR, SPELLS, side, WAVE, STORM, FIRE, ICE } from './sim.js';

const COLORS = [0x3b9dff, 0xff4d5e];
const CHEST = 1.5;

export function createView(THREE, { mine, calm }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1c1f42);
  scene.fog = new THREE.Fog(0x2a2f5e, 36, 100);
  scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x4a3a66, 2));
  const sun = new THREE.DirectionalLight(0xfff0d0, 1.6);
  sun.position.set(6, 10, 3);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(33, 2, 0.1, 170);
  const s = side(mine);

  const solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  const M = new THREE.Matrix4();
  const Q = new THREE.Quaternion();
  const E = new THREE.Euler();
  const V = new THREE.Vector3();
  const S = new THREE.Vector3();

  /** One geometry out of [geometry, colour, x, y, z, rx, ry, rz] parts. */
  function merge(parts) {
    const position = [];
    const color = [];
    const c = new THREE.Color();
    for (const [source, hex, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0] of parts) {
      const g = source.index ? source.toNonIndexed() : source;
      g.applyMatrix4(M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(1, 1, 1)));
      c.set(hex);
      const a = g.attributes.position.array;
      for (let i = 0; i < a.length; i += 3) {
        position.push(a[i], a[i + 1], a[i + 2]);
        color.push(c.r, c.g, c.b);
      }
      if (g !== source) g.dispose();
      source.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    out.computeVertexNormals();
    return out;
  }
  const add = (geometry, material, parent = scene) => {
    const mesh = new THREE.Mesh(geometry, material);
    parent.add(mesh);
    return mesh;
  };

  // ---------- scenery: two floating courts with broken columns, rubble and far islands ----------
  let seed = 12;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const world = [];
  const W = HALF_X * 2 + 1.6;
  const D = FAR - NEAR + 1.6;
  for (const half of [1, -1]) {
    const mid = (half * (NEAR + FAR)) / 2;
    world.push([new THREE.BoxGeometry(W, 0.8, D), 0x6d6a8e, 0, -0.45, mid]);
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 4; j++) {
        const tone = [0x8d89ad, 0x827ea2, 0x97938f][Math.floor(random() * 3)];
        world.push([new THREE.BoxGeometry(W / 6 - 0.12, 0.1, D / 4 - 0.12), tone, -W / 2 + (i + 0.5) * (W / 6), -0.05, mid - D / 2 + (j + 0.5) * (D / 4)]);
      }
    }
    world.push([new THREE.ConeGeometry(W * 0.55, 7, 7).scale(1, 1, D / W), 0x443a5c, 0, -4.3, mid, Math.PI]);
    // Columns stand outside the court, so they never hide a wizard or a spell.
    for (const x of [-1, 1]) {
      for (const k of [0.15, 0.85]) {
        const h = 1.2 + random() * 3;
        const z = mid - D / 2 + k * D;
        world.push([new THREE.CylinderGeometry(0.42, 0.55, h, 7), 0xb7b2c9, x * (W / 2 + 0.7), h / 2 - 0.6, z]);
        world.push([new THREE.BoxGeometry(1.3, 0.35, 1.3), 0x9c97b5, x * (W / 2 + 0.7), h - 0.5, z, 0, random(), random() * 0.2]);
      }
    }
  }
  for (let i = 0; i < 16; i++) {
    const x = (random() < 0.5 ? -1 : 1) * (11 + random() * 22);
    const size = 0.4 + random() * 1.6;
    world.push([new THREE.DodecahedronGeometry(size, 0), 0x57527a, x, -5 + random() * 9, -35 + random() * 70, random() * 3, random() * 3]);
  }
  for (const [x, y, z, r] of [[-30, -4, -48, 7], [26, -8, -55, 9], [-28, -6, 46, 6], [30, -5, 50, 8]]) {
    world.push([new THREE.ConeGeometry(r, r * 1.3, 6), 0x3b3766, x, y - r * 0.65, z, Math.PI]);
    world.push([new THREE.CylinderGeometry(r, r, 0.8, 6), 0x55608a, x, y + 0.4, z]);
    world.push([new THREE.BoxGeometry(1.4, r * 0.9, 1.4), 0x77739c, x + 2, y + r * 0.45, z]);
  }
  add(merge(world), solid);
  // A moon behind the rival and a scatter of stars.
  const moon = add(new THREE.CircleGeometry(7, 20), new THREE.MeshBasicMaterial({ color: 0xf4ecc8, fog: false }));
  moon.position.set(-22 * s, 9, -90 * s);
  if (s < 0) moon.rotation.y = Math.PI;
  const stars = new Float32Array(300);
  for (let i = 0; i < 100; i++) stars.set([(random() - 0.5) * 220, -10 + random() * 60, (i % 2 ? 1 : -1) * (80 + random() * 20)], i * 3);
  const sky = new THREE.BufferGeometry();
  sky.setAttribute('position', new THREE.BufferAttribute(stars, 3));
  scene.add(new THREE.Points(sky, new THREE.PointsMaterial({ color: 0xcdd4ff, size: 2, sizeAttenuation: false, fog: false })));

  // ---------- wizards: player 1 is round, player 2 is square, both numbered ----------
  function numberTag(i) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const c = canvas.getContext('2d');
    c.beginPath();
    if (i) c.roundRect(6, 6, 52, 52, 8);
    else c.arc(32, 32, 27, 0, 7);
    c.fillStyle = i ? '#ff4d5e' : '#3b9dff';
    c.fill();
    c.lineWidth = 6;
    c.strokeStyle = '#fff';
    c.stroke();
    c.fillStyle = '#fff';
    c.font = '900 36px system-ui';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(i + 1, 32, 35);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, fog: false }));
    sprite.scale.setScalar(i === mine ? 0.8 : 1.7);
    sprite.renderOrder = 2;
    scene.add(sprite);
    return sprite;
  }
  const wizards = [0, 1].map((i) => {
    const color = COLORS[i];
    const n = i ? 4 : 10; // square or round
    const turn = i ? Math.PI / 4 : 0;
    // Facing -z.
    const body = add(merge([
      [new THREE.CylinderGeometry(0.35, i ? 1 : 0.85, 1.7, n), color, 0, 0.85, 0, 0, turn],
      [new THREE.CylinderGeometry(0.5, 0.55, 0.16, n), 0xffe9a8, 0, 1.05, 0, 0, turn],
      [new THREE.SphereGeometry(0.36, 8, 6), 0xf2c9a0, 0, 1.95, 0],
      [new THREE.ConeGeometry(0.34, 0.6, 6), 0xf1f1f6, 0, 1.6, -0.22, Math.PI - 0.25],
      [new THREE.CylinderGeometry(0.72, 0.72, 0.1, n), color, 0, 2.2, 0, 0, turn],
      [new THREE.ConeGeometry(0.46, 1.05, n), color, 0, 2.75, 0.05, 0.14, turn],
      [new THREE.CylinderGeometry(0.06, 0.08, 2.4, 5), 0x8a5a36, 0.85, 1.2, -0.15],
      [new THREE.OctahedronGeometry(0.24), 0xffe36b, 0.85, 2.55, -0.15],
    ]), solid);
    // The shield has a shape of its own too: a faceted ball or a cube.
    const bubble = i ? new THREE.BoxGeometry(2.6, 3.1, 2.6) : new THREE.IcosahedronGeometry(1.75, 1);
    const shield = add(bubble, new THREE.MeshBasicMaterial({ color: 0xbff6ff, transparent: true, opacity: 0.2, depthWrite: false }));
    const rim = new THREE.LineSegments(new THREE.EdgesGeometry(bubble), new THREE.LineBasicMaterial({ color: 0xe8fdff }));
    shield.add(rim);
    shield.visible = false;
    const shadow = blob(THREE, 1.2, 0.5);
    scene.add(shadow);
    return { body, shield, shadow, tag: numberTag(i), cast: 0 };
  });

  // ---------- spells ----------
  const additive = { transparent: true, depthWrite: false };
  const fireGeo = merge([
    [new THREE.OctahedronGeometry(0.62), 0xffb020], [new THREE.OctahedronGeometry(0.42), 0xfff3b0, 0, 0, 0, 0.7, 0.7],
    [new THREE.ConeGeometry(0.42, 1.7, 6), 0xff5b2e, 0, 0, 1, Math.PI / 2],
  ]);
  const iceGeo = merge([
    [new THREE.ConeGeometry(0.34, 2, 5), 0xeaffff, 0, 0, -0.3, -Math.PI / 2],
    [new THREE.ConeGeometry(0.26, 1.3, 5), 0x8fe4ff, -0.75, 0, 0.3, -Math.PI / 2, 0, 0.15],
    [new THREE.ConeGeometry(0.26, 1.3, 5), 0x8fe4ff, 0.75, 0, 0.3, -Math.PI / 2, 0, -0.15],
    [new THREE.OctahedronGeometry(0.45), 0x54c7f0],
  ]);
  const reach = SPELLS[WAVE].reach;
  const waveGeo = merge([
    [new THREE.BoxGeometry(reach * 2, 0.45, 0.5), 0xd7a8ff, 0, 0.22, 0],
    ...Array.from({ length: 11 }, (_, i) => [new THREE.ConeGeometry(0.42, 0.7, 4), i % 2 ? 0xffffff : 0xb06bff, -reach + 0.4 + (i * (reach * 2 - 0.8)) / 10, 0.7, 0]),
  ]);
  const radius = SPELLS[STORM].reach;
  const pool = (make, n = 4) => Array.from({ length: n }, () => {
    const o = make();
    o.visible = false;
    scene.add(o);
    return o;
  });
  const pools = {
    [FIRE]: pool(() => new THREE.Mesh(fireGeo, glow)),
    [ICE]: pool(() => new THREE.Mesh(iceGeo, glow)),
    [WAVE]: pool(() => new THREE.Mesh(waveGeo, glow)),
    [STORM]: pool(() => {
      // The ring shows where, the disc filling it shows when.
      const mark = new THREE.Mesh(new THREE.RingGeometry(radius - 0.22, radius, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe36b }));
      const fill = new THREE.Mesh(new THREE.CircleGeometry(radius, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe36b, opacity: 0.4, ...additive }));
      mark.add(fill);
      return mark;
    }),
  };
  const points = [[0, 0], [0.8, 2], [-0.3, 2.4], [0.7, 5], [-0.4, 5.4], [0.2, 9]];
  const boltGeo = merge(points.slice(1).map(([x, y], i) => {
    const [px, py] = points[i];
    return [new THREE.BoxGeometry(0.3, Math.hypot(x - px, y - py) + 0.15, 0.3), 0xfff6b8, (x + px) / 2, (y + py) / 2, 0, 0, 0, -Math.atan2(x - px, y - py)];
  }));
  const bolts = pool(() => Object.assign(new THREE.Mesh(boltGeo, glow), { life: 0 }), 3);

  const PUFFS = 90;
  const puffs = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), new THREE.MeshBasicMaterial(), PUFFS);
  puffs.frustumCulled = false;
  scene.add(puffs);
  const tint = new THREE.Color();
  const bits = Array.from({ length: PUFFS }, () => ({ t: 0 }));
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < PUFFS; i++) {
    puffs.setMatrixAt(i, hidden);
    puffs.setColorAt(i, tint.set(0xffffff));
  }
  let next = 0;
  function burst(x, y, z, color, n = 10, speed = 5, size = 0.25, life = 0.5) {
    for (let i = 0; i < n; i++) {
      const p = bits[next];
      Object.assign(p, { t: life, life, size, x, y, z, vx: (random() - 0.5) * speed * 2, vy: random() * speed, vz: (random() - 0.5) * speed * 2 });
      puffs.setColorAt(next, tint.set(color));
      next = (next + 1) % PUFFS;
    }
    puffs.instanceColor.needsUpdate = true;
  }

  let time = 0;
  let shake = 0;
  let camX = null;
  const used = {};

  return {
    scene,
    camera,
    burst,
    strike(x, z) {
      const b = bolts.find((o) => !o.visible) || bolts[0];
      b.position.set(x, 0, z);
      b.rotation.y = mine ? Math.PI : 0;
      b.visible = true;
      b.life = 0.3;
      burst(x, 0.3, z, 0xfff6b8, 16, 7, 0.25, 0.5);
      if (!calm) shake = Math.max(shake, 0.4);
    },
    bump(amount) { if (!calm) shake = Math.max(shake, amount); },
    casting(i) { wizards[i].cast = 0.3; },
    /** shots: [{ k, x, z, dx, dz, t }], t being the share of a storm's wait that has passed. */
    draw(state, poses, shots, dt) {
      time += dt;
      for (let i = 0; i < 2; i++) {
        const p = poses[i];
        const w = wizards[i];
        const b = state.bodies[i];
        const rival = poses[1 - i];
        const y = p.y * 1.5;
        w.cast = Math.max(0, w.cast - dt);
        const lean = calm ? 0 : w.cast * 1.2;
        w.body.position.set(p.x, y, p.z);
        w.body.rotation.set(0, Math.atan2(p.x - rival.x, p.z - rival.z), 0);
        w.body.rotateX(-lean);
        w.shield.visible = b.shield > 0;
        w.shield.position.set(p.x, y + 1.45, p.z);
        w.shield.rotation.y = time * 1.5;
        w.shadow.position.set(p.x, 0.04, p.z);
        w.tag.position.set(p.x, y + (i === mine ? 3.9 : 4.4), p.z);
        if (b.slow > 0 && random() < dt * 14) burst(p.x, 0.6 + random() * 2, p.z, 0x9fe8ff, 1, 0.6, 0.18, 0.6);
        if (b.stun > 0 && random() < dt * 14) burst(p.x, y + 3.2, p.z, 0xffe36b, 1, 1.5, 0.18, 0.4);
      }

      for (const k in pools) used[k] = 0;
      for (const q of shots) {
        const o = pools[q.k]?.[used[q.k]];
        if (!o) continue;
        used[q.k]++;
        o.visible = true;
        if (q.k === STORM) {
          o.position.set(q.x, 0.06, q.z);
          o.children[0].scale.setScalar(Math.min(1, Math.max(0.05, q.t)));
          continue;
        }
        o.position.set(q.x, q.k === WAVE ? 0 : CHEST, q.z);
        o.rotation.set(0, Math.atan2(-q.dx, -q.dz), q.k === WAVE ? 0 : time * 6);
        if (q.k !== WAVE && !calm && random() < dt * 40) burst(q.x, CHEST, q.z, q.k === FIRE ? 0xff8a1f : 0xbff6ff, 1, 0.7, 0.22, 0.35);
      }
      for (const k in pools) for (let i = used[k]; i < pools[k].length; i++) pools[k][i].visible = false;
      for (const b of bolts) {
        b.life -= dt;
        if (b.life <= 0) b.visible = false;
      }

      for (let i = 0; i < PUFFS; i++) {
        const p = bits[i];
        if (p.t <= 0) continue;
        p.t -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vy -= 9 * dt;
        const k = p.t > 0 ? p.size * (0.3 + (0.7 * p.t) / p.life) : 0;
        puffs.setMatrixAt(i, M.compose(V.set(p.x, p.y, p.z), Q.identity(), S.set(k, k, k)));
      }
      puffs.instanceMatrix.needsUpdate = true;

      // Behind and above our own wizard, looking across at the rival.
      const me = poses[mine];
      const rival = poses[1 - mine];
      camX = camX === null ? me.x : camX + (me.x - camX) * Math.min(1, dt * 8);
      shake = Math.max(0, shake - dt * 2.5);
      const jolt = shake ? Math.sin(time * 55) * shake * 0.35 : 0;
      camera.position.set(camX * 0.85 + jolt, 10, me.z + s * 14);
      camera.lookAt(camX * 0.35 + rival.x * 0.3, 0, -s * 0.5);
    },
  };
}
