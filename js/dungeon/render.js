// The 3D board and miniatures. It only draws what it is told: rules never live here.
// Draw calls stay low: one mesh for the ground, one for props, one per unit, one for highlights.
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
  const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#171533');
  scene.add(new THREE.HemisphereLight('#ffffff', '#5a5f8c', 1.7));
  const sun = new THREE.DirectionalLight('#fff1d6', 2.1);
  sun.position.set(-4, 8, 5);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 200);
  const solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const ghost = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, transparent: true, opacity: 0.4 });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true });

  // ---------- geometry ----------
  const shape = {
    box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
    cyl: (top, bottom, h, n = 8) => new THREE.CylinderGeometry(top, bottom, h, n),
    cone: (r, h, n = 7) => new THREE.ConeGeometry(r, h, n),
    ball: (r, detail = 0) => new THREE.IcosahedronGeometry(r, detail),
    gem: (r) => new THREE.OctahedronGeometry(r),
    ring: (r, t, arc) => new THREE.TorusGeometry(r, t, 5, 12, arc),
  };
  /** One geometry from [shape, colour, [x, y, z], [rx, ry, rz]?] parts. */
  function merge(parts) {
    const position = [];
    const normal = [];
    const color = [];
    const c = new THREE.Color();
    const m = new THREE.Matrix4();
    for (const [geo, hex, at, rot] of parts) {
      const g = geo.index ? geo.toNonIndexed() : geo;
      if (rot) m.makeRotationFromEuler(new THREE.Euler(...rot));
      else m.identity();
      g.applyMatrix4(m.setPosition(...at));
      position.push(...g.attributes.position.array);
      normal.push(...g.attributes.normal.array);
      c.set(hex);
      for (let i = 0; i < g.attributes.position.count; i++) color.push(c.r, c.g, c.b);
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
  const eyes = (y, z, gap, color = '#fff6b0', r = 0.035) => [[shape.ball(r), color, [-gap, y, z]], [shape.ball(r), color, [gap, y, z]]];
  const skin = '#e8b894';
  const FIGURES = {
    bulwark: (team) => [
      [shape.cyl(0.19, 0.22, 0.3), '#8f9bb3', [0, 0.27, 0]], [shape.box(0.46, 0.14, 0.26), team, [0, 0.44, 0]],
      [shape.ball(0.15, 1), skin, [0, 0.62, 0]], [shape.cyl(0.1, 0.17, 0.12), '#c5cddd', [0, 0.72, 0]], [shape.box(0.05, 0.14, 0.2), team, [0, 0.82, 0]],
      [shape.box(0.3, 0.36, 0.07), '#c5cddd', [-0.14, 0.36, 0.22]], [shape.box(0.2, 0.26, 0.04), team, [-0.14, 0.36, 0.265]],
      [shape.box(0.05, 0.46, 0.08), '#e8eefc', [0.3, 0.6, 0.08]], [shape.box(0.16, 0.05, 0.1), '#7a5230', [0.3, 0.37, 0.08]],
    ],
    prowler: (team) => [
      [shape.cone(0.2, 0.46), '#3f4a5c', [0, 0.35, 0]], [shape.ball(0.14, 1), skin, [0, 0.6, 0.02]],
      [shape.cone(0.18, 0.26), '#2c3444', [0, 0.76, -0.03], [-0.25, 0, 0]], [shape.box(0.24, 0.07, 0.24), team, [0, 0.49, 0]],
      [shape.box(0.3, 0.36, 0.04), team, [0, 0.36, -0.19], [0.25, 0, 0]],
      [shape.cone(0.045, 0.3, 4), '#e8eefc', [-0.26, 0.45, 0.1], [HALF * 0.7, 0, 0.3]], [shape.cone(0.045, 0.3, 4), '#e8eefc', [0.26, 0.45, 0.1], [HALF * 0.7, 0, -0.3]],
    ],
    sparkwright: (team) => [
      [shape.cone(0.27, 0.56), '#6d4aa8', [0, 0.4, 0]], [shape.cyl(0.13, 0.17, 0.08), team, [0, 0.46, 0]], [shape.ball(0.13, 1), skin, [0, 0.68, 0]],
      [shape.cyl(0.24, 0.24, 0.03, 10), '#4a2f7a', [0, 0.77, 0]], [shape.cone(0.14, 0.34), '#4a2f7a', [0, 0.95, -0.02], [-0.18, 0, 0]],
      [shape.cyl(0.025, 0.025, 0.8, 5), '#7a5230', [0.29, 0.5, 0.05]], [shape.gem(0.1), '#7ff3ff', [0.29, 0.97, 0.05]],
    ],
    lampkeeper: (team) => [
      [shape.cyl(0.14, 0.25, 0.46), '#efe3c4', [0, 0.35, 0]], [shape.box(0.1, 0.44, 0.04), team, [0, 0.34, 0.2], [-0.22, 0, 0]],
      [shape.ball(0.14, 1), skin, [0, 0.68, 0]], [shape.ring(0.17, 0.025), '#ffd75e', [0, 0.82, -0.04], [HALF * 0.8, 0, 0]],
      [shape.cyl(0.022, 0.022, 0.82, 5), '#7a5230', [-0.3, 0.51, 0.05]], [shape.box(0.15, 0.18, 0.15), '#ffcf4d', [-0.3, 0.98, 0.05]],
      [shape.cone(0.12, 0.1, 4), '#6b5030', [-0.3, 1.12, 0.05]], [shape.box(0.17, 0.03, 0.17), '#6b5030', [-0.3, 0.87, 0.05]],
    ],
    gnasher: () => [
      [shape.ball(0.24, 1), '#7fae4a', [0, 0.34, 0]], [shape.box(0.3, 0.09, 0.1), '#3b2030', [0, 0.27, 0.2]],
      ...[-0.1, 0, 0.1].map((x) => [shape.cone(0.035, 0.1, 4), '#fff', [x, 0.3, 0.25], [Math.PI, 0, 0]]),
      ...eyes(0.45, 0.19, 0.09), [shape.cone(0.06, 0.22, 4), '#5f8a35', [-0.2, 0.55, 0], [0, 0, 0.7]], [shape.cone(0.06, 0.22, 4), '#5f8a35', [0.2, 0.55, 0], [0, 0, -0.7]],
    ],
    slinger: () => [
      [shape.cyl(0.09, 0.16, 0.34), '#b58a4a', [0, 0.29, 0]], [shape.ball(0.16, 1), '#d9a95f', [0, 0.6, 0]], ...eyes(0.63, 0.14, 0.06, '#33202a'),
      [shape.cone(0.07, 0.3, 4), '#c4934c', [-0.19, 0.74, 0], [0, 0, 0.8]], [shape.cone(0.07, 0.3, 4), '#c4934c', [0.19, 0.74, 0], [0, 0, -0.8]],
      [shape.ring(0.13, 0.015), '#e9dcc0', [0.27, 0.56, 0], [0, HALF, 0]], [shape.ball(0.07), '#9aa0ac', [0.27, 0.69, 0]],
    ],
    brute: () => [
      [shape.box(0.52, 0.46, 0.34), '#a86b57', [0, 0.45, 0]], [shape.ball(0.14, 1), '#c48470', [0, 0.77, 0.06]], ...eyes(0.8, 0.18, 0.05),
      [shape.box(0.14, 0.42, 0.16), '#c48470', [-0.34, 0.4, 0.04]], [shape.box(0.14, 0.42, 0.16), '#c48470', [0.34, 0.4, 0.04]],
      [shape.cyl(0.12, 0.05, 0.5, 6), '#6e4b2a', [0.38, 0.5, 0.25], [0.9, 0, 0]], [shape.box(0.2, 0.16, 0.28), '#3f3648', [0, 0.16, 0]],
    ],
    imp: () => [
      [shape.ball(0.19, 1), '#e2562f', [0, 0.42, 0]], ...eyes(0.47, 0.17, 0.065),
      [shape.cone(0.05, 0.2, 5), '#ffd27a', [-0.1, 0.63, 0], [0, 0, 0.45]], [shape.cone(0.05, 0.2, 5), '#ffd27a', [0.1, 0.63, 0], [0, 0, -0.45]],
      [shape.box(0.3, 0.2, 0.02), '#8c2a2a', [-0.28, 0.52, -0.08], [0, 0.4, 0.5]], [shape.box(0.3, 0.2, 0.02), '#8c2a2a', [0.28, 0.52, -0.08], [0, -0.4, -0.5]],
      [shape.cone(0.09, 0.26, 5), '#ffb02e', [0, 0.18, -0.05], [Math.PI, 0, 0]],
    ],
    hexer: () => [
      [shape.cone(0.26, 0.62, 6), '#2f2650', [0, 0.43, 0]], [shape.ball(0.13, 1), '#17122b', [0, 0.72, 0.03]], ...eyes(0.73, 0.15, 0.045, '#d47bff'),
      [shape.cone(0.17, 0.24, 6), '#3d3168', [0, 0.87, -0.03], [-0.2, 0, 0]], [shape.ring(0.16, 0.028, Math.PI * 1.35), '#d47bff', [0.27, 0.82, 0.05], [0, 0, 1.9]],
      [shape.cyl(0.02, 0.02, 0.6, 5), '#5a4a3a', [0.27, 0.4, 0.05]],
    ],
    stalker: () => [
      [shape.box(0.24, 0.2, 0.52), '#59606e', [0, 0.36, -0.03]], [shape.box(0.22, 0.18, 0.22), '#6d7585', [0, 0.48, 0.3]],
      ...eyes(0.52, 0.42, 0.055, '#ff6a4a'), [shape.cone(0.045, 0.13, 4), '#444b58', [-0.08, 0.62, 0.28]], [shape.cone(0.045, 0.13, 4), '#444b58', [0.08, 0.62, 0.28]],
      ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => [shape.box(0.07, 0.24, 0.08), '#474e5b', [a * 0.12, 0.2, b * 0.2 - 0.03]]),
      [shape.cone(0.05, 0.42, 5), '#474e5b', [0, 0.52, -0.42], [-0.9, 0, 0]],
    ],
    warden: () => [
      [shape.cone(0.34, 0.74, 7), '#3b3346', [0, 0.49, 0]], [shape.ball(0.19, 1), '#ece5cf', [0, 0.95, 0.02]], ...eyes(0.97, 0.2, 0.065, '#5dfc9a', 0.045),
      [shape.box(0.16, 0.08, 0.12), '#d8cfb4', [0, 0.82, 0.1]], ...[-0.13, 0, 0.13].map((x) => [shape.cone(0.045, 0.18, 4), '#f2c14e', [x, 1.18, 0]]),
      [shape.box(0.56, 0.12, 0.26), '#d8cfb4', [0, 0.72, -0.02]],
      [shape.cyl(0.028, 0.028, 1.15, 5), '#5a4630', [0.39, 0.68, 0.05]], [shape.ring(0.26, 0.035, Math.PI * 0.75), '#dfe7f2', [0.17, 1.16, 0.05], [0, 0, 0.35]],
    ],
    kiln: () => [
      [shape.box(0.62, 0.52, 0.42), '#5d4a4a', [0, 0.52, 0]], [shape.box(0.24, 0.22, 0.04), '#ff9a2e', [0, 0.52, 0.22]],
      [shape.box(0.3, 0.22, 0.28), '#6f5959', [0, 0.9, 0]], ...eyes(0.92, 0.15, 0.07, '#ffd34d', 0.045),
      [shape.box(0.2, 0.56, 0.24), '#6f5959', [-0.44, 0.48, 0.03]], [shape.box(0.2, 0.56, 0.24), '#6f5959', [0.44, 0.48, 0.03]],
      [shape.box(0.24, 0.18, 0.28), '#3f3232', [-0.19, 0.17, 0]], [shape.box(0.24, 0.18, 0.28), '#3f3232', [0.19, 0.17, 0]],
      [shape.cyl(0.07, 0.1, 0.3, 6), '#3f3232', [-0.2, 0.92, -0.16]], [shape.cone(0.07, 0.2, 5), '#ffb02e', [-0.2, 1.17, -0.16]],
    ],
    tide: () => [
      [shape.ring(0.25, 0.11), '#2c7f8c', [0, 0.22, 0], [HALF, 0, 0]], [shape.ring(0.17, 0.1), '#35949f', [0, 0.38, -0.02], [HALF, 0, 0]],
      [shape.cyl(0.12, 0.17, 0.42, 7), '#3fa9b0', [0, 0.62, 0]], [shape.ball(0.19, 1), '#53c3c2', [0, 0.95, 0.04]], ...eyes(0.99, 0.21, 0.07, '#fff06a', 0.045),
      ...[[-0.18, 0.6], [0, 0], [0.18, -0.6]].map(([x, r]) => [shape.cone(0.06, 0.3, 4), '#e86aa0', [x, 1.2, -0.02], [0, 0, r]]),
      [shape.box(0.36, 0.06, 0.04), '#e86aa0', [-0.3, 0.72, 0], [0, 0, 0.5]], [shape.box(0.36, 0.06, 0.04), '#e86aa0', [0.3, 0.72, 0], [0, 0, -0.5]],
    ],
  };
  const BOSS = new Set(['warden', 'kiln', 'tide']);
  const figures = new Map(); // geometry cache
  /** Blue stands on a circle, red on a square, foes on a dark triangle-cut hexagon. */
  function figure(type, owner) {
    const key = `${type}|${owner}`;
    if (!figures.has(key)) {
      const foe = owner === null;
      const team = foe ? '#2a1f33' : TEAM[owner];
      const base = foe ? [[shape.cyl(0.4, 0.43, 0.09, 6), '#2a1f33', [0, 0.05, 0]], [shape.cyl(0.3, 0.3, 0.02, 6), '#7d5a8c', [0, 0.1, 0]]]
        : owner ? [[shape.box(0.72, 0.09, 0.72), team, [0, 0.05, 0]], [shape.box(0.52, 0.02, 0.52), '#ffd5da', [0, 0.1, 0]]]
          : [[shape.cyl(0.4, 0.43, 0.09, 20), team, [0, 0.05, 0]], [shape.cyl(0.3, 0.3, 0.02, 20), '#d5eaff', [0, 0.1, 0]]];
      const g = merge([...base, ...FIGURES[type](team)]);
      const k = BOSS.has(type) ? 1.3 : 1.12;
      g.scale(k, k, k);
      figures.set(key, g);
    }
    return figures.get(key);
  }

  // ---------- map ----------
  let tiles = [];
  let theme = null;
  let ground = null;
  let props = null;
  let flames = null;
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

  function buildGround() {
    drop(ground);
    const parts = [[shape.box(W + 0.5, 0.3, H + 0.5), shade(theme.wall, 0.45), [0, -0.86, 0]]];
    tiles.forEach((t, i) => {
      const [x, z] = world(i % W, Math.floor(i / W));
      const odd = (i + Math.floor(i / W)) % 2;
      if (t.k === 'pit') {
        parts.push([shape.box(1, 0.02, 1), '#05040a', [x, -0.69, z]]);
        for (const [dx, dz, w, d] of [[0, -0.47, 1, 0.06], [-0.47, 0, 0.06, 1]]) parts.push([shape.box(w, 0.5, d), shade(theme.wall, 0.6), [x + dx, -0.25, z + dz]]);
        return;
      }
      const high = t.k === 'wall' ? 0.78 : t.z * STEP;
      const color = t.k === 'wall' ? theme.wall : theme.floor[t.z];
      parts.push([shape.box(0.98, high + 0.7, 0.98), shade(color, odd ? 0.9 : 1), [x, (high - 0.7) / 2, z]]);
      if (t.k === 'wall') parts.push([shape.box(0.8, 0.14, 0.8), shade(theme.wall, 1.35), [x, high + 0.06, z]]);
      else if (t.z) parts.push([shape.box(0.99, 0.06, 0.99), shade(color, 1.22), [x, high - 0.05, z]], [shape.box(0.86, 0.01, 0.86), shade(color, odd ? 0.94 : 1.04), [x, high, z]]);
    });
    ground = show(new THREE.Mesh(merge(parts), solid));
  }

  /** Water, oil, fire and everything standing on the floor. */
  function buildProps(warn = [], collapse = 0) {
    drop(props);
    drop(flames);
    const parts = [];
    const bright = [];
    tiles.forEach((t, i) => {
      const x = i % W;
      const y = Math.floor(i / W);
      const [wx, wz] = world(x, y);
      const h = t.z * STEP;
      const at = (dx, dy, dz) => [wx + dx, h + dy, wz + dz];
      if (t.k !== 'floor') return;
      if (t.s === 'water') {
        parts.push([shape.box(0.94, 0.03, 0.94), theme.water, at(0, 0.012, 0)], [shape.box(0.4, 0.012, 0.05), '#d8f6ff', at(-0.14, 0.033, -0.18)], [shape.box(0.3, 0.012, 0.05), '#d8f6ff', at(0.18, 0.033, 0.2)]);
      }
      if (t.s === 'oil') {
        parts.push([shape.cyl(0.42, 0.42, 0.025, 7), '#141019', at(0, 0.012, 0)], [shape.cyl(0.14, 0.14, 0.02, 6), '#6b4d8c', at(0.1, 0.025, -0.08)], [shape.cyl(0.08, 0.08, 0.02, 6), '#3f7a70', at(-0.18, 0.025, 0.15)]);
      }
      if (t.s === 'fire') {
        bright.push([shape.cyl(0.43, 0.43, 0.02, 7), '#a8321c', at(0, 0.012, 0)]);
        for (const [dx, dz, s] of [[-0.22, -0.18, 1], [0.2, -0.05, 1.3], [-0.05, 0.22, 0.85], [0.25, 0.26, 0.7]]) {
          bright.push([shape.cone(0.11 * s, 0.34 * s, 5), '#ff7a1f', at(dx, 0.17 * s, dz)], [shape.cone(0.055 * s, 0.2 * s, 4), '#ffe36b', at(dx, 0.12 * s, dz + 0.05)]);
        }
      }
      if (warn.includes(i)) bright.push([shape.ring(0.32, 0.035), '#ffb02e', at(0, 0.04, 0), [HALF, 0, 0]], [shape.cone(0.08, 0.18, 4), '#ff7a1f', at(0, 0.1, 0)]);
      if (Math.min(x, y, W - 1 - x, H - 1 - y) < collapse) {
        bright.push([shape.box(0.9, 0.012, 0.07), '#ff3b30', at(0, 0.02, -0.25), [0, 0.6, 0]], [shape.box(0.7, 0.012, 0.07), '#ff3b30', at(0.05, 0.02, 0.15), [0, -0.5, 0]]);
      }
      if (t.o === 'crate') {
        parts.push([shape.box(0.66, 0.5, 0.66), '#b07a3c', at(0, 0.25, 0)], [shape.box(0.7, 0.09, 0.7), '#7a5026', at(0, 0.48, 0)], [shape.box(0.09, 0.5, 0.7), '#7a5026', at(0, 0.25, 0)]);
      }
      if (t.o === 'barrel') {
        parts.push([shape.cyl(0.29, 0.29, 0.6, 9), '#c0392b', at(0, 0.3, 0)], [shape.cyl(0.31, 0.31, 0.07, 9), '#3a2a2a', at(0, 0.14, 0)], [shape.cyl(0.31, 0.31, 0.07, 9), '#3a2a2a', at(0, 0.46, 0)]);
        bright.push([shape.cone(0.1, 0.17, 3), '#ffe36b', at(0, 0.7, 0)]);
      }
      if (t.o === 'rock') parts.push([shape.ball(0.36), '#8d8a99', at(0.02, 0.2, 0)], [shape.ball(0.2), '#a7a4b2', at(-0.22, 0.13, 0.18)]);
      if (t.o === 'spring') {
        parts.push([shape.ring(0.34, 0.07), '#c9c4d8', at(0, 0.05, 0), [HALF, 0, 0]]);
        bright.push([shape.cyl(0.3, 0.3, 0.03, 10), '#4dffb0', at(0, 0.03, 0)], [shape.gem(0.1), '#d9fff0', at(0, 0.3, 0)]);
      }
      if (t.o === 'shrine') {
        parts.push([shape.box(0.7, 0.22, 0.7), '#d9d3c3', at(0, 0.11, 0)], [shape.cyl(0.12, 0.18, 0.55, 6), '#d9d3c3', at(0, 0.48, 0)]);
        bright.push([shape.gem(0.22), '#ffd75e', at(0, 1, 0)]);
        for (let n = 0; n < t.hp; n++) bright.push([shape.ball(0.055), '#ffd75e', at(-0.24 + n * 0.16, 0.26, 0.34)]);
      }
    });
    props = parts.length ? show(new THREE.Mesh(merge(parts), solid)) : null;
    flames = bright.length ? show(new THREE.Mesh(merge(bright), glow)) : null;
  }

  // ---------- highlights ----------
  const MAX_MARKS = 260;
  const marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-HALF),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.62, depthWrite: false }), MAX_MARKS);
  const ringGeo = new THREE.RingGeometry(0.4, 0.52, 24).rotateX(-HALF);
  const rings = new THREE.InstancedMesh(ringGeo, new THREE.MeshBasicMaterial({ depthWrite: false, transparent: true }), 24);
  marks.count = rings.count = 0;
  marks.frustumCulled = rings.frustumCulled = false;
  scene.add(marks, rings);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  function place(mesh, n, x, y, size, color, lift) {
    const p = top(x, y);
    dummy.position.set(p.x, p.y + lift, p.z);
    dummy.scale.set(size, 1, size);
    dummy.updateMatrix();
    mesh.setMatrixAt(n, dummy.matrix);
    mesh.setColorAt(n, tint.set(color));
  }
  /** fills: [{x, y, color, size?}], circles: [{x, y, color, size?}]. */
  function highlight(fills = [], circles = []) {
    marks.count = Math.min(MAX_MARKS, fills.length);
    fills.slice(0, MAX_MARKS).forEach((m, i) => place(marks, i, m.x, m.y, m.size || 0.9, m.color, tiles[m.y * W + m.x]?.s ? 0.06 : 0.025));
    rings.count = Math.min(24, circles.length);
    circles.slice(0, 24).forEach((m, i) => place(rings, i, m.x, m.y, m.size || 1, m.color, 0.075));
    for (const mesh of [marks, rings]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    invalidate();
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
    const hit = ray.intersectObjects([...meshes, ground, props, flames].filter(Boolean), false)[0];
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
    await tween(ms, (k) => { e.mesh.position.x = x + Math.sin(k * 25) * 0.08 * (1 - k); });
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

  return {
    renderer,
    units,
    canvas,
    setMap(list, look, warn, collapse) {
      tiles = list;
      theme = look;
      scene.background.set(look.sky);
      buildGround();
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
      scene.children[0].intensity = on ? 0.9 : 1.7;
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
    wait: (ms) => tween(ms, () => {}),
    invalidate,
    onDraw(fn) { after = fn; },
    info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries }),
    dispose() {
      dead = true;
      cancelAnimationFrame(raf);
      for (const t of tweens) t.done();
      tweens.clear();
      for (const m of [ground, props, flames]) drop(m);
      for (const g of figures.values()) g.dispose();
      for (const m of [marks, rings]) {
        m.geometry.dispose();
        m.material.dispose();
        m.dispose();
      }
      for (const m of [solid, ghost, glow]) m.dispose();
      scene.clear();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
