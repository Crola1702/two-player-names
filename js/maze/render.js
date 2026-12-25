// The 3D view: a night hedge maze. Walls, posts and floor are one mesh each. No shadow maps.
import { blob } from '../games/three-view.js';
import { CELL, centre, edgeAt, EDGES, EXIT, footprints, HALF, N, PLAY, PRINT_LIFE, PRINTS, EXPLORER, WALL } from './sim.js';

export const COLORS = [0x3b9dff, 0xff4d5e];
const NIGHT = 0x0a1220;
const TALL = 2.3;
const EYE = [1.25, 1.7]; // explorer, beast

/** Coloured and textured boxes merged into one geometry. `shade` darkens the sides, so shapes read. */
function builder(THREE) {
  const position = [];
  const color = [];
  const uv = [];
  const c = new THREE.Color();
  const quad = (p, hex, k, w, h) => {
    c.set(hex);
    const at = [[0, 0], [w, 0], [w, h], [0, h]];
    for (const n of [0, 1, 2, 0, 2, 3]) {
      position.push(...p[n]);
      color.push(c.r * k, c.g * k, c.b * k);
      uv.push(...at[n]);
    }
  };
  /** Centre, size, colour, turn about y. No bottom face. */
  const box = (x, y, z, w, h, d, hex, yaw = 0) => {
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const at = (i, j, k) => {
      const px = (i * w) / 2;
      const pz = (k * d) / 2;
      return [x + px * cos + pz * sin, y + (j * h) / 2, z - px * sin + pz * cos];
    };
    quad([at(-1, 1, 1), at(1, 1, 1), at(1, 1, -1), at(-1, 1, -1)], hex, 1.15, w, d);
    quad([at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1)], hex, 0.9, w, h);
    quad([at(1, -1, -1), at(-1, -1, -1), at(-1, 1, -1), at(1, 1, -1)], hex, 0.9, w, h);
    quad([at(1, -1, 1), at(1, -1, -1), at(1, 1, -1), at(1, 1, 1)], hex, 0.65, d, h);
    quad([at(-1, -1, -1), at(-1, -1, 1), at(-1, 1, 1), at(-1, 1, -1)], hex, 0.65, d, h);
  };
  const geometry = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  };
  return { box, geometry };
}

/** A small square picture made in code. */
function picture(THREE, size, paint, repeat) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  paint(canvas.getContext('2d'), size);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  if (repeat) map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}
function speckle(base, tones, r, n) {
  return (c, size) => {
    c.fillStyle = base;
    c.fillRect(0, 0, size, size);
    let seed = 5;
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) {
      c.fillStyle = tones[i % tones.length];
      c.beginPath();
      c.ellipse(next() * size, next() * size, r, r * 0.6, next() * 3, 0, 7);
      c.fill();
    }
  };
}
const halo = (c, size) => {
  const fade = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  fade.addColorStop(0, '#fff');
  fade.addColorStop(0.35, '#ffffff70');
  fade.addColorStop(1, '#fff0');
  c.fillStyle = fade;
  c.fillRect(0, 0, size, size);
};
/** White number on the player's colour: a circle for 1, a square for 2. */
const badge = (side) => (c) => {
  c.fillStyle = `#${COLORS[side].toString(16)}`;
  c.strokeStyle = '#fff';
  c.lineWidth = 6;
  c.beginPath();
  if (side) c.rect(5, 5, 54, 54);
  else c.arc(32, 32, 28, 0, Math.PI * 2);
  c.fill();
  c.stroke();
  c.fillStyle = '#fff';
  c.font = '900 40px system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(String(side + 1), 32, 35);
};

/** Hedges with a stone post wherever they meet, and ruined pillars here and there. */
function hedges(THREE, maze) {
  const leaves = builder(THREE);
  const stones = builder(THREE);
  const posts = new Set();
  for (let e = 0; e < EDGES; e++) {
    if (!maze.walls[e]) continue;
    const { x, z, across } = edgeAt(e);
    const tall = TALL - ((e * 7) % 3) * 0.12;
    leaves.box(x, tall / 2, z, across ? CELL - WALL : WALL, tall, across ? WALL : CELL - WALL, (e * 5) % 4 ? 0x5fae6a : 0x78a85c);
    for (const s of [-1, 1]) posts.add(`${x + (across ? (s * CELL) / 2 : 0)},${z + (across ? 0 : (s * CELL) / 2)}`);
  }
  let i = 0;
  for (const key of posts) {
    const [x, z] = key.split(',').map(Number);
    const tall = TALL + ((i++ * 5) % 4 ? 0.05 : 0.5);
    stones.box(x, tall / 2, z, WALL + 0.04, tall, WALL + 0.04, 0x80848c);
  }
  return [leaves.geometry(), stones.geometry()];
}

