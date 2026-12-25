// The gadget in 3D: one merged mesh for the casing and its parts, one textured plane per module,
// plus the two side labels and the timer. Drag turns it, a tap on a module brings it close.
import { blob } from '../games/three-view.js';
import { paintModule, partAt, SIZE } from './art.js';

const W = 3.3;
const H = 3.6;
const D = 1.2;
const FACE = 1.5; // a module's side
const FRONT = [[-0.8, 0.8], [-0.8, -0.8], [0.8, -0.8]]; // the fourth front place holds the timer
const BACK = { 1: [[0, 0]], 2: [[0, 0.8], [0, -0.8]] };
const FOV = 35;

/** Where module n of `count` sits: two or three in front, the rest behind. */
export function place(n, count) {
  const front = count === 3 ? 2 : 3;
  if (n < front) return { x: FRONT[n][0], y: FRONT[n][1], back: false };
  const [x, y] = BACK[count - front][n - front];
  return { x, y, back: true };
}

function canvas(THREE, w, h) {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  const map = new THREE.CanvasTexture(el);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return { c: el.getContext('2d'), map };
}
function panel(THREE, w, h, map) {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true }));
}

/** Casing, rims, bolts, antenna and batteries, merged into one geometry with vertex colours. */
function casing(THREE, batteries, count) {
  const position = [];
  const normal = [];
  const color = [];
  const tint = new THREE.Color();
  const add = (geometry, hex, x, y, z, rx = 0, rz = 0) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.rotateX(rx).rotateZ(rz).translate(x, y, z);
    tint.set(hex);
    position.push(...g.attributes.position.array);
    normal.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) color.push(tint.r, tint.g, tint.b);
    geometry.dispose();
    if (g !== geometry) g.dispose();
  };
  const box = (w, h, d, hex, x, y, z) => add(new THREE.BoxGeometry(w, h, d), hex, x, y, z);
  const tube = (r, length, hex, x, y, z, rx, rz, sides = 12) => add(new THREE.CylinderGeometry(r, r, length, sides), hex, x, y, z, rx, rz);

  box(W, H, D, '#6f7486', 0, 0, 0);
  box(W + 0.12, 0.2, D + 0.12, '#ffb020', 0, H / 2 - 0.02, 0);
  box(W + 0.12, 0.2, D + 0.12, '#ffb020', 0, -H / 2 + 0.02, 0);
  for (let i = 0; i < count; i++) {
    const p = place(i, count);
    box(FACE + 0.1, FACE + 0.1, 0.1, '#2b2e44', p.back ? -p.x : p.x, p.y, (p.back ? -1 : 1) * (D / 2));
  }
  box(FACE + 0.1, FACE + 0.1, 0.1, '#2b2e44', 0.8, 0.8, D / 2);
  // A speaker grille fills a front place that has no module.
  if (count === 3) for (let i = 0; i < 6; i++) box(1.2, 0.09, 0.08, '#2b2e44', FRONT[2][0], FRONT[2][1] + 0.5 - i * 0.2, D / 2);
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tube(0.09, 0.08, '#d7dbea', x * (W / 2 - 0.02), y * (H / 2 - 0.25), z * (D / 2 - 0.15), 0, Math.PI / 2, 8);
  tube(0.05, 0.7, '#d7dbea', -1.1, H / 2 + 0.35, 0, 0, 0, 8);
  add(new THREE.SphereGeometry(0.14, 10, 8), '#ff5b2e', -1.1, H / 2 + 0.75, 0);
  tube(0.32, 0.22, '#3a3e58', 0.6, H / 2 + 0.16, 0, 0, 0);
  tube(0.2, 0.2, '#ffd23f', 0.6, H / 2 + 0.3, 0, 0, 0);
  // Batteries stand in a tray on the left side, well apart so they can be counted.
  box(0.1, 2.9, 0.8, '#2b2e44', -W / 2 - 0.03, -0.2, 0);
  for (let i = 0; i < batteries; i++) {
    const y = 0.85 - i * 0.68;
    tube(0.24, 0.62, '#2fbf71', -W / 2 - 0.3, y, 0, Math.PI / 2, 0);
    tube(0.25, 0.14, '#e8eaff', -W / 2 - 0.3, y, 0.27, Math.PI / 2, 0);
    tube(0.1, 0.1, '#ffd23f', -W / 2 - 0.3, y, 0.39, Math.PI / 2, 0);
    tube(0.1, 0.1, '#ffd23f', -W / 2 - 0.3, y, -0.39, Math.PI / 2, 0);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
}

