// The 3D board and miniatures. It only draws what it is told: rules never live here.
// Draw calls stay low: merged meshes for ground, scenery and props, one per unit, and instanced
// meshes for highlights, soft shadows and particles. The sky behind is a CSS gradient on the canvas.
import { H, W } from './data.js';

const STEP = 0.34; // height of one level
const HALF = Math.PI / 2;
const TEAM = ['#3b9dff', '#ff4d5e'];
export const world = (x, y) => [x - (W - 1) / 2, y - (H - 1) / 2];

/** `facing` turns the whole view around the board: Math.PI looks from the far side. */
export function createBoard(THREE, canvas, facing = 0) {
  // Ask for the context ourselves: three.js logs a console error when it cannot get one.
  const context = canvas.getContext('webgl2', { antialias: true, powerPreference: 'low-power' });
  if (!context) throw new Error('no webgl');
  const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true, alpha: true });
  renderer.setClearColor(0, 0);
  const scene = new THREE.Scene();
  const sky = new THREE.HemisphereLight('#dfe4ff', '#7a5f66', 1.7);
  scene.add(sky);
  const sun = new THREE.DirectionalLight('#ffe6c0', 2.1);
  sun.position.set(-4, 8, 5);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 200);
  const solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const ghost = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, transparent: true, opacity: 0.4 });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  const flash = new THREE.MeshBasicMaterial({ color: '#fff2e6' });
  // Ground and scenery never move, so their light is baked and their many pixels stay cheap.
  const stone = new THREE.MeshBasicMaterial({ vertexColors: true });

  // ---------- geometry ----------
  const shape = {
    box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
    cyl: (top, bottom, h, n = 7, open = false) => new THREE.CylinderGeometry(top, bottom, h, n, 1, open),
    cone: (r, h, n = 7) => new THREE.ConeGeometry(r, h, n),
    ball: (r, detail = 0) => new THREE.IcosahedronGeometry(r, detail),
    head: (r) => new THREE.SphereGeometry(r, 6, 4),
    gem: (r) => new THREE.OctahedronGeometry(r),
    ring: (r, t, arc) => new THREE.TorusGeometry(r, t, 3, 8, arc),
    quad: (w, d) => new THREE.PlaneGeometry(w, d).rotateX(-HALF),
    disc: (r, n = 10) => new THREE.CircleGeometry(r, n).rotateX(-HALF),
    band: (inner, outer, n = 16) => new THREE.RingGeometry(inner, outer, n).rotateX(-HALF),
    wall: (w, h) => new THREE.PlaneGeometry(w, h), // upright, facing +z
  };
  /** One geometry from [shape, colour, [x, y, z], [rx, ry, rz]?] parts; `light` may shade each vertex. */
  function merge(parts, light) {
    const position = [];
    const normal = [];
    const color = [];
    const c = new THREE.Color();
    const v = new THREE.Color();
    const m = new THREE.Matrix4();
    for (const [geo, hex, at, rot] of parts) {
      const g = geo.index ? geo.toNonIndexed() : geo;
      if (rot) m.makeRotationFromEuler(new THREE.Euler(...rot));
      else m.identity();
      g.applyMatrix4(m.setPosition(...at));
      const p = g.attributes.position.array;
      const q = g.attributes.normal.array;
      position.push(...p);
      normal.push(...q);
      c.set(hex);
      for (let i = 0; i < p.length; i += 3) {
        v.copy(c);
        light?.(v, p[i], p[i + 1], p[i + 2], q[i], q[i + 1], q[i + 2]);
        color.push(v.r, v.g, v.b);
      }
      geo.dispose();
      if (g !== geo) g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    return out;
  }

  // ---------- miniatures ----------
  const eyes = (y, z, gap, color = '#fff6b0', r = 0.045) => [[shape.gem(r), color, [-gap, y, z]], [shape.gem(r), color, [gap, y, z]]];
  const skin = '#f2c39d';
  const FIGURES = {
    bulwark: (team) => [
      [shape.cyl(0.19, 0.23, 0.3), '#a9b5cc', [0, 0.27, 0]], [shape.box(0.52, 0.17, 0.3), team, [0, 0.44, 0]],
      [shape.head(0.15), skin, [0, 0.63, 0]], [shape.cyl(0.1, 0.18, 0.13), '#e3e9f5', [0, 0.74, 0]], [shape.box(0.07, 0.18, 0.24), team, [0, 0.86, 0]],
      [shape.box(0.34, 0.42, 0.07), '#e3e9f5', [-0.17, 0.38, 0.22]], [shape.box(0.24, 0.32, 0.04), team, [-0.17, 0.38, 0.265]],
      [shape.box(0.08, 0.52, 0.09), '#f4f7ff', [0.33, 0.65, 0.08]], [shape.box(0.2, 0.06, 0.12), '#c99b4a', [0.33, 0.38, 0.08]],
    ],
    prowler: (team) => [
      [shape.cone(0.21, 0.46), '#3f7d70', [0, 0.35, 0]], [shape.head(0.14), skin, [0, 0.6, 0.02]],
      [shape.cone(0.2, 0.3), '#55b09a', [0, 0.77, -0.04], [-0.25, 0, 0]], [shape.box(0.28, 0.09, 0.27), team, [0, 0.49, 0]],
      [shape.box(0.36, 0.42, 0.05), team, [0, 0.36, -0.2], [0.25, 0, 0]],
      [shape.cone(0.065, 0.4, 4), '#f4f7ff', [-0.3, 0.5, 0.1], [HALF * 0.5, 0, 0.45]], [shape.cone(0.065, 0.4, 4), '#f4f7ff', [0.3, 0.5, 0.1], [HALF * 0.5, 0, -0.45]],
    ],
    sparkwright: (team) => [
      [shape.cone(0.28, 0.56), '#8a5fd0', [0, 0.4, 0]], [shape.cyl(0.13, 0.19, 0.1), team, [0, 0.46, 0]], [shape.head(0.13), skin, [0, 0.68, 0]],
      [shape.cyl(0.27, 0.27, 0.03, 10), '#5c3a96', [0, 0.77, 0]], [shape.cone(0.15, 0.4), '#6b45ad', [0, 0.98, -0.03], [-0.18, 0, 0]],
      [shape.cyl(0.03, 0.03, 0.82, 5), '#9a6a40', [0.31, 0.5, 0.05]], [shape.gem(0.14), '#8ff6ff', [0.31, 1.01, 0.05]],
    ],
    lampkeeper: (team) => [
      [shape.cyl(0.14, 0.26, 0.46), '#f6ebcb', [0, 0.35, 0]], [shape.box(0.13, 0.44, 0.04), team, [0, 0.34, 0.2], [-0.22, 0, 0]],
      [shape.head(0.14), skin, [0, 0.68, 0]], [shape.ring(0.18, 0.033), '#ffd75e', [0, 0.84, -0.04], [HALF * 0.8, 0, 0]],
      [shape.cyl(0.028, 0.028, 0.82, 5), '#9a6a40', [-0.31, 0.51, 0.05]], [shape.box(0.19, 0.21, 0.19), '#ffe25e', [-0.31, 0.99, 0.05]],
      [shape.cone(0.15, 0.12, 4), '#8a6638', [-0.31, 1.16, 0.05]], [shape.box(0.21, 0.04, 0.21), '#8a6638', [-0.31, 0.87, 0.05]],
    ],
    gnasher: () => [
      [shape.ball(0.26, 1), '#95cc52', [0, 0.35, 0]], [shape.box(0.32, 0.11, 0.1), '#3b2030', [0, 0.28, 0.22]],
      ...[-0.1, 0, 0.1].map((x) => [shape.cone(0.042, 0.12, 4), '#fff', [x, 0.31, 0.27], [Math.PI, 0, 0]]),
      ...eyes(0.48, 0.21, 0.1, '#fff6b0', 0.058), [shape.cone(0.08, 0.28, 4), '#6f9f3c', [-0.23, 0.58, 0], [0, 0, 0.7]], [shape.cone(0.08, 0.28, 4), '#6f9f3c', [0.23, 0.58, 0], [0, 0, -0.7]],
    ],
    slinger: () => [
      [shape.cyl(0.1, 0.18, 0.34), '#c79a55', [0, 0.29, 0]], [shape.head(0.17), '#e8bd72', [0, 0.6, 0]], ...eyes(0.63, 0.16, 0.065, '#33202a'),
      [shape.cone(0.09, 0.36, 4), '#d5a257', [-0.22, 0.76, 0], [0, 0, 0.8]], [shape.cone(0.09, 0.36, 4), '#d5a257', [0.22, 0.76, 0], [0, 0, -0.8]],
      [shape.ring(0.14, 0.022), '#f4e8ce', [0.29, 0.56, 0], [0, HALF, 0]], [shape.gem(0.11), '#c2c8d6', [0.29, 0.71, 0]],
    ],
    brute: () => [
      [shape.box(0.54, 0.46, 0.34), '#b87661', [0, 0.45, 0]], [shape.head(0.15), '#d8957c', [0, 0.78, 0.06]], ...eyes(0.81, 0.2, 0.06),
      [shape.box(0.16, 0.44, 0.18), '#d8957c', [-0.36, 0.4, 0.04]], [shape.box(0.16, 0.44, 0.18), '#d8957c', [0.36, 0.4, 0.04]],
      [shape.cyl(0.14, 0.05, 0.54, 6), '#96693a', [0.4, 0.52, 0.27], [0.9, 0, 0]], [shape.box(0.24, 0.17, 0.28), '#4d4358', [0, 0.16, 0]],
    ],
    imp: () => [
      [shape.ball(0.2, 1), '#ee7a2a', [0, 0.42, 0]], ...eyes(0.47, 0.18, 0.07),
      [shape.cone(0.065, 0.25, 5), '#ffe08f', [-0.11, 0.65, 0], [0, 0, 0.45]], [shape.cone(0.065, 0.25, 5), '#ffe08f', [0.11, 0.65, 0], [0, 0, -0.45]],
      [shape.box(0.36, 0.24, 0.02), '#a53a30', [-0.3, 0.54, -0.08], [0, 0.4, 0.5]], [shape.box(0.36, 0.24, 0.02), '#a53a30', [0.3, 0.54, -0.08], [0, -0.4, -0.5]],
      [shape.cone(0.1, 0.28, 5), '#ffc23a', [0, 0.18, -0.05], [Math.PI, 0, 0]],
    ],
    hexer: () => [
      [shape.cone(0.27, 0.62, 6), '#4d3d80', [0, 0.43, 0]], [shape.head(0.13), '#17122b', [0, 0.72, 0.03]], ...eyes(0.73, 0.16, 0.05, '#e29bff', 0.05),
      [shape.cone(0.18, 0.27, 6), '#63509c', [0, 0.88, -0.03], [-0.2, 0, 0]], [shape.ring(0.17, 0.038, Math.PI * 1.35), '#d47bff', [0.29, 0.84, 0.05], [0, 0, 1.9]],
      [shape.cyl(0.025, 0.025, 0.6, 5), '#8a7258', [0.29, 0.4, 0.05]],
    ],
    stalker: () => [
      [shape.box(0.27, 0.22, 0.54), '#8791a6', [0, 0.36, -0.03]], [shape.box(0.25, 0.2, 0.23), '#a3adc2', [0, 0.49, 0.3]],
      ...eyes(0.53, 0.43, 0.065, '#ffb03a'), [shape.cone(0.055, 0.17, 4), '#5d667a', [-0.09, 0.65, 0.28]], [shape.cone(0.055, 0.17, 4), '#5d667a', [0.09, 0.65, 0.28]],
      ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => [shape.box(0.08, 0.24, 0.09), '#697287', [a * 0.13, 0.2, b * 0.2 - 0.03]]),
      [shape.cone(0.06, 0.44, 5), '#697287', [0, 0.53, -0.43], [-0.9, 0, 0]],
    ],
    warden: () => [
      [shape.cone(0.34, 0.74, 7), '#5a4d70', [0, 0.49, 0]], [shape.head(0.2), '#f4eed8', [0, 0.95, 0.02]], ...eyes(0.97, 0.21, 0.07, '#3fe57f', 0.06),
      [shape.box(0.17, 0.09, 0.12), '#e2d9bd', [0, 0.81, 0.1]], ...[-0.13, 0, 0.13].map((x) => [shape.cone(0.055, 0.21, 4), '#ffcc55', [x, 1.19, 0]]),
      [shape.box(0.6, 0.13, 0.28), '#e2d9bd', [0, 0.72, -0.02]],
      [shape.cyl(0.033, 0.033, 1.15, 5), '#8a6a48', [0.39, 0.68, 0.05]], [shape.ring(0.27, 0.05, Math.PI * 0.75), '#eef4ff', [0.17, 1.16, 0.05], [0, 0, 0.35]],
    ],
    kiln: () => [
      [shape.box(0.62, 0.52, 0.42), '#7d6260', [0, 0.52, 0]], [shape.box(0.3, 0.27, 0.04), '#ffb23a', [0, 0.52, 0.22]],
      [shape.box(0.32, 0.23, 0.29), '#94736f', [0, 0.9, 0]], ...eyes(0.93, 0.16, 0.08, '#ffe066', 0.06),
      [shape.box(0.21, 0.58, 0.25), '#94736f', [-0.44, 0.48, 0.03]], [shape.box(0.21, 0.58, 0.25), '#94736f', [0.44, 0.48, 0.03]],
      [shape.box(0.25, 0.18, 0.29), '#4f3d3d', [-0.19, 0.17, 0]], [shape.box(0.25, 0.18, 0.29), '#4f3d3d', [0.19, 0.17, 0]],
      [shape.cyl(0.08, 0.11, 0.3, 6), '#4f3d3d', [-0.2, 0.92, -0.16]], [shape.cone(0.09, 0.26, 5), '#ffb02e', [-0.2, 1.2, -0.16]],
    ],
    tide: () => [
      [shape.ring(0.25, 0.11), '#35949f', [0, 0.22, 0], [HALF, 0, 0]], [shape.ring(0.17, 0.1), '#43acb4', [0, 0.38, -0.02], [HALF, 0, 0]],
      [shape.cyl(0.12, 0.17, 0.42, 7), '#52c4c8', [0, 0.62, 0]], [shape.head(0.2), '#6fe0da', [0, 0.95, 0.04]], ...eyes(0.99, 0.22, 0.08, '#fff06a', 0.06),
      ...[[-0.18, 0.6], [0, 0], [0.18, -0.6]].map(([x, r]) => [shape.cone(0.075, 0.35, 4), '#ff7fb8', [x, 1.21, -0.02], [0, 0, r]]),
      [shape.box(0.4, 0.08, 0.05), '#ff7fb8', [-0.31, 0.72, 0], [0, 0, 0.5]], [shape.box(0.4, 0.08, 0.05), '#ff7fb8', [0.31, 0.72, 0], [0, 0, -0.5]],
    ],
  };
  const BOSS = new Set(['warden', 'kiln', 'tide']);
  const BASE = 1.12; // the footprint stays put; only the body above it grows
  const BODY = 1.25;
  const figures = new Map(); // geometry cache
  /** Blue stands on a rimmed circle, red on a rimmed square, foes on a dark rimless hexagon. */
  function figure(type, owner) {
    const key = `${type}|${owner}`;
    if (!figures.has(key)) {
      const foe = owner === null;
      const team = foe ? '#1d1626' : TEAM[owner];
      const base = foe ? [[shape.cyl(0.38, 0.44, 0.1, 6), '#1d1626', [0, 0.05, 0]], [shape.band(0.2, 0.29, 6), '#8f66a8', [0, 0.101, 0]]]
        : owner ? [[shape.quad(0.76, 0.76), '#fff', [0, 0.012, 0]], [shape.box(0.68, 0.1, 0.68), team, [0, 0.055, 0]], [shape.quad(0.5, 0.5), '#ffd5da', [0, 0.106, 0]]]
          : [[shape.disc(0.47, 14), '#fff', [0, 0.012, 0]], [shape.cyl(0.38, 0.4, 0.1, 14, true), team, [0, 0.055, 0]],
            [shape.disc(0.38, 14), team, [0, 0.105, 0]], [shape.disc(0.27, 14), '#d5eaff', [0, 0.107, 0]]];
      const body = merge(FIGURES[type](team));
      const k = BOSS.has(type) ? BODY * 1.13 : BODY;
      body.translate(0, -0.1, 0).scale(k, k, k).translate(0, 0.1 * BASE, 0);
      const g = merge(base);
      g.scale(BASE, 1, BASE);
      for (const name of ['position', 'normal', 'color']) {
        g.setAttribute(name, new THREE.Float32BufferAttribute([...g.attributes[name].array, ...body.attributes[name].array], 3));
      }
      body.dispose();
      figures.set(key, g);
    }
    return figures.get(key);
  }

  // ---------- map ----------
  let tiles = [];
  let theme = null;
  let ground = null;
  let scenery = null;
  let lamps = null;
  let props = null;
  let flames = null;
  let stains = []; // soft pools under props: [x, y, z, size, colour]
  let lights = []; // the same for the braziers
  const heightOf = (x, y) => (tiles[y * W + x]?.z || 0) * STEP;
  const top = (x, y) => {
    const [wx, wz] = world(x, y);
    return new THREE.Vector3(wx, heightOf(x, y), wz);
  };
  const drop = (mesh) => {
    if (!mesh) return;
    scene.remove(mesh);
    mesh.geometry.dispose();
  };
  const show = (mesh) => {
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    return mesh;
  };
  const shade = (hex, k) => `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`;

  /** A steady pseudo random number for a tile, so decoration never moves between rebuilds. */
  const noise = (a, b = 0) => {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const PIT = -0.7;
  const surface = (x, y) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return PIT;
    const t = tiles[y * W + x];
    return t.k === 'pit' ? PIT : t.k === 'wall' ? 0.78 : t.z * STEP;
  };
  const above = sky.color.clone().multiplyScalar(sky.intensity);
  const below = sky.groundColor.clone().multiplyScalar(sky.intensity);
  const sunlight = sun.color.clone().multiplyScalar(sun.intensity);
  const toSun = sun.position.clone().normalize();
  const daylight = new THREE.Color();
  /**
   * The light of the scene, as the Lambert material would shade it, plus the lanterns: warm near the
   * four lamps, falling to shadow away from them.
   */
  const lit = (c, x, y, z, nx, ny, nz) => {
    daylight.copy(below).lerp(above, ny * 0.5 + 0.5);
    const facing = Math.max(0, nx * toSun.x + ny * toSun.y + nz * toSun.z);
    c.r *= (daylight.r + sunlight.r * facing) / Math.PI;
    c.g *= (daylight.g + sunlight.g * facing) / Math.PI;
    c.b *= (daylight.b + sunlight.b * facing) / Math.PI;
    const lamp = Math.max(0, 1 - Math.hypot(Math.abs(x) - W / 2, Math.abs(z) - H / 2) / 4.5);
    const heart = Math.max(0, 1 - Math.hypot(x / W, z / H) * 1.7);
    const k = 0.74 + 0.22 * heart + 0.42 * lamp;
    // Anything below the floor sinks into darkness.
    const deep = y < 0 ? Math.max(0.04, 1 + y * 1.35) : 1;
    c.r *= k * (1 + 0.22 * lamp) * deep;
    c.g *= k * (1 + 0.04 * lamp) * deep;
    c.b *= k * (1 - 0.14 * lamp) * deep;
  };
  // Direction, then where the edge sits and how an upright quad turns to face it.
  const SIDES = [[1, 0, HALF], [-1, 0, -HALF], [0, 1, 0], [0, -1, Math.PI]];

  function buildGround() {
    drop(ground);
    const parts = [[shape.box(W + 0.5, 0.3, H + 0.5), shade(theme.wall, 0.7), [0, -0.86, 0]]];
    const shaded = []; // corners to darken: under anything that stands higher
    tiles.forEach((t, i) => {
      const tx = i % W;
      const ty = Math.floor(i / W);
      const [x, z] = world(tx, ty);
      const h = surface(tx, ty);
      const wall = t.k === 'wall';
      const pit = t.k === 'pit';
      const base = wall ? theme.wall : theme.floor[t.z];
      const color = shade(base, (wall ? 1 : 0.9) + noise(i) * 0.14);
      for (const [dx, dz, turn] of SIDES) {
        const low = surface(tx + dx, ty + dz);
        if (low >= h) continue;
        parts.push([shape.wall(1, h - low), shade(base, dz ? 0.62 : 0.5), [x + dx * 0.49, (h + low) / 2, z + dz * 0.49], [0, turn, 0]]);
        // A pale lip makes ledges and pit edges read from above.
        if (!wall) parts.push([shape.quad(dx ? 0.07 : 0.98, dx ? 0.98 : 0.07), shade(base, t.z ? 1.45 : 1.25), [x + dx * 0.455, h + 0.004, z + dz * 0.455]]);
      }
      if (pit) {
        parts.push([shape.quad(1, 1), '#020104', [x, PIT + 0.01, z]]);
        return;
      }
      parts.push([shape.quad(1, 1), shade(base, 0.45), [x, h - 0.012, z]], [shape.quad(0.955, 0.955), color, [x, h, z]]);
      if (wall) {
        parts.push([shape.box(0.8, 0.14, 0.8), shade(theme.wall, 1.4 + noise(i, 2) * 0.15), [x, h + 0.06, z]]);
        return;
      }
      for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const tall = Math.max(surface(tx + dx, ty), surface(tx, ty + dz), surface(tx + dx, ty + dz));
        const inBoard = tx + dx >= 0 && tx + dx < W && ty + dz >= 0 && ty + dz < H;
        if (inBoard && tall > h + 0.1) shaded.push([x + dx * 0.4775, h, z + dz * 0.4775]);
      }
      const r = noise(i, 3);
      const at = (n) => [x + (noise(i, n) - 0.5) * 0.6, h + 0.003, z + (noise(i, n + 1) - 0.5) * 0.6];
      if (r < 0.2) parts.push([shape.quad(0.34, 0.025), shade(base, 0.6), at(4), [0, r * 30, 0]], [shape.quad(0.2, 0.022), shade(base, 0.6), at(4), [0, r * 30 + 1.1, 0]]);
      else if (r > 0.86) parts.push([shape.gem(0.05), shade(base, 1.2), at(6)], [shape.gem(0.035), shade(base, 0.75), at(8)]);
      else if (r > 0.74 && theme.id === 'garden') parts.push([shape.cone(0.05, 0.16, 3), '#8fbf5a', at(10)], [shape.cone(0.04, 0.12, 3), '#6f9c48', at(12)]);
      else if (r > 0.74 && theme.id === 'grotto') parts.push([shape.disc(0.16, 6), shade(base, 0.72), at(10)]);
    });
    const near = (a, b) => Math.abs(a - b) < 0.001;
    ground = show(new THREE.Mesh(merge(parts, (c, x, y, z, nx, ny, nz) => {
      lit(c, x, y, z, nx, ny, nz);
      if (shaded.some((p) => near(p[0], x) && near(p[1], y) && near(p[2], z))) c.multiplyScalar(0.6);
    }), stone));
  }

  /** Everything around the board. It is not part of the map, so taps go through it. */
  function buildScenery() {
    drop(scenery);
    drop(lamps);
    const parts = [];
    const bright = [];
    lights = [];
    // The slab the board is cut from, narrowing into the dark.
    const under = shape.cyl(Math.SQRT1_2, Math.SQRT1_2 * 0.66, 1, 4, true).rotateY(HALF / 2).scale(W + 0.5, 2.4, H + 0.5);
    parts.push([under, shade(theme.wall, 0.75), [0, -2.2, 0]]);
    for (const end of [-1, 1]) {
      const edge = (H / 2 + 0.55) * end;
      // A brazier at each corner: the light the whole board is baked from.
      for (const side of [-1, 1]) {
        const x = side * (W / 2 - 0.3);
        parts.push([shape.cyl(0.13, 0.2, 0.55, 5, true), shade(theme.wall, 1.1), [x, -0.4, edge]], [shape.cyl(0.28, 0.16, 0.17, 6, true), '#8a6a3c', [x, -0.05, edge]]);
        bright.push([shape.disc(0.25, 6), '#ff9a2e', [x, 0.02, edge]], [shape.cone(0.15, 0.36, 5), '#ffb43a', [x, 0.2, edge]], [shape.cone(0.08, 0.22, 4), '#fff0a8', [x, 0.2, edge + 0.06]]);
        lights.push([x, 0.05, edge, 1.6, '#ffc870']);
      }
      for (let n = 0; n < 5; n++) {
        const r = noise(n, end + 5);
        const x = (n - 2) * 1.25 + (r - 0.5) * 0.5;
        const z = edge + end * (0.15 + noise(n, end + 9) * 0.55);
        const y = -0.45 - noise(n, end + 13) * 0.35;
        const s = 0.7 + r * 0.6;
        if (theme.id === 'crypt') {
          parts.push([shape.box(0.3 * s, 0.55 * s, 0.11), '#8a86a6', [x, y + 0.25 * s, z], [0, (r - 0.5) * 0.6, (r - 0.5) * 0.4]],
            [shape.cyl(0.15 * s, 0.15 * s, 0.11, 7), '#8a86a6', [x, y + 0.52 * s, z], [HALF, (r - 0.5) * 0.4, 0]]);
        } else if (theme.id === 'grotto') {
          parts.push([shape.cone(0.2 * s, 0.8 * s, 6), '#3f6d70', [x, y + 0.2, z]], [shape.cone(0.12 * s, 0.45 * s, 5), '#55888a', [x + 0.26, y + 0.1, z + 0.1]]);
          if (n % 3 === 0) bright.push([shape.gem(0.13 * s), '#5ff0e0', [x - 0.25, y + 0.25, z]]);
        } else if (theme.id === 'forge') {
          parts.push([shape.box(0.45 * s, 0.4 * s, 0.4), '#5a3a38', [x, y, z], [0, r, 0]], [shape.box(0.25, 0.2, 0.25), '#755049', [x + 0.2, y + 0.25 * s, z], [0, r * 3, 0]]);
          if (n % 2) bright.push([shape.disc(0.24 * s, 7), '#e4521c', [x - 0.3, y + 0.02, z + end * 0.1]], [shape.disc(0.12 * s, 6), '#ffb13a', [x - 0.3, y + 0.025, z + end * 0.1]]);
        } else {
          parts.push([shape.ball(0.28 * s), '#4f7a3c', [x, y + 0.15, z], [r, r * 4, 0]], [shape.ball(0.18 * s), '#6a9a4a', [x + 0.3, y + 0.1, z + 0.1]]);
          if (n % 2) bright.push([shape.gem(0.05), '#ffe08a', [x + 0.1, y + 0.45 * s, z]], [shape.gem(0.045), '#f4a6d0', [x - 0.15, y + 0.4 * s, z + 0.1]]);
        }
      }
    }
    scenery = show(new THREE.Mesh(merge(parts, lit), stone));
    lamps = show(new THREE.Mesh(merge(bright), glow));
  }

  /** Water, oil, fire and everything standing on the floor. */
  function buildProps(warn = [], collapse = 0) {
    drop(props);
    drop(flames);
    const parts = [];
    const bright = [];
    stains = [];
    tiles.forEach((t, i) => {
      const x = i % W;
      const y = Math.floor(i / W);
      const [wx, wz] = world(x, y);
      const h = t.z * STEP;
      const at = (dx, dy, dz) => [wx + dx, h + dy, wz + dz];
      if (t.k !== 'floor') return;
      const spin = noise(i, 30) * 6;
      if (t.s === 'water') {
        // Neighbouring water runs together into one pool, with a bright shore where it ends.
        const wet = (dx, dz) => tiles[(y + dz) * W + x + dx]?.s === 'water' && x + dx >= 0 && x + dx < W;
        parts.push([shape.quad(1, 1), theme.water, at(0, 0.012, 0)], [shape.disc(0.3, 9), shade(theme.water, 0.72), at(0.06, 0.016, 0.02)]);
        for (const [dx, dz] of SIDES) {
          if (!wet(dx, dz)) bright.push([shape.quad(dx ? 0.05 : 1, dx ? 1 : 0.05), '#a9e6f5', at(dx * 0.465, 0.02, dz * 0.465)]);
        }
        // Two ripples, turned a little differently on every tile.
        for (const [dx, dz, r] of [[-0.14, -0.14, 0.2], [0.17, 0.2, 0.16]]) bright.push([new THREE.RingGeometry(r - 0.035, r, 6, 1, 0.5, 2.1).rotateX(-HALF), '#d2f5ff', at(dx, 0.022, dz), [0, noise(i, dx) * 0.5 - 0.25, 0]]);
      }
      if (t.s === 'oil') {
        parts.push([shape.disc(0.45, 7), '#0c0912', at(0, 0.014, 0), [0, spin, 0]], [shape.disc(0.2, 6), '#0c0912', at(-0.22, 0.015, 0.22)]);
        bright.push([shape.band(0.19, 0.25, 9), '#6a3f9a', at(0.08, 0.019, -0.04)], [shape.band(0.09, 0.13, 8), '#2f8a78', at(-0.16, 0.021, 0.14)],
          [shape.quad(0.2, 0.045), '#e9e2ff', at(0.02, 0.024, -0.24), [0, 0.5, 0]]);
      }
      if (t.s === 'fire') {
        stains.push([wx, h + 0.04, wz, 1.9, '#ff7a1f']);
        bright.push([shape.disc(0.45, 9), '#b3341a', at(0, 0.014, 0), [0, spin, 0]], [shape.disc(0.3, 8), '#f4661c', at(0, 0.018, 0)]);
        for (const [dx, dz, s] of [[-0.22, -0.18, 1], [0.2, -0.05, 1.45], [-0.05, 0.22, 0.95], [0.27, 0.26, 0.7]]) {
          bright.push([shape.cone(0.13 * s, 0.4 * s, 5), '#ff8a1f', at(dx, 0.2 * s, dz)], [shape.cone(0.07 * s, 0.26 * s, 4), '#ffef7a', at(dx, 0.15 * s, dz + 0.06)]);
        }
      }
      if (warn.includes(i)) bright.push([shape.ring(0.32, 0.045), '#ffb02e', at(0, 0.04, 0), [HALF, 0, 0]], [shape.cone(0.1, 0.22, 4), '#ff7a1f', at(0, 0.11, 0)]);
      if (Math.min(x, y, W - 1 - x, H - 1 - y) < collapse) {
        bright.push([shape.box(0.9, 0.012, 0.07), '#ff3b30', at(0, 0.02, -0.25), [0, 0.6, 0]], [shape.box(0.7, 0.012, 0.07), '#ff3b30', at(0.05, 0.02, 0.15), [0, -0.5, 0]]);
      }
      if (t.o && t.o !== 'spring') stains.push([wx + 0.04, h + 0.035, wz + 0.06, 1.25, '#000000']);
      if (t.o === 'crate') {
        parts.push([shape.box(0.66, 0.5, 0.66), '#c08a48', at(0, 0.25, 0)], [shape.box(0.7, 0.09, 0.7), '#84562a', at(0, 0.48, 0)], [shape.box(0.09, 0.5, 0.7), '#84562a', at(0, 0.25, 0)],
          [shape.box(0.09, 0.03, 0.78), '#84562a', at(0, 0.525, 0), [0, HALF / 2, 0]]);
      }
      if (t.o === 'barrel') {
        parts.push([shape.cyl(0.29, 0.29, 0.6, 9), '#c24a2b', at(0, 0.3, 0)], [shape.cyl(0.31, 0.31, 0.07, 9, true), '#3a2a2a', at(0, 0.14, 0)], [shape.cyl(0.31, 0.31, 0.07, 9, true), '#3a2a2a', at(0, 0.46, 0)]);
        bright.push([shape.disc(0.19, 3), '#ffe36b', at(0, 0.605, 0), [0, -HALF, 0]], [shape.quad(0.035, 0.11), '#3a2a2a', at(0, 0.61, -0.01)]);
      }
      if (t.o === 'rock') parts.push([shape.ball(0.36), '#9996a8', at(0.02, 0.2, 0), [spin, spin, 0]], [shape.ball(0.2), '#b4b1c0', at(-0.22, 0.13, 0.18)]);
      if (t.o === 'spring') {
        stains.push([wx, h + 0.04, wz, 1.5, '#4dffb0']);
        parts.push([shape.ring(0.34, 0.07), '#c9c4d8', at(0, 0.05, 0), [HALF, 0, 0]]);
        bright.push([shape.cyl(0.3, 0.3, 0.03, 10), '#4dffb0', at(0, 0.03, 0)], [shape.gem(0.11), '#d9fff0', at(0, 0.3, 0)]);
      }
      if (t.o === 'shrine') {
        stains.push([wx, h + 0.04, wz, 2, '#ffd75e']);
        parts.push([shape.box(0.7, 0.22, 0.7), '#d9d3c3', at(0, 0.11, 0)], [shape.cyl(0.12, 0.18, 0.55, 6), '#d9d3c3', at(0, 0.48, 0)]);
        bright.push([shape.gem(0.24), '#ffd75e', at(0, 1, 0)]);
        for (let n = 0; n < t.hp; n++) bright.push([shape.gem(0.07), '#ffd75e', at(-0.24 + n * 0.16, 0.27, 0.34)]);
      }
    });
    props = parts.length ? show(new THREE.Mesh(merge(parts), solid)) : null;
    flames = bright.length ? show(new THREE.Mesh(merge(bright), glow)) : null;
  }

  // ---------- highlights ----------
  /** A small white texture painted in code; the instance colour tints it. */
  function paint(draw) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    draw(c.getContext('2d'));
    return new THREE.CanvasTexture(c);
  }
  // A lit tile: bright frame, slightly thinner middle.
  const frameMap = paint((g) => {
    g.fillStyle = '#ffffffb8';
    g.fillRect(0, 0, 64, 64);
    g.strokeStyle = '#fff';
    g.lineWidth = 12;
    g.strokeRect(0, 0, 64, 64);
  });
  const softMap = paint((g) => {
    const fade = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    fade.addColorStop(0, '#fff');
    fade.addColorStop(0.55, '#ffffffa0');
    fade.addColorStop(1, '#fff0');
    g.fillStyle = fade;
    g.fillRect(0, 0, 64, 64);
  });
  const flat = (map, opacity, count, order) => {
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-HALF),
      new THREE.MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false }), count);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    scene.add(mesh);
    return mesh;
  };
  const MAX_MARKS = 260;
  const MAX_SOFT = 140;
  const soft = flat(softMap, 0.6, MAX_SOFT, 1);
  const marks = flat(frameMap, 0.86, MAX_MARKS, 2);
  const ringGeo = new THREE.RingGeometry(0.4, 0.52, 24).rotateX(-HALF);
  const rings = new THREE.InstancedMesh(ringGeo, new THREE.MeshBasicMaterial({ depthWrite: false, transparent: true }), 24);
  rings.count = 0;
  rings.frustumCulled = false;
  rings.renderOrder = 3;
  scene.add(rings);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  function put(mesh, n, x, y, z, size, color) {
    dummy.position.set(x, y, z);
    dummy.scale.set(size, 1, size);
    dummy.updateMatrix();
    mesh.setMatrixAt(n, dummy.matrix);
    mesh.setColorAt(n, tint.set(color));
  }
  function place(mesh, n, x, y, size, color, lift) {
    const p = top(x, y);
    put(mesh, n, p.x, p.y + lift, p.z, size, color);
  }
  const touched = (mesh) => {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };
  let pools = []; // glows asked for by the highlights
  /** fills: [{x, y, color, size?}], circles: [{x, y, color, size?, pool?}]. */
  function highlight(fills = [], circles = []) {
    marks.count = Math.min(MAX_MARKS, fills.length);
    fills.slice(0, MAX_MARKS).forEach((m, i) => place(marks, i, m.x, m.y, m.size || 0.9, m.color, tiles[m.y * W + m.x]?.s ? 0.06 : 0.025));
    rings.count = Math.min(24, circles.length);
    circles.slice(0, 24).forEach((m, i) => place(rings, i, m.x, m.y, m.size || 1, m.color, 0.075));
    pools = circles.filter((m) => m.pool).map((m) => {
      const p = top(m.x, m.y);
      return [p.x, p.y + 0.05, p.z, 2.1, m.color];
    });
    touched(marks);
    touched(rings);
    invalidate();
  }
  /** Contact shadows follow the figures, so they are placed again for every frame drawn. */
  function placeShadows() {
    let n = 0;
    for (const [x, y, z, size, color] of [...lights, ...stains, ...pools]) if (n < MAX_SOFT) put(soft, n++, x, y, z, size, color);
    for (const { mesh } of units.values()) {
      if (!mesh.visible || n >= MAX_SOFT) continue;
      const p = mesh.position;
      const under = surface(Math.round(p.x + (W - 1) / 2), Math.round(p.z + (H - 1) / 2));
      if (under > PIT) put(soft, n++, p.x + 0.03, under + 0.045, p.z + 0.05, 1.45 * mesh.scale.x, '#000000');
    }
    soft.count = n;
    touched(soft);
  }

  // ---------- particles ----------
  const MAX_BITS = 48;
  const bits = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.11), new THREE.MeshBasicMaterial(), MAX_BITS);
  bits.frustumCulled = false;
  bits.count = 0;
  scene.add(bits);
  let cursor = 0;
  let flying = 0;
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < MAX_BITS; i++) {
    bits.setMatrixAt(i, hidden);
    bits.setColorAt(i, tint.set('#fff'));
  }
  /** A short shower of chips from a tile. Nothing waits for it, so playback keeps its timing. */
  function spray(x, y, colors, n = 10, { up = 1, spread = 0.6, rise = 0.5, ms = 420 } = {}) {
    const from = top(x, y);
    const set = Array.from({ length: n }, (_, i) => {
      const angle = (i / n) * Math.PI * 2 + noise(cursor, i);
      const far = spread * (0.45 + noise(i, cursor + 1) * 0.55);
      const slot = (cursor + i) % MAX_BITS;
      bits.setColorAt(slot, tint.set(colors[i % colors.length]));
      return { slot, dx: Math.cos(angle) * far, dz: Math.sin(angle) * far, up: up * (0.5 + noise(i, cursor + 2)), size: 0.6 + noise(i, cursor + 3) };
    });
    cursor = (cursor + n) % MAX_BITS;
    bits.instanceColor.needsUpdate = true;
    flying++;
    bits.count = MAX_BITS;
    return tween(ms, (k) => {
      for (const b of set) {
        dummy.position.set(from.x + b.dx * k, from.y + rise + b.up * k - (up > 0 ? 1.4 * k * k * up : 0), from.z + b.dz * k);
        dummy.rotation.set(k * 7 + b.slot, k * 5, 0);
        dummy.scale.setScalar(k < 1 ? b.size * (1 - k * k) : 0);
        dummy.updateMatrix();
        bits.setMatrixAt(b.slot, dummy.matrix);
      }
      dummy.rotation.set(0, 0, 0);
      bits.instanceMatrix.needsUpdate = true;
    }).then(() => { if (!--flying) bits.count = 0; });
  }

  // ---------- units ----------
  const units = new Map(); // id -> { mesh, u }
  function addUnit(u) {
    const mesh = new THREE.Mesh(figure(u.type, u.hero ? u.owner : null), solid);
    scene.add(mesh);
    units.set(u.id, { mesh, u: { ...u, st: { ...u.st } } });
    pose(u.id);
  }
  function pose(id) {
    const e = units.get(id);
    const { mesh, u } = e;
    mesh.visible = !u.dead;
    mesh.material = u.st.hidden ? ghost : solid;
    mesh.position.copy(top(u.x, u.y));
    mesh.scale.setScalar(1);
    // Heroes face up the board, foes face the camera side.
    mesh.rotation.set(0, u.side === 0 ? Math.PI * 0.85 : -Math.PI * 0.05, 0);
    if (u.down !== null) {
      mesh.rotation.set(-HALF * 0.92, mesh.rotation.y, 0, 'YXZ');
      mesh.position.y += 0.2;
    }
    invalidate();
  }
  function setUnits(list) {
    for (const e of units.values()) scene.remove(e.mesh);
    units.clear();
    for (const u of list) addUnit(u);
  }

  // ---------- camera ----------
  const view = { turn: 0, zoom: 1, panX: 0, panZ: 0 };
  const PITCH = 1.08; // radians above the floor
  const TOP = 40; // pixels kept free at the top
  let size = { w: 1, h: 1 };
  const corner = new THREE.Vector3();
  function aim() {
    const target = new THREE.Vector3(view.panX, 0, view.panZ);
    const yaw = view.turn + facing;
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(PITCH), Math.sin(PITCH), Math.cos(yaw) * Math.cos(PITCH));
    const set = (d) => {
      camera.position.copy(target).addScaledVector(dir, d);
      camera.lookAt(target);
      camera.updateMatrixWorld();
    };
    // The nearest distance that still shows the whole board.
    let near = 6;
    let far = 80;
    for (let i = 0; i < 16; i++) {
      const mid = (near + far) / 2;
      camera.position.copy(dir).multiplyScalar(mid);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      const fits = [-1, 1].every((a) => [-1, 1].every((b) => [0, 1].every((c) => {
        corner.set(a * W / 2, c * 0.9, b * H / 2).project(camera);
        return Math.abs(corner.x) <= 1 && corner.y >= -0.99 && corner.y <= 1 - (2 * TOP) / size.h;
      })));
      if (fits) far = mid;
      else near = mid;
    }
    set(far / view.zoom);
  }
  function resize(w, h, ratio) {
    size = { w, h };
    renderer.setPixelRatio(Math.min(2, ratio));
    renderer.setSize(w, h, false);
    // The board is framed below the floating buttons.
    camera.aspect = w / (h - TOP);
    camera.setViewOffset(w, h - TOP, 0, -TOP, w, h);
    aim();
    invalidate();
  }
  function control({ turn = 0, zoom = 1, dx = 0, dz = 0 }) {
    view.turn = Math.max(-0.9, Math.min(0.9, view.turn + turn));
    view.zoom = Math.max(1, Math.min(2.6, view.zoom * zoom));
    const reach = view.zoom - 1;
    const side = Math.cos(facing); // drags follow the screen from either side
    view.panX = Math.max(-3 * reach, Math.min(3 * reach, view.panX + dx * side));
    view.panZ = Math.max(-4 * reach, Math.min(4 * reach, view.panZ + dz * side));
    aim();
    invalidate();
  }
  const reset = () => {
    Object.assign(view, { turn: 0, zoom: 1, panX: 0, panZ: 0 });
    aim();
    invalidate();
  };

  /** CSS pixel position of a tile, lifted by `up`. */
  function project(x, y, up = 0) {
    const v = top(x, y);
    v.y += up;
    v.project(camera);
    return [(v.x + 1) * size.w / 2, (1 - v.y) * size.h / 2];
  }
  /** CSS pixel position above a unit, following its miniature while it moves. */
  function screen(id, up) {
    const v = units.get(id).mesh.position.clone();
    v.y += up;
    v.project(camera);
    return [(v.x + 1) * size.w / 2, (1 - v.y) * size.h / 2];
  }
  const ray = new THREE.Raycaster();
  /** The tile under a canvas point; a highlighted tile close by wins, so fat fingers still hit it. */
  function pick(px, py, wanted = []) {
    ray.setFromCamera(new THREE.Vector2((px / size.w) * 2 - 1, 1 - (py / size.h) * 2), camera);
    let found = null;
    const meshes = [...units.values()].filter((e) => e.mesh.visible).map((e) => e.mesh);
    // Bodies are drawn bigger than the area that takes a tap, which stays as it was.
    const rescale = (k) => { for (const m of meshes) { m.scale.multiplyScalar(k); m.updateMatrixWorld(); } };
    rescale(BASE / BODY);
    const hit = ray.intersectObjects([...meshes, ground, props, flames].filter(Boolean), false)[0];
    rescale(BODY / BASE);
    if (hit) {
      const e = [...units.values()].find((v) => v.mesh === hit.object);
      if (e) found = { x: e.u.x, y: e.u.y };
      else {
        const x = Math.round(hit.point.x + (W - 1) / 2 - (hit.face?.normal.x || 0) * 0.02);
        const y = Math.round(hit.point.z + (H - 1) / 2 - (hit.face?.normal.z || 0) * 0.02);
        if (x >= 0 && y >= 0 && x < W && y < H) found = { x, y };
      }
    }
    if (wanted.length && !wanted.some((t) => found && t.x === found.x && t.y === found.y)) {
      let best = 26;
      for (const t of wanted) {
        const [sx, sy] = project(t.x, t.y, 0.2);
        const d = Math.hypot(sx - px, sy - py);
        if (d < best) {
          best = d;
          found = { x: t.x, y: t.y };
        }
      }
    }
    return found;
  }

  // ---------- drawing and animation ----------
  const tweens = new Set();
  let raf = 0;
  let dead = false;
  let after = null;
  function frame(now) {
    raf = 0;
    if (dead) return;
    for (const t of tweens) {
      t.start ??= now;
      const k = t.fast ? 1 : Math.min(1, (now - t.start) / t.ms);
      t.step(k);
      if (k === 1) {
        tweens.delete(t);
        t.done();
      }
    }
    placeShadows();
    renderer.render(scene, camera);
    after?.();
    if (tweens.size) invalidate();
  }
  function invalidate() {
    if (!raf && !dead) raf = requestAnimationFrame(frame);
  }
  const tween = (ms, step) => new Promise((done) => {
    if (ms <= 0 || dead) {
      step(1);
      invalidate();
      return done();
    }
    tweens.add({ ms, step, done });
    invalidate();
    return undefined;
  });
  const skip = () => { for (const t of tweens) t.fast = true; };

  /** Walks a unit along tiles; `hop` lifts it on the way. */
  async function walk(id, path, ms, hop = 0.18) {
    const e = units.get(id);
    for (const [x, y] of path) {
      const from = e.mesh.position.clone();
      const to = top(x, y);
      await tween(ms, (k) => {
        e.mesh.position.lerpVectors(from, to, k);
        e.mesh.position.y += Math.sin(k * Math.PI) * hop;
      });
      Object.assign(e.u, { x, y });
    }
  }
  async function lunge(id, x, y, ms) {
    const e = units.get(id);
    const from = e.mesh.position.clone();
    const to = top(x, y).sub(from).setY(0).clampLength(0, 0.35);
    await tween(ms, (k) => {
      e.mesh.position.copy(from).addScaledVector(to, Math.sin(k * Math.PI));
    });
  }
  async function shake(id, ms) {
    const e = units.get(id);
    const x = e.mesh.position.x;
    const look = e.mesh.material;
    await tween(ms, (k) => {
      e.mesh.position.x = x + Math.sin(k * 25) * 0.08 * (1 - k);
      e.mesh.material = k < 0.35 ? flash : look;
    });
  }
  async function sink(id, x, y, ms) {
    const e = units.get(id);
    const from = e.mesh.position.clone();
    const to = top(x, y).setY(-1.6);
    await tween(ms, (k) => {
      e.mesh.position.lerpVectors(from, to, k);
      e.mesh.rotation.z = k * 2;
      e.mesh.scale.setScalar(1 - k * 0.5);
    });
  }
  /** A glowing effect that flies or swells, then goes. */
  async function effect(geo, color, ms, move) {
    const material = new THREE.MeshBasicMaterial({ color, transparent: true });
    const mesh = new THREE.Mesh(geo, material);
    scene.add(mesh);
    await tween(ms, (k) => move(mesh, k, material));
    scene.remove(mesh);
    geo.dispose();
    material.dispose();
    invalidate();
  }
  const bolt = (from, to, color, ms) => {
    const a = top(...from).add(new THREE.Vector3(0, 0.6, 0));
    const b = top(...to).add(new THREE.Vector3(0, 0.45, 0));
    return effect(shape.gem(0.16), color, ms, (m, k) => {
      m.position.lerpVectors(a, b, k);
      m.position.y += Math.sin(k * Math.PI) * 0.5;
      m.rotation.set(k * 9, k * 7, 0);
    });
  };
  const burst = (x, y, color, radius, ms) => effect(shape.ball(1, 1), color, ms, (m, k, mat) => {
    m.position.copy(top(x, y)).y += 0.3;
    m.scale.setScalar(0.2 + radius * k);
    mat.opacity = 0.85 * (1 - k);
  });

  let look = null;
  let dimmed = false;
  /** The sky behind the board: lantern glow fading into the dark. */
  function backdrop() {
    if (look) canvas.style.background = `radial-gradient(ellipse 85% 55% at 50% 50%, ${dimmed ? look.sky : look.glow} 0%, ${look.sky} 62%, #05040a 100%)`;
  }

  return {
    renderer,
    units,
    canvas,
    setMap(list, colors, warn, collapse) {
      tiles = list;
      theme = look = colors;
      backdrop();
      buildGround();
      buildScenery();
      buildProps(warn, collapse);
      highlight();
    },
    setProps(list, warn, collapse) {
      const changed = list.some((t, i) => t.z !== tiles[i].z || t.k !== tiles[i].k);
      tiles = list;
      if (changed) buildGround();
      buildProps(warn, collapse);
      invalidate();
    },
    setDark(on) {
      sun.intensity = on ? 0.5 : 2.1;
      sky.intensity = on ? 0.9 : 1.7;
      stone.color.setScalar(on ? 0.4 : 1);
      dimmed = on;
      backdrop();
    },
    setUnits,
    addUnit,
    pose,
    highlight,
    pick,
    project,
    screen,
    resize,
    control,
    reset,
    skip,
    walk,
    lunge,
    shake,
    sink,
    bolt,
    burst,
    spray,
    wait: (ms) => tween(ms, () => {}),
    invalidate,
    onDraw(fn) { after = fn; },
    info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries }),
    dispose() {
      dead = true;
      cancelAnimationFrame(raf);
      for (const t of tweens) t.done();
      tweens.clear();
      for (const m of [ground, scenery, lamps, props, flames]) drop(m);
      for (const g of figures.values()) g.dispose();
      for (const t of [frameMap, softMap]) t.dispose();
      for (const m of [soft, marks, rings, bits]) {
        m.geometry.dispose();
        m.material.dispose();
        m.dispose();
      }
      for (const m of [solid, ghost, glow, flash, stone]) m.dispose();
      scene.clear();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