/** The beast: a round woolly body, horns, a big jaw and two large eyes. */
function beast(THREE) {
  const b = builder(THREE);
  const fur = 0x8a5fb8;
  for (const x of [-0.3, 0.3]) b.box(x, 0.28, 0.05, 0.3, 0.56, 0.36, 0x54386f);
  b.box(0, 0.98, 0.05, 1.05, 0.9, 0.8, fur);
  b.box(0, 1.55, -0.12, 0.82, 0.6, 0.66, fur);
  b.box(0, 1.34, -0.48, 0.56, 0.22, 0.2, 0xd8b8ee); // muzzle
  for (const x of [-0.16, 0, 0.16]) b.box(x, 1.2, -0.56, 0.08, 0.1, 0.05, 0xffffff); // blunt teeth
  for (const s of [-1, 1]) {
    b.box(s * 0.36, 1.98, -0.05, 0.18, 0.3, 0.18, 0xf0dca8, s * 0.4);
    b.box(s * 0.46, 2.18, -0.05, 0.12, 0.18, 0.12, 0xf0dca8, s * 0.4);
    b.box(s * 0.66, 0.9, -0.08, 0.26, 0.8, 0.32, fur);
    b.box(s * 0.68, 0.45, -0.14, 0.34, 0.2, 0.4, 0x54386f);
    b.box(s * 0.3, 1.4, 0.42, 0.3, 0.3, 0.3, 0x6f4b98);
  }
  const eyes = builder(THREE);
  for (const s of [-1, 1]) eyes.box(s * 0.2, 1.68, -0.46, 0.2, 0.18, 0.04, 0xfff27a);
  for (const s of [-1, 1]) eyes.box(s * 0.18, 1.67, -0.49, 0.07, 0.09, 0.02, 0x201030);
  return [b.geometry(), eyes.geometry()];
}

/** The explorer: hooded cape and a lantern held out. */
function walker(THREE) {
  const b = builder(THREE);
  for (const x of [-0.13, 0.13]) b.box(x, 0.22, 0, 0.18, 0.44, 0.22, 0x3a3a52);
  b.box(0, 0.74, 0, 0.6, 0.64, 0.42, 0xc7a15a);
  b.box(0, 1.24, 0, 0.4, 0.38, 0.38, 0xf0c9a0);
  b.box(0, 1.47, 0.04, 0.5, 0.18, 0.48, 0x8a6a3a);
  b.box(0, 1.2, 0.2, 0.46, 0.4, 0.14, 0x8a6a3a);
  b.box(0.42, 0.82, -0.22, 0.1, 0.12, 0.42, 0xc7a15a);
  const lamp = builder(THREE);
  lamp.box(0.42, 0.66, -0.46, 0.18, 0.22, 0.18, 0xffd978);
  return [b.geometry(), lamp.geometry()];
}

/** A tangle of thorny roots across one passage. */
function roots(THREE) {
  const b = builder(THREE);
  const wide = CELL - WALL;
  for (let i = 0; i < 7; i++) {
    const x = -wide / 2 + (i + 0.5) * (wide / 7);
    b.box(x, 0.75 + (i % 3) * 0.12, ((i % 2) - 0.5) * 0.14, 0.14, 1.5 + (i % 3) * 0.24, 0.14, i % 2 ? 0xb06a3c : 0x8a4a30);
    b.box(x + 0.12, 0.5 + (i % 4) * 0.3, 0, 0.32, 0.08, 0.08, 0xd89a58, 0.6);
  }
  for (const y of [0.45, 1.15]) b.box(0, y, 0, wide, 0.13, 0.13, 0x9a5a34);
  return b.geometry();
}

