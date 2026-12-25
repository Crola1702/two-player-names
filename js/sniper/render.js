// The plaza. One merged mesh for everything that stands still, one instanced robot for the whole crowd.
import { blob } from '../games/three-view.js';
import { CAM, DOLLS, EXIT, HALF_X, HALF_Z, INF, REVEAL, SPOTS, TILT } from './sim.js';

export const COLORS = [0x3b9dff, 0xff4d5e];
// Robot paint. None of them is a player colour.
const TINTS = [0xffd45c, 0x7ed67a, 0xc79bff, 0xffa05c, 0x6fe0d2, 0xff9ed2];

/** Collects coloured triangles into one geometry. */
function builder(THREE) {
  const position = [];
  const color = [];
  const c = new THREE.Color();
  const tri = (a, b, d, hex, shade = 1) => {
    c.set(hex).multiplyScalar(shade);
    for (const p of [a, b, d]) {
      position.push(...p);
      color.push(c.r, c.g, c.b);
    }
  };
  const quad = (a, b, d, e, hex, shade) => { tri(a, b, d, hex, shade); tri(a, d, e, hex, shade); };
  /** Box standing at y, without the bottom nobody sees. */
  const box = (x, y, z, w, h, d, hex) => {
    const at = (i, j, k) => [x + (i * w) / 2, y + j * h, z + (k * d) / 2];
    quad(at(-1, 1, -1), at(-1, 1, 1), at(1, 1, 1), at(1, 1, -1), hex, 1);
    quad(at(-1, 0, 1), at(1, 0, 1), at(1, 1, 1), at(-1, 1, 1), hex, 0.82);
    quad(at(1, 0, -1), at(-1, 0, -1), at(-1, 1, -1), at(1, 1, -1), hex, 0.82);
    quad(at(1, 0, 1), at(1, 0, -1), at(1, 1, -1), at(1, 1, 1), hex, 0.66);
    quad(at(-1, 0, -1), at(-1, 0, 1), at(-1, 1, 1), at(-1, 1, -1), hex, 0.66);
  };
  const drum = (x, y, z, r, h, n, hex, top = hex) => {
    const at = (i, up) => [x + Math.cos((i / n) * Math.PI * 2) * r, y + up, z - Math.sin((i / n) * Math.PI * 2) * r];
    for (let i = 0; i < n; i++) {
      quad(at(i, 0), at(i + 1, 0), at(i + 1, h), at(i, h), hex, 0.7 + 0.25 * Math.sin((i / n) * Math.PI * 2));
      tri([x, y + h, z], at(i, h), at(i + 1, h), top);
    }
  };
  const geometry = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    g.computeVertexNormals();
    return g;
  };
  return { tri, quad, box, drum, geometry };
}