function background(THREE) {
  const { c, map } = canvas(THREE, 4, 256);
  const g = c.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#2a2f5e');
  g.addColorStop(1, '#12132a');
  c.fillStyle = g;
  c.fillRect(0, 0, 4, 256);
  return map;
}

export function createDevice(THREE, { calm }) {
  const scene = new THREE.Scene();
  scene.background = background(THREE);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 60);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x444466, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.2);
  sun.position.set(2, 5, 6);
  scene.add(sun);
  const rig = new THREE.Group();
  scene.add(rig);
  const ray = new THREE.Raycaster();
  const point = new THREE.Vector2();
  let faces = []; // one per module: { mesh, c, map, key }
  let timer = null;
  let body = null;
  let shadow = null;
  let yaw = -0.45;
  let pitch = 0.12;
  let focus = -1;
  let time = 0;
  let clockText = '';
  let pop = 0;
  const at = { x: 0, y: 0, z: 0, yaw, pitch, d: 12 }; // what is on screen now, easing to the target

  function build(dev) {
    const count = dev.mods.length;
    body = casing(THREE, dev.batt, count);
    rig.add(body);
    faces = dev.mods.map((m, n) => {
      const p = place(n, count);
      const art = canvas(THREE, SIZE, SIZE);
      const mesh = panel(THREE, FACE, FACE, art.map);
      mesh.position.set(p.back ? -p.x : p.x, p.y, (p.back ? -1 : 1) * (D / 2 + 0.056));
      if (p.back) mesh.rotation.y = Math.PI;
      mesh.userData.n = n;
      rig.add(mesh);
      return { mesh, ...art, key: '' };
    });
    // Serial number on the right side, a battery sign on the left.
    for (const [side, lines] of [[1, ['SERIAL', dev.serial]], [-1, ['BATTERY', 'TRAY']]]) {
      const art = canvas(THREE, 256, 96);
      art.c.fillStyle = '#f2f2f2';
      art.c.fillRect(0, 0, 256, 96);
      art.c.fillStyle = '#14152c';
      art.c.textAlign = 'center';
      art.c.font = '900 24px system-ui, sans-serif';
      art.c.fillText(lines[0], 128, 28);
      art.c.font = `900 ${side > 0 ? 58 : 30}px monospace`;
      art.c.fillText(lines[1], 128, side > 0 ? 80 : 70);
      const mesh = panel(THREE, 1.1, 0.42, art.map);
      mesh.position.set(side * (W / 2 + 0.09), side > 0 ? 0.3 : 1.45, 0);
      mesh.rotation.y = side * (Math.PI / 2);
      rig.add(mesh);
    }
    const art = canvas(THREE, 256, 256);
    timer = { mesh: panel(THREE, FACE, FACE, art.map), ...art };
    timer.mesh.position.set(0.8, 0.8, D / 2 + 0.056);
    rig.add(timer.mesh);
    shadow = blob(THREE, 2.4, 0.5);
    shadow.position.y = -H / 2 - 0.55;
    scene.add(shadow);
  }

  function paintTimer(text, strikes) {
    const { c, map } = timer;
    c.fillStyle = '#14152c';
    c.beginPath();
    c.roundRect(4, 4, 248, 248, 20);
    c.fill();
    c.fillStyle = '#ff6a4d';
    c.textAlign = 'center';
    c.font = '900 82px monospace';
    c.fillText(text, 128, 122);
    for (let i = 0; i < 3; i++) {
      c.font = '900 54px system-ui, sans-serif';
      c.fillStyle = i < strikes ? '#ffd23f' : '#3a3e68';
      c.fillText(i < strikes ? '✖' : '●', 68 + i * 60, 205);
    }
    map.needsUpdate = true;
  }

  return {
    scene,
    camera,
    get focus() { return focus; },
    get ready() { return !!body; },
    /** Redraws only the faces that changed. */
    set(dev, state, text) {
      if (!body) build(dev);
      dev.mods.forEach((m, n) => {
        const face = faces[n];
        const solved = !!((state.done >> n) & 1);
        let flash = -1;
        if (m.k === 'beacon' && !solved) {
          const t = time % (m.seq.length * 0.8 + 1.8);
          const i = Math.floor(t / 0.8);
          if (i < m.seq.length && t - i * 0.8 < 0.52) flash = i;
        }
        const key = `${solved} ${m.cut} ${m.done} ${m.pos} ${m.up} ${flash}`;
        if (face.key === key) return;
        face.key = key;
        paintModule(face.c, m, { solved, flash });
        face.map.needsUpdate = true;
      });
      const stamp = `${text} ${state.strikes}`;
      if (stamp !== clockText) {
        clockText = stamp;
        paintTimer(text, state.strikes);
      }
    },
    turn(dx, dy) {
      if (focus >= 0) return;
      yaw += dx;
      pitch = Math.max(-0.7, Math.min(0.7, pitch + dy));
    },
    quarter(dir) {
      focus = -1;
      yaw = (Math.round(yaw / (Math.PI / 2)) + dir) * (Math.PI / 2);
      pitch = 0.08;
    },
    open(n) { focus = n; },
    close() { focus = -1; },
    boom() { pop = 1; },
    /** What a tap at normalised device coordinates hits: { n, part } or null. */
    tap(x, y) {
      if (!body) return null;
      point.set(x, y);
      scene.updateMatrixWorld();
      ray.setFromCamera(point, camera);
      // The casing is in the list so it hides the faces behind it.
      const hit = ray.intersectObjects([body, ...faces.map((f) => f.mesh)], false)[0];
      const n = hit?.object.userData.n;
      return n === undefined ? null : { n, uv: hit.uv };
    },
    partOf: (dev, hit) => partAt(dev.mods[hit.n], hit.uv.x * SIZE, (1 - hit.uv.y) * SIZE),
    update(dt, count) {
      time += dt;
      if (!body) return;
      const tan = 2 * Math.tan((FOV * Math.PI) / 360);
      const aspect = camera.aspect || 1;
      const to = { x: 0, y: 0, z: 0, yaw, pitch, d: Math.max(4.7 / aspect, 6.4) / tan };
      if (focus >= 0) {
        const p = place(focus, count);
        // The rig turns that face to the camera; a back face is mirrored, which place() already allows for.
        const full = Math.PI * 2;
        const want = p.back ? Math.PI : 0;
        to.yaw = want + Math.round((at.yaw - want) / full) * full;
        to.pitch = 0;
        to.x = -p.x;
        to.y = -p.y;
        to.z = -D / 2;
        to.d = Math.max(1.6 / aspect, 2.5) / tan;
      }
      const k = calm ? 1 : Math.min(1, dt * 12);
      for (const key in to) at[key] += (to[key] - at[key]) * k;
      rig.position.set(at.x, at.y, at.z);
      rig.rotation.set(at.pitch, at.yaw, 0, 'XYZ');
      if (pop > 0 && !calm) {
        pop = Math.max(0, pop - dt * 2.5);
        rig.scale.setScalar(1 + Math.sin(pop * Math.PI) * 0.12);
      }
      shadow.visible = focus < 0;
      // Neighbours would only invite stray taps while one module is open.
      faces.forEach((f, i) => { f.mesh.visible = focus < 0 || i === focus; });
      timer.mesh.visible = focus < 0;
      // A little from above, level when working on a module.
      const lift = focus < 0 ? at.d * 0.12 : 0;
      camera.position.set(0, lift, at.d);
      camera.lookAt(0, 0, 0);
    },
  };
}