export function createView(THREE, { mine, calm }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(NIGHT);
  scene.fog = new THREE.Fog(NIGHT, 2, 14);
  const moon = new THREE.DirectionalLight(0xbfd0ff, 1.3);
  moon.position.set(-4, 10, 3);
  scene.add(new THREE.HemisphereLight(0xaebfff, 0x4a3a28, 1.9), moon);
  const camera = new THREE.PerspectiveCamera(62, 2, 0.1, 60);
  camera.rotation.order = 'YXZ';

  const leafMap = picture(THREE, 64, speckle('#9ab89a', ['#cfe6c4', '#5a7a60', '#b0d0a8', '#40604c'], 6, 110), true);
  const stoneMap = picture(THREE, 64, speckle('#c4c4cc', ['#d4d4dc', '#acacb6', '#bcbcc6'], 4, 70), true);
  const paths = picture(THREE, 64, speckle('#8a7a68', ['#a8967c', '#665a4c', '#94846c', '#706052'], 4, 80), true);
  paths.repeat.set(N * 2, N * 2);
  const lit = (map) => new THREE.MeshLambertMaterial({ vertexColors: true, map });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ map: paths, color: 0x9a94a0 }));
  scene.add(floor);

  const glowMap = picture(THREE, 64, halo);
  const glowing = (color, extra) => new THREE.MeshBasicMaterial({ color, map: glowMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...extra });
  const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const sprite = (color, size, opacity = 1) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity }));
    s.scale.setScalar(size);
    return s;
  };

  // Stars, so that looking up is not a flat colour.
  const sky = new Float32Array(120 * 3);
  for (let i = 0; i < 120; i++) sky.set([Math.cos(i * 2.4) * 30, 7 + ((i * 7) % 23), Math.sin(i * 2.4) * 30], i * 3);
  const stars = new THREE.BufferGeometry();
  stars.setAttribute('position', new THREE.BufferAttribute(sky, 3));
  scene.add(new THREE.Points(stars, new THREE.PointsMaterial({ color: 0x9fb4e8, size: 0.22, fog: false })));

  // Relics: a gold gem over a small plinth, with a glow that shows round corners' ends.
  const gem = new THREE.OctahedronGeometry(0.17);
  const gold = new THREE.MeshBasicMaterial({ color: 0xffd45c });
  const relics = Array.from({ length: 4 }, () => {
    const group = new THREE.Group();
    const stone = new THREE.Mesh(gem, gold);
    stone.position.y = 0.6;
    const shine = sprite(0xffb53a, 1.5, 0.8);
    shine.position.y = 0.6;
    group.add(stone, shine);
    scene.add(group);
    return { group, stone };
  });

  // The gate in the north wall.
  const door = centre(EXIT);
  const frame = builder(THREE);
  for (const x of [-1.05, 1.05]) frame.box(door.x + x, 1.4, -HALF + 0.35, 0.34, 2.8, 0.34, 0xc4ccdf);
  frame.box(door.x, 2.9, -HALF + 0.35, 2.6, 0.3, 0.4, 0xc4ccdf);
  const bars = builder(THREE);
  for (let i = -3; i <= 3; i++) bars.box(door.x + i * 0.26, 1.2, -HALF + 0.33, 0.07, 2.4, 0.07, 0x8890a8);
  const gate = new THREE.Mesh(bars.geometry(), lit(stoneMap));
  const way = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3), glowing(0x7dffb0));
  way.position.set(door.x, 1.3, -HALF + 0.3);
  scene.add(new THREE.Mesh(frame.geometry(), lit(stoneMap)), gate, way);

  const other = 1 - mine;
  const plain = new THREE.MeshLambertMaterial({ vertexColors: true });
  const shine = new THREE.MeshBasicMaterial({ vertexColors: true });
  const figure = (parts) => {
    const group = new THREE.Group();
    group.add(new THREE.Mesh(parts[0], plain), new THREE.Mesh(parts[1], shine));
    group.visible = false;
    scene.add(group);
    return group;
  };
  const figures = [null, figure(walker(THREE)), figure(beast(THREE))]; // by role
  // A little moonlight of its own, so the other stands out from the hedge.
  plain.emissive.set(0x241c30);
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: picture(THREE, 64, badge(other)), depthTest: false }));
  tag.scale.setScalar(0.42);
  const shadow = blob(THREE, 0.7, 0.5);
  const dizzy = sprite(0xfff2b0, 1.4);
  scene.add(tag, shadow, dizzy);

  const lamp = new THREE.Mesh(flat, glowing(0xffa648, { opacity: 0.35 }));
  lamp.scale.setScalar(4.2);
  scene.add(lamp);

  // Footprints: a pair of little ovals each, dimmed as they age.
  const foot = new THREE.PlaneGeometry(0.85, 0.85).rotateX(-Math.PI / 2);
  const footMap = picture(THREE, 64, (c) => {
    c.fillStyle = '#fff';
    for (const [x, y] of [[20, 40], [44, 22]]) {
      c.beginPath();
      c.ellipse(x, y, 8, 13, 0, 0, 7);
      c.fill();
    }
  });
  const prints = new THREE.InstancedMesh(foot, new THREE.MeshBasicMaterial({ map: footMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), PRINTS);
  prints.frustumCulled = false;
  const o = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < PRINTS; i++) prints.setColorAt(i, tint.set(0));
  prints.count = 0;
  scene.add(prints);

  const tangle = new THREE.Mesh(roots(THREE), plain);
  tangle.visible = false;
  scene.add(tangle);

  const burst = sprite(0xfff0c0, 1, 0);
  scene.add(burst);
  let built = false;
  /** The maze comes with the first frame. */
  const build = (maze) => {
    built = true;
    const [leaves, stones] = hedges(THREE, maze);
    scene.add(new THREE.Mesh(leaves, lit(leafMap)), new THREE.Mesh(stones, lit(stoneMap)));
    maze.relics.forEach((c, i) => relics[i].group.position.set(centre(c).x, 0, centre(c).z));
  };
  let flare = 0;
  let grown = 0;
  let edge = 0;
  let time = 0;
  let walk = 0;
  let role = 0;
  const was = { x: 0, z: 0 };

  return {
    scene,
    camera,
    /** A flare goes off where the explorer stands. */
    flare(x, z) {
      burst.position.set(x, 1.2, z);
      flare = 1;
    },
    draw(state, poses, dt) {
      if (!built) build(state.maze);
      time += dt;
      const me = state.bodies[mine];
      const them = state.bodies[other];
      if (role !== me.role) {
        role = me.role;
        const exploring = role === EXPLORER;
        camera.fov = exploring ? 62 : 70;
        camera.updateProjectionMatrix();
        scene.fog.near = exploring ? 2 : 4;
        scene.fog.far = exploring ? 14 : 19;
      }
      const at = poses[mine];
      const exploring = role === EXPLORER;
      if (state.phase === PLAY && !calm) walk += Math.min(0.2, Math.hypot(at.x - was.x, at.z - was.z));
      was.x = at.x;
      was.z = at.z;
      camera.position.set(at.x, EYE[exploring ? 0 : 1] + (calm ? 0 : Math.sin(walk * 3.4) * 0.025), at.z);
      camera.rotation.set(exploring ? -0.04 : -0.12, at.yaw, 0);

      lamp.visible = exploring || them.vis === 1;
      const holder = exploring ? at : poses[other];
      lamp.position.set(holder.x, 0.03, holder.z);

      // The other one: only while this phone's player can see it.
      const seen = them.vis === 1;
      const p = poses[other];
      for (let r = 1; r < figures.length; r++) figures[r].visible = seen && them.role === r;
      tag.visible = shadow.visible = seen;
      dizzy.visible = seen && them.stun > 0 && state.phase === PLAY && them.role !== EXPLORER;
      if (seen) {
        const f = figures[them.role];
        f.position.set(p.x, calm ? 0 : Math.abs(Math.sin(time * 5)) * 0.04, p.z);
        f.rotation.y = p.yaw;
        tag.position.set(p.x, them.role === EXPLORER ? 1.85 : 2.55, p.z);
        shadow.position.set(p.x, 0.04, p.z);
        dizzy.position.set(p.x, 2.2, p.z);
      }

      relics.forEach((r, i) => {
        r.group.visible = !(state.got & (1 << i));
        r.stone.rotation.y = time * 1.6 + i;
      });
      const open = state.got === 15;
      gate.visible = !open;
      way.visible = open;

      let n = 0;
      // footprints() is the same filter the guest's message goes through: the host draws no more.
      for (const [x, z, yaw, age] of exploring ? [] : footprints(state)) {
        const left = Math.max(0, 1 - age / PRINT_LIFE);
        o.position.set(x, 0.05, z);
        o.rotation.set(0, yaw, 0);
        o.updateMatrix();
        prints.setMatrixAt(n, o.matrix);
        prints.setColorAt(n++, tint.set(0x8fffe4).multiplyScalar(0.15 + left * 0.85));
      }
      prints.count = n;
      prints.visible = n > 0;
      prints.instanceMatrix.needsUpdate = true;
      prints.instanceColor.needsUpdate = true;

      const root = exploring ? me.wall : state.root;
      if (root !== edge) {
        edge = root;
        grown = 0;
        if (edge) {
          const e = edgeAt(edge - 1);
          tangle.position.set(e.x, 0, e.z);
          tangle.rotation.y = e.across ? 0 : Math.PI / 2;
        }
      }
      tangle.visible = edge > 0;
      grown = Math.min(1, grown + dt * 3);
      tangle.scale.y = calm ? 1 : grown;

      flare = Math.max(0, flare - dt * 1.4);
      burst.visible = flare > 0;
      burst.material.opacity = flare * (calm ? 0.35 : 0.65);
      burst.scale.setScalar(calm ? 3 : 2 + (1 - flare) * 6);
    },
  };
}
