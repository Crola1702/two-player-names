// Three.js view. Everything static is one mesh plus one set of edge lines: few draw calls, no shadows.
import { ITEMS, SOLIDS, HX, HZ } from './map.js';
import { EYE } from './sim.js';
import { blob } from '../games/three-view.js';

const TINT = { floor: 0x8a8f9c, outer: 0x55607d, wall: 0x7d8fb3, deck: 0xc08a4a, ramp: 0xd6a45c, crate: 0x5fa37a };
export const PLAYER_COLORS = [0x3b9dff, 0xff4d5e];
const TRIM = { wall: 0xbccbf2, outer: 0x8593bd, crate: 0x93dcb0, deck: 0xf2c56b };
const FACES = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]];
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

/** Splits off a band at the top of a solid, so that heights read at a distance. No pixel is drawn twice. */
const banded = (s) => (s.band === undefined ? [s] : [{ ...s, y1: s.y1 - 0.14 }, { ...s, y0: s.y1 - 0.14, color: s.band, shade: false }]);

/**
 * One flat-shaded geometry from boxes and wedges: {x0,x1,y0,y1,z0,z1,h0?,h1?,color,shade?,band?}.
 * `shade` darkens the bottom corners, which grounds walls without any lighting cost.
 */
function merged(THREE, list) {
  const position = [];
  const color = [];
  const edges = [];
  const c = new THREE.Color();
  for (const s of list) {
    // Corner bits: 1 = far x, 2 = top, 4 = far z.
    const corner = (i, o = s) => [i & 1 ? o.x1 : o.x0, i & 2 ? (o.h0 === undefined ? o.y1 : i & 1 ? o.h1 : o.h0) : o.y0, i & 4 ? o.z1 : o.z0];
    for (const part of banded(s)) {
      c.set(part.color);
      for (const [a, b, d, e] of FACES) {
        for (const i of [a, b, d, a, d, e]) {
          position.push(...corner(i, part));
          const k = part.shade && !(i & 2) ? 0.5 : 1;
          color.push(c.r * k, c.g * k, c.b * k);
        }
      }
    }
    for (const [a, b] of EDGES) edges.push(...corner(a), ...corner(b));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.computeVertexNormals();
  geometry.userData.edges = edges;
  return geometry;
}
/** Box given by centre and size. */
const block = (x, y, z, w, h, d, color) => ({ x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2, z0: z - d / 2, z1: z + d / 2, color });

const GUNS = [
  [block(0, 0, -0.14, 0.09, 0.1, 0.34, 0x9aa4bd), block(0, -0.11, 0, 0.08, 0.16, 0.1, 0x3d4257), block(0, 0.065, -0.29, 0.03, 0.03, 0.03, 0xffe36b)],
  [block(-0.035, 0, -0.3, 0.06, 0.06, 0.6, 0x8b93a8), block(0.035, 0, -0.3, 0.06, 0.06, 0.6, 0x8b93a8), block(0, -0.075, -0.22, 0.15, 0.09, 0.22, 0xb5763a),
    block(0, -0.09, 0.08, 0.1, 0.16, 0.14, 0x3d4257)],
  [block(0, 0, -0.14, 0.11, 0.13, 0.44, 0x4f7d64), block(0, 0.01, -0.5, 0.045, 0.045, 0.34, 0x9aa4bd), block(0, -0.14, -0.14, 0.07, 0.18, 0.1, 0x3d4257),
    block(0, 0.1, -0.1, 0.05, 0.06, 0.18, 0xffe36b)],
];
const MUZZLE = [-0.34, -0.63, -0.7];

const PICKUPS = {
  health: [block(0, 0, 0, 0.5, 0.34, 0.34, 0xf4f6ff), block(0, 0, 0, 0.34, 0.12, 0.36, 0x2fbf71), block(0, 0, 0, 0.12, 0.3, 0.36, 0x2fbf71)],
  armor: [block(0, 0.05, 0, 0.5, 0.36, 0.16, 0x5fd0ff), block(0, -0.19, 0, 0.3, 0.14, 0.16, 0x5fd0ff), block(0, 0.04, 0, 0.12, 0.3, 0.18, 0xf4f6ff)],
  ammo: [block(0, 0, 0, 0.46, 0.28, 0.3, 0xffc53d), block(0, 0.02, 0, 0.48, 0.07, 0.32, 0x3d4257)],
  shotgun: GUNS[1],
  rifle: GUNS[2],
};

export function createView(THREE, canvas, { foeColor, onLost }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.autoClear = false;
  renderer.setClearColor(0x24305a);
  const lost = (e) => { e.preventDefault(); onLost(); };
  canvas.addEventListener('webglcontextlost', lost);
  let ratio = Math.min(devicePixelRatio || 1, 1.75);
  let size = [1, 1];

  const owned = [];
  const own = (x) => { owned.push(x); return x; };
  const flat = own(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  const lineMat = own(new THREE.LineBasicMaterial({ color: 0x10142a }));
  const mesh = (list, material = flat) => new THREE.Mesh(own(merged(THREE, list)), material);

  const scene = new THREE.Scene();
  const light = () => [new THREE.HemisphereLight(0xe4ecff, 0xa89a98, 2.2), new THREE.DirectionalLight(0xfff0d0, 1.8)];
  const [sky, sun] = light();
  sun.position.set(5, 12, 7);
  scene.add(sky, sun);
  const camera = new THREE.PerspectiveCamera(68, 1, 0.05, 80);
  camera.rotation.order = 'YXZ';

  const world = mesh(SOLIDS.map((s) => ({ ...s, color: TINT[s.kind], shade: true, band: s.h0 === undefined ? TRIM[s.kind] : undefined })));
  const lines = world.geometry.userData.edges.slice();
  for (let x = -HX; x <= HX; x += 2) lines.push(x, 0.005, -HZ, x, 0.005, HZ);
  for (let z = -HZ + 1; z <= HZ; z += 2) lines.push(-HX, 0.005, z, HX, 0.005, z);
  const lineGeo = own(new THREE.BufferGeometry());
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  scene.add(world, new THREE.LineSegments(lineGeo, lineMat));

  const pad = own(new THREE.CylinderGeometry(0.45, 0.45, 0.05, 12));
  const padMat = own(new THREE.MeshBasicMaterial({ color: 0xffe36b }));
  const kinds = {};
  const items = ITEMS.map(({ kind, pos }) => {
    kinds[kind] ||= own(merged(THREE, PICKUPS[kind]));
    const thing = new THREE.Mesh(kinds[kind], flat);
    const base = new THREE.Mesh(pad, padMat);
    base.position.set(pos[0], pos[1] + 0.03, pos[2]);
    if (kind === 'shotgun' || kind === 'rifle') thing.scale.setScalar(1.5);
    scene.add(thing, base);
    return thing;
  });

  // The rival: a blocky soldier in their colour with a bright visor.
  const tint = PLAYER_COLORS[foeColor];
  const foe = new THREE.Group();
  foe.add(mesh([block(0, 1.05, 0, 0.6, 0.66, 0.36, tint), block(0, 1.58, 0, 0.4, 0.38, 0.4, 0xf0c9a0), block(0, 1.74, 0, 0.46, 0.14, 0.46, tint),
    block(0, 1.6, -0.21, 0.32, 0.1, 0.03, 0xffffff), block(-0.4, 1.08, -0.05, 0.16, 0.56, 0.2, tint), block(0.4, 1.12, -0.18, 0.16, 0.2, 0.5, tint),
    block(0.3, 1.14, -0.5, 0.12, 0.14, 0.5, 0x222637)]));
  const legs = [-0.16, 0.16].map((x) => {
    const hip = new THREE.Group();
    hip.position.set(x, 0.72, 0);
    hip.add(mesh([block(0, -0.36, 0, 0.24, 0.72, 0.28, 0x2c3150)]));
    foe.add(hip);
    return hip;
  });
  // shortcut: the shadow rises with a jump; drop it to the floor below if that ever reads wrong.
  const footing = blob(THREE, 0.55, 0.5);
  own(footing.geometry);
  own(footing.material);
  footing.position.y = 0.02;
  foe.add(footing);
  scene.add(foe);

  const vm = new THREE.Scene();
  const [sky2, sun2] = light();
  sun2.position.set(-2, 4, 3);
  vm.add(sky2, sun2);
  const vmCamera = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
  const hands = new THREE.Group();
  hands.scale.setScalar(0.85);
  const guns = GUNS.map((list) => mesh(list));
  const flashMat = own(new THREE.MeshBasicMaterial({ color: 0xffb02e, transparent: true, opacity: 0.85, depthWrite: false }));
  const flash = new THREE.Mesh(own(new THREE.OctahedronGeometry(0.09)), flashMat);
  hands.add(...guns, flash);
  vm.add(hands);

  const SHOTS = 32;
  const tracerGeo = own(new THREE.BufferGeometry());
  const tracerPos = new Float32Array(SHOTS * 6);
  tracerGeo.setAttribute('position', new THREE.BufferAttribute(tracerPos, 3));
  const tracers = new THREE.LineSegments(tracerGeo, own(new THREE.LineBasicMaterial({ color: 0xfff1a8 })));
  const sparks = new THREE.Points(tracerGeo, own(new THREE.PointsMaterial({ color: 0xffb347, size: 0.09 })));
  tracers.frustumCulled = sparks.frustumCulled = false;
  scene.add(tracers, sparks);
  const life = new Float32Array(SHOTS);
  let next = 0;
  let kick = 0;
  let flare = 0;
  let walk = 0;
  let time = 0;
  let last = null;

  const resize = (w, h) => {
    size = [w, h];
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    camera.aspect = vmCamera.aspect = w / h || 1;
    camera.updateProjectionMatrix();
    vmCamera.updateProjectionMatrix();
  };

  return {
    resize,
    /** Lowers the resolution when the phone cannot keep up. */
    slower() {
      if (ratio <= 0.75) return;
      ratio -= 0.25;
      resize(...size);
    },
    /** A tracer from `from` to each pellet end; `mine` also kicks the view model. */
    shot(from, ends, mine, calm) {
      for (const end of ends) {
        // Start a little ahead so the line does not cross the whole screen.
        const d = Math.hypot(end[0] - from[0], end[1] - from[1], end[2] - from[2]) || 1;
        const k = Math.min(0.5, 1.2 / d);
        tracerPos.set([...from.map((c, i) => c + (end[i] - c) * k), ...end], next * 6);
        life[next] = 0.07;
        next = (next + 1) % SHOTS;
      }
      tracerGeo.attributes.position.needsUpdate = true;
      if (mine) {
        kick = calm ? 0.3 : 1;
        flare = 0.05;
      }
    },
    draw({ me, offset, other, itemBits, calm, reload }, dt) {
      time += dt;
      camera.position.set(me.x + offset.x, me.y + offset.y + (me.dead ? 0.35 : EYE), me.z + offset.z);
      camera.rotation.set(me.pitch, me.yaw, me.dead && !calm ? 0.5 : 0);

      const moved = last ? Math.hypot(other.x - last.x, other.z - last.z) : 0;
      last = { x: other.x, z: other.z };
      walk = moved > 0.005 && moved < 1 ? walk + moved * 2.4 : 0;
      legs[0].rotation.x = Math.sin(walk) * 0.7;
      legs[1].rotation.x = -legs[0].rotation.x;
      foe.visible = !other.dead && !(other.protect > 0 && Math.floor(time * 8) % 2);
      foe.position.set(other.x, other.y, other.z);
      foe.rotation.y = other.yaw;

      ITEMS.forEach(({ pos }, i) => {
        items[i].visible = !!(itemBits & (1 << i));
        items[i].position.set(pos[0], pos[1] + 0.6 + (calm ? 0 : Math.sin(time * 2.5 + i) * 0.08), pos[2]);
        items[i].rotation.y = calm ? i : time * 1.4 + i;
      });

      kick = Math.max(0, kick - dt * 7);
      flare -= dt;
      const speed = Math.hypot(me.x - (hands.userData.x ?? me.x), me.z - (hands.userData.z ?? me.z));
      hands.userData.x = me.x;
      hands.userData.z = me.z;
      const bob = !calm && speed > 0.01 && me.ground ? Math.sin(time * 11) * 0.012 : 0;
      hands.position.set(0.27, -0.24 + bob - (reload > 0 ? 0.14 : 0), -0.52 + kick * 0.09);
      hands.rotation.set(kick * 0.16 - (reload > 0 ? 0.6 : 0), 0.04, 0);
      hands.visible = !me.dead;
      guns.forEach((g, i) => { g.visible = i === me.weapon; });
      flash.visible = flare > 0;
      flash.position.set(0, 0.01, MUZZLE[me.weapon]);
      flash.rotation.z = time * 40;

      for (let i = 0; i < SHOTS; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        if (life[i] <= 0) {
          tracerPos.fill(0, i * 6, i * 6 + 6);
          for (let k = 1; k < 6; k += 3) tracerPos[i * 6 + k] = -50;
          tracerGeo.attributes.position.needsUpdate = true;
        }
      }
      renderer.clear();
      renderer.render(scene, camera);
      renderer.clearDepth();
      renderer.render(vm, vmCamera);
    },
    dispose() {
      canvas.removeEventListener('webglcontextlost', lost);
      owned.forEach((x) => x.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