function plaza(THREE) {
  const b = builder(THREE);
  const flat = (x0, z0, x1, z1, y, hex) => b.quad([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], hex);
  flat(-40, -30, 40, 30, -0.03, 0x37415f);
  for (let i = 0; i < 9; i++) {
    for (let j = 0; j < 6; j++) {
      const x = -HALF_X - 1.5 + i * 3;
      const z = -HALF_Z - 1 + j * 3;
      flat(x, z, x + 3, z + 3, 0, (i + j) % 2 ? 0xcbb894 : 0xbda984);
    }
  }
  // Shop fronts along the back, with the arch in the middle.
  const fronts = [0x9a6a8a, 0x5f8f86, 0xb9825a, 0x6d79a8, 0x8a9a5a, 0xa86a5a];
  [-12.6, -8.4, -4.2, 4.2, 8.4, 12.6].forEach((x, i) => {
    const h = 3 + (i % 3) * 0.7;
    b.box(x, 0, -10.4, 4.1, h, 1.6, fronts[i]);
    b.box(x, h, -10.4, 4.3, 0.25, 1.8, 0x4a3550);
    b.box(x, 1.5, -9.55, 2.6, 0.18, 0.5, i % 2 ? 0xffffff : 0xffd45c);
    b.box(x - 0.8, 0.2, -9.62, 0.9, 1.1, 0.06, 0x2b2a45);
    b.box(x + 0.8, 0.45, -9.62, 0.9, 0.85, 0.06, 0xfff2c4);
  });
  for (const x of [-1.6, 1.6]) b.box(x, 0, -9.2, 0.8, 3, 0.8, 0xe8e2d0);
  b.box(0, 3, -9.2, 4.2, 0.7, 0.9, 0xe8e2d0);
  b.box(0, 0, -10.6, 2.6, 3, 0.2, 0x151a30);
  flat(EXIT.x - 1.2, -9, EXIT.x + 1.2, EXIT.z + 0.7, 0.012, 0x4be36b);
  // Low hedges on the other three sides.
  for (const x of [-13, 13]) b.box(x, 0, 0, 0.7, 0.7, 17, 0x3f8f57);
  b.box(0, 0, 9.1, 26.7, 0.5, 0.6, 0x3f8f57);
  // Fountain.
  b.drum(0, 0, 0, 2.3, 0.5, 10, 0xe8e2d0, 0x6fc3e8);
  b.drum(0, 0.4, 0, 0.45, 1.1, 6, 0xd8d0bc);
  b.drum(0, 1.4, 0, 0.95, 0.22, 8, 0xe8e2d0, 0x9fe0ff);
  // The four things to use: letter box, flower cart, music box, lemonade stand.
  const [post, flowers, music, lemon] = SPOTS.map((s) => s.prop);
  b.box(post.x, 0, post.z, 0.25, 0.8, 0.25, 0x39405a);
  b.box(post.x, 0.8, post.z, 0.9, 0.8, 0.7, 0xd8563a);
  b.box(post.x, 1.25, post.z + 0.37, 0.55, 0.09, 0.04, 0x1a1d2b);
  b.box(flowers.x, 0.35, flowers.z, 1.4, 0.45, 0.9, 0x8a5a34);
  for (const x of [-0.6, 0.6]) b.drum(flowers.x + x, 0, flowers.z + 0.3, 0.25, 0.4, 6, 0x3a2a20);
  for (let i = 0; i < 5; i++) b.box(flowers.x - 0.5 + i * 0.25, 0.8, flowers.z + (i % 2 ? 0.18 : -0.18), 0.24, 0.3 + (i % 3) * 0.1, 0.24, [0xff9ed2, 0xffd45c, 0xc79bff][i % 3]);
  b.box(music.x, 0, music.z, 1, 0.8, 0.8, 0x7a4a9a);
  b.drum(music.x, 0.8, music.z, 0.32, 0.35, 8, 0xffd45c);
  b.box(music.x + 0.62, 0.45, music.z, 0.25, 0.08, 0.08, 0xd9dbe8);
  b.box(lemon.x, 0, lemon.z, 1.3, 0.9, 0.7, 0xffe36b);
  for (const x of [-0.6, 0.6]) b.box(lemon.x + x, 0.9, lemon.z, 0.08, 1.1, 0.08, 0xffffff);
  for (let i = 0; i < 5; i++) b.box(lemon.x - 0.56 + i * 0.28, 2, lemon.z, 0.28, 0.14, 0.9, i % 2 ? 0xffffff : 0x3faf6a);
  for (const s of SPOTS) {
    const x = s.x + Math.sign(s.x) * 0.4;
    b.box(x, 0, s.z - 1.7, 0.16, 2.3, 0.16, 0x2b3050);
  }
  return new THREE.Mesh(b.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }));
}

/** A wind-up toy robot facing -z. The white parts take the robot's own paint. */
function robot(THREE) {
  const b = builder(THREE);
  const dark = 0x2b2f45;
  for (const x of [-0.16, 0.16]) b.box(x, 0, -0.03, 0.2, 0.18, 0.34, 0x70768c);
  b.box(0, 0.18, 0, 0.56, 0.55, 0.4, 0xffffff);
  for (const x of [-0.37, 0.37]) b.box(x, 0.24, 0, 0.14, 0.46, 0.18, 0x9aa0b4);
  b.box(0, 0.76, 0, 0.5, 0.42, 0.42, 0xffffff);
  b.box(0, 1.18, 0, 0.07, 0.17, 0.07, dark);
  b.box(0, 1.33, 0, 0.16, 0.12, 0.16, 0xffffff);
  for (const x of [-0.12, 0.12]) b.quad([x - 0.075, 0.9, -0.215], [x - 0.075, 1.05, -0.215], [x + 0.075, 1.05, -0.215], [x + 0.075, 0.9, -0.215], dark);
  b.quad([-0.14, 0.34, -0.205], [-0.14, 0.56, -0.205], [0.14, 0.56, -0.205], [0.14, 0.34, -0.205], 0x8b90a6);
  return b.geometry();
}

function label(THREE, text, shape, fill) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d');
  c.fillStyle = fill;
  c.strokeStyle = '#fff';
  c.lineWidth = 6;
  c.beginPath();
  if (shape) c.rect(5, 5, 54, 54);
  else c.arc(32, 32, 28, 0, Math.PI * 2);
  c.fill();
  c.stroke();
  c.fillStyle = '#fff';
  c.font = '900 36px system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, 32, 35);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false }));
}

export function createView(THREE, { mine, calm }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x232a52);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7f9a, 2.1), new THREE.DirectionalLight(0xfff2d0, 1.1));
  const camera = new THREE.PerspectiveCamera(45, 2, 0.5, 90);
  camera.rotation.order = 'YXZ';
  scene.add(plaza(THREE));

  const o = new THREE.Object3D();
  const color = new THREE.Color();
  const instances = (geometry, material, n) => {
    const mesh = new THREE.InstancedMesh(geometry, material, n);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  const set = (mesh, i, x, y, z, scale = 1, yaw = 0, lean = 0, roll = 0) => {
    o.position.set(x, y, z);
    o.rotation.set(lean, yaw, roll, 'YXZ');
    o.scale.setScalar(scale);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    mesh.instanceMatrix.needsUpdate = true;
  };

  const robots = instances(robot(THREE), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), DOLLS);
  for (let k = 0; k < DOLLS; k++) robots.setColorAt(k, color.set(TINTS[k % TINTS.length]));
  const shade = blob(THREE, 0.55, 0.4);
  const shadows = instances(shade.geometry, shade.material, DOLLS);
  const paint = instances(new THREE.IcosahedronGeometry(0.2, 0), new THREE.MeshBasicMaterial({ color: 0xff2fb0 }), 9);
  const rings = instances(new THREE.RingGeometry(1.05, 1.3, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff }), 4);
  const lamps = instances(new THREE.OctahedronGeometry(0.34), new THREE.MeshBasicMaterial({ color: 0xffffff }), 4);
  const glows = instances(new THREE.CircleGeometry(1.7, 16).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.45, depthWrite: false }), 4);
  const signs = SPOTS.map((s, i) => {
    const sign = label(THREE, String.fromCharCode(65 + i), 0, '#1b1d3a');
    sign.position.set(s.prop.x, 2.55, s.prop.z);
    sign.scale.setScalar(0.85);
    sign.material.depthTest = true; // never hide a robot from the scope
    scene.add(sign);
    return sign;
  });
  const badge = label(THREE, String(mine + 1), mine, `#${COLORS[mine].toString(16)}`);
  badge.scale.setScalar(0.55);
  const reveal = label(THREE, '!', 0, '#ff2fb0');
  scene.add(badge, reveal);

  // Paint puffs.
  const SPARKS = 30;
  const sparkPos = new Float32Array(SPARKS * 3);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ size: 0.22, color: 0xff2fb0 }));
  sparks.frustumCulled = false;
  sparks.visible = false;
  scene.add(sparks);

  const gait = Array.from({ length: DOLLS }, () => ({ x: 0, z: 0, phase: 0, swing: 0, lean: 0 }));
  let time = 0;
  let splash = 0;
  let splashAt = null;

  return {
    scene,
    camera,
    /** Paint bursts over robot k. */
    splash(k) { splash = 0.6; splashAt = k; },
    draw(state, poses, dt) {
      time += dt;
      const me = state.bodies[mine];
      const hiding = me.role === INF;
      const own = hiding ? state.me : -1;
      for (let k = 0; k < DOLLS; k++) {
        const self = k === own;
        const p = self ? poses[mine] : poses[2 + k];
        const g = self ? me.g : state.bodies[2 + k].g;
        const step = gait[k];
        const moved = Math.min(0.5, Math.hypot(p.x - step.x, p.z - step.z));
        step.x = p.x;
        step.z = p.z;
        step.phase += moved * 9;
        step.swing += ((moved > dt * 0.3 ? 1 : 0) - step.swing) * Math.min(1, dt * 10);
        step.lean += (g - step.lean) * Math.min(1, dt * 8);
        const bob = calm ? 0 : Math.abs(Math.sin(step.phase)) * 0.07 * step.swing;
        const roll = calm ? 0 : Math.sin(step.phase) * 0.09 * step.swing;
        // Using something: bow to it and nod.
        const lean = -step.lean * (0.45 + (calm ? 0 : Math.sin(time * 9) * 0.18));
        set(robots, k, p.x, bob, p.z, 1, p.yaw, lean, roll);
        set(shadows, k, p.x, 0.02, p.z);
      }

      for (let i = 0; i < 9; i++) {
        const k = state.painted[Math.floor(i / 3)];
        if (k === undefined) set(paint, i, 0, -5, 0, 0);
        else {
          const p = k === own ? poses[mine] : poses[2 + k];
          const a = p.yaw + i * 2.3;
          const n = i % 3;
          set(paint, i, p.x + Math.sin(a) * [0, 0.24, -0.22][n], [1.22, 0.62, 0.5][n], p.z + Math.cos(a) * [0, 0.24, -0.22][n], n ? 0.75 : 1.25, i);
        }
      }

      for (let i = 0; i < 4; i++) {
        const s = SPOTS[i];
        const lit = (state.lamps >> i) & 1;
        const done = hiding && (state.done >> i) & 1;
        set(rings, i, s.x, 0.015, s.z);
        rings.setColorAt(i, color.set(done ? 0x3fbf5f : 0xfff6d8));
        const x = s.x + Math.sign(s.x) * 0.4;
        set(lamps, i, x, 2.55, s.z - 1.7, lit ? 1.35 : 1, lit && !calm ? time * 1.5 : 0);
        lamps.setColorAt(i, color.set(lit ? 0xffe23f : 0x555c78));
        set(glows, i, x, 0.025, s.z - 1.7, lit ? 1 : 0);
        signs[i].material.opacity = done ? 0.35 : 1;
      }
      rings.instanceColor.needsUpdate = true;
      lamps.instanceColor.needsUpdate = true;

      badge.visible = hiding && own >= 0;
      badge.position.set(poses[mine].x, 1.95, poses[mine].z);
      const who = state.phase === REVEAL ? state.reveal : -1;
      reveal.visible = who >= 0;
      if (who >= 0) {
        const p = poses[2 + who];
        const far = Math.hypot(p.x - camera.position.x, p.z - camera.position.z);
        reveal.position.set(p.x, 2.1, p.z);
        reveal.scale.setScalar(Math.max(0.7, far * 0.05));
      }

      splash -= dt;
      sparks.visible = splash > 0 && splashAt >= 0 && !calm;
      if (sparks.visible) {
        const p = splashAt === own ? poses[mine] : poses[2 + splashAt];
        const t = 0.6 - splash;
        for (let n = 0; n < SPARKS; n++) {
          const a = n * 2.4;
          const v = 1 + (n % 4) * 0.5;
          sparkPos[n * 3] = p.x + Math.cos(a) * v * t;
          sparkPos[n * 3 + 1] = 0.8 + ((n % 5) * 0.6 + 0.5) * t - 4 * t * t;
          sparkPos[n * 3 + 2] = p.z + Math.sin(a) * v * t;
        }
        sparkGeo.attributes.position.needsUpdate = true;
      }

      let fov;
      if (hiding) {
        const p = own >= 0 ? poses[mine] : EXIT;
        const x = own >= 0 ? p.x : 0;
        const z = own >= 0 ? p.z : 0;
        camera.position.set(x, 7.6, z + 6.6);
        camera.rotation.set(-0.82, 0, 0);
        fov = 48;
      } else {
        camera.position.set(CAM.x, CAM.y, CAM.z);
        camera.rotation.set(TILT + me.pitch, me.yaw, 0);
        fov = me.zoom ? 14 : 40;
      }
      if (Math.abs(camera.fov - fov) > 0.05) {
        camera.fov += (fov - camera.fov) * (calm ? 1 : Math.min(1, dt * 10));
        camera.updateProjectionMatrix();
      }
    },
  };
}
