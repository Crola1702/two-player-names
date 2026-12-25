import { clamp, COLORS, NAMES, text, W } from '../engine.js';
import { blob, createView, mat } from './three-view.js';

export const START_LEVELS = 10;
export const TURN = 30;
export const TURN_CAP = 40;
export const SAFE_SPEED = 0.7; // share of the block per second that never shakes the tower
export const GRIPS = [0.4, 1, 1.7];
const GRIP_NAMES = { 0.4: 'LOOSE', 1: 'SNUG', 1.7: 'TIGHT' };

// ---------- stability ----------
/** Level i holds 3 slots across x (even levels) or z (odd levels). A block is null or { grip }. */
export function createTower(random = Math.random) {
  return {
    levels: Array.from({ length: START_LEVELS }, () => [0, 1, 2].map(() => ({ grip: GRIPS[Math.floor(random() * 3)] }))),
    lean: [0, 0], // permanent shift of the weight from rough pulls, x and z
    wobble: 0,
  };
}
export const axisOf = (i) => i % 2; // 0: slots lie across x, 1: across z
const count = (level) => level.filter(Boolean).length;

/**
 * Smallest distance, in block widths, from the weight above a level to the edge of what holds it.
 * Zero or less means the tower falls there. skip = [level, slot] pretends that block is gone.
 */
export function stability(t, skip) {
  const has = (i, k) => t.levels[i][k] && !(skip && skip[0] === i && skip[1] === k);
  let worst = { margin: Infinity, level: 0, side: 1 };
  let n = 0;
  let height = 0;
  const sum = [0, 0];
  for (let i = t.levels.length - 1; i > 0; i--) {
    for (let k = 0; k < 3; k++) {
      if (!has(i, k)) continue;
      n++;
      height += i;
      sum[axisOf(i)] += k - 1;
    }
    if (!n) continue;
    const below = i - 1;
    const a = axisOf(below);
    const slots = [0, 1, 2].filter((k) => has(below, k));
    const com = sum[a] / n + (t.lean[a] * (height / n - below)) / START_LEVELS;
    const low = slots.length ? com - (slots[0] - 1.5) : -1;
    const high = slots.length ? slots.at(-1) - 0.5 - com : -1;
    const margin = Math.min(low, high);
    if (margin < worst.margin) worst = { margin, level: below, side: low < high ? -1 : 1 };
  }
  return worst;
}

/** The highest finished level and anything above it may not be touched. */
export function canPull(t, i, k) {
  const open = count(t.levels.at(-1)) < 3 ? 1 : 0;
  return i >= 0 && i < t.levels.length - 1 - open && !!t.levels[i][k];
}
export function topSlots(t) {
  const top = t.levels.at(-1);
  if (count(top) === 3) return { level: t.levels.length, free: [0, 1, 2] };
  return { level: t.levels.length - 1, free: [0, 1, 2].filter((k) => !top[k]) };
}
export function place(t, block, k) {
  const { level } = topSlots(t);
  if (level === t.levels.length) t.levels.push([null, null, null]);
  t.levels[level][k] = block;
}

/**
 * One finger movement of a pull: hold.p goes from 0 to 1 and dt is the time the movement took.
 * Pulling faster than SAFE_SPEED or sideways shakes the tower, more for a tight block.
 * Returns true if the tower falls.
 */
export function pullStep(t, hold, target, side, dt) {
  const block = t.levels[hold.i][hold.k];
  const p = clamp(target, 0, 1);
  const moved = Math.abs(p - hold.p);
  t.wobble += block.grip * (Math.max(0, moved - SAFE_SPEED * dt) * 1.1 + Math.abs(side - hold.side) * 0.3);
  hold.p = p;
  hold.side = side;
  hold.peak = Math.max(hold.peak, t.wobble);
  if (p <= 0.1) return false;
  const { margin } = stability(t, [hold.i, hold.k]);
  // The block still carries weight for the first half of the way out.
  return (p >= 0.5 && margin <= 1e-6) || t.wobble >= Math.max(margin, p >= 0.5 ? 0 : stability(t).margin);
}
export const newHold = (i, k, dir) => ({ i, k, dir, p: 0, side: 0, peak: 0 });

/** Removes a fully pulled block and keeps a little lean from a rough pull. */
export function extract(t, hold) {
  const block = t.levels[hold.i][hold.k];
  t.levels[hold.i][hold.k] = null;
  t.lean[1 - axisOf(hold.i)] += hold.dir * hold.peak * 0.25;
  return block;
}

/** Every pull that leaves the tower standing, safest first (then loosest, then lowest). */
export function safePulls(t) {
  const all = [];
  t.levels.forEach((level, i) => level.forEach((b, k) => {
    if (!canPull(t, i, k)) return;
    const { margin } = stability(t, [i, k]);
    if (margin > t.wobble + 0.05) all.push({ i, k, margin, grip: b.grip });
  }));
  return all.sort((a, b) => b.margin - a.margin || a.grip - b.grip || a.i - b.i);
}
export function bestSlot(t, block) {
  return topSlots(t).free
    .map((k) => {
      const copy = { ...t, levels: t.levels.map((l) => [...l]) };
      place(copy, block, k);
      return { k, margin: stability(copy).margin };
    })
    .sort((a, b) => b.margin - a.margin || Math.abs(a.k - 1) - Math.abs(b.k - 1))[0].k;
}

// ---------- rendering ----------
const BH = 0.6;
/** Centre of a slot, and the size of the block there. */
const spot = (i, k) => (axisOf(i) ? [0, i * BH + BH / 2, k - 1] : [k - 1, i * BH + BH / 2, 0]);
const size = (i) => (axisOf(i) ? [2.96, BH - 0.05, 0.9] : [0.9, BH - 0.05, 2.96]);
const WOOD = ['#e8b877', '#d99f5c', '#f1c98d'];

/** A block with darker end grain and a shade towards its underside, so that stacked blocks separate. */
function blockGeometry(THREE, axis) {
  const g = new THREE.BoxGeometry(...size(axis));
  const { position, normal } = g.attributes;
  const color = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const end = Math.abs(axis ? normal.getX(i) : normal.getZ(i)) > 0.5;
    color.fill((end ? 0.72 : 1) * (position.getY(i) < 0 ? 0.68 : 1), i * 3, i * 3 + 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  return g;
}

const scene3d = (get) => createView((THREE, scene, camera) => {
  const world = new THREE.Group();
  scene.add(world);
  // A round table: rim, green cloth and the shade of the tower on it.
  for (const [radius, depth, y, color] of [[4.4, 0.3, -0.17, '#6b4128'], [4.05, 0.3, -0.16, '#2c5c4c']]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, depth, 32), mat(THREE, color));
    m.position.y = y;
    scene.add(m);
  }
  const shade = blob(THREE, 2.9, 0.55);
  shade.position.y = 0.002;
  scene.add(shade);
  const geo = [blockGeometry(THREE, 0), blockGeometry(THREE, 1)];
  const edges = geo.map((g) => new THREE.EdgesGeometry(g));
  // One object draws the outline of every block: one draw call in place of thirty.
  const corners = edges.map((e) => e.attributes.position.array);
  const outline = new THREE.BufferGeometry();
  const lines = new THREE.BufferAttribute(new Float32Array(START_LEVELS * 3 * corners[0].length), 3);
  outline.setAttribute('position', lines.setUsage(THREE.DynamicDrawUsage));
  const wire = new THREE.LineSegments(outline, new THREE.LineBasicMaterial({ color: '#4a2a10' }));
  wire.frustumCulled = false;
  world.add(wire);
  const corner = new THREE.Vector3();
  function traceEdges(meshes) {
    let n = 0;
    for (const m of meshes.values()) {
      if (!m.visible) continue;
      m.updateMatrix();
      const from = corners[m.userData.axis];
      for (let i = 0; i < from.length; i += 3, n += 3) corner.fromArray(from, i).applyMatrix4(m.matrix).toArray(lines.array, n);
    }
    outline.setDrawRange(0, n / 3);
    lines.needsUpdate = true;
  }
  const meshes = new Map(); // block -> mesh
  const meshFor = (block, i, id) => {
    let m = meshes.get(block);
    if (!m) {
      m = new THREE.Mesh(geo[axisOf(i)], mat(THREE, WOOD[id % 3], { vertexColors: true }));
      m.userData.axis = axisOf(i);
      meshes.set(block, m);
      world.add(m);
    } else if (m.userData.axis !== axisOf(i)) {
      m.geometry = geo[axisOf(i)];
      m.userData.axis = axisOf(i);
    }
    return m;
  };
  const ghosts = [0, 1, 2].map(() => {
    const m = new THREE.Mesh(geo[0], new THREE.MeshBasicMaterial({ color: '#ffe36b', transparent: true, opacity: 0.45, depthWrite: false }));
    m.add(new THREE.LineSegments(edges[0], new THREE.LineBasicMaterial({ color: '#ffffff' })));
    world.add(m);
    return m;
  });
  let id = 0;
  let last = 0;
  camera.userData = { meshes, ghosts };
  return (H) => {
    const { t, hold, out, yaw, fall, placing, time } = get();
    const dt = Math.min(0.05, Math.max(0, time - last));
    last = time;
    if (!fall) {
      t.levels.forEach((level, i) => level.forEach((block, k) => {
        if (!block) return;
        const m = meshFor(block, i, id++ % 97);
        const [x, y, z] = spot(i, k);
        const lean = [t.lean[0] * y * 0.03, t.lean[1] * y * 0.03];
        const held = hold && hold.i === i && hold.k === k;
        const pull = held ? hold.p * 2.2 * hold.dir : 0;
        m.position.set(x + lean[0] + (axisOf(i) ? pull : 0), y, z + lean[1] + (axisOf(i) ? 0 : pull));
        m.rotation.set(0, 0, 0);
        m.visible = true;
        m.material.emissive.set(held ? { 0.4: '#1f6b2f', 1: '#6b5a10', 1.7: '#8a2015' }[block.grip] : '#000000');
      }));
      if (out) {
        const m = meshes.get(out);
        if (m) m.visible = false;
      }
      const sway = t.wobble * 0.045;
      world.rotation.set(Math.sin(time * 9) * sway * 0.7, 0, Math.sin(time * 12) * sway);
    } else {
      for (const [block, m] of meshes) {
        const u = m.userData;
        if (!t.levels.some((l) => l.includes(block))) { m.visible = false; continue; }
        if (!u.v) {
          const i = t.levels.findIndex((l) => l.includes(block));
          const above = Math.max(0, i - fall.level);
          const a = axisOf(fall.level);
          u.v = [0, 0, 0];
          u.v[a ? 2 : 0] = fall.side * (0.3 + above * 0.45);
          u.v[a ? 0 : 2] = ((i * 7 + t.levels[i].indexOf(block) * 3) % 5 - 2) * 0.35;
          u.spin = [((i % 3) - 1) * above * 0.25, ((i % 4) - 1.5) * 0.5, -fall.side * above * 0.3];
        }
        if (m.position.y > 0.3 || u.v[1] > 0) {
          u.v[1] -= 14 * dt;
          m.position.x += u.v[0] * dt;
          m.position.y = Math.max(0.3, m.position.y + u.v[1] * dt);
          m.position.z += u.v[2] * dt;
          m.rotation.x += u.spin[0] * dt;
          m.rotation.y += u.spin[1] * dt;
          m.rotation.z += u.spin[2] * dt;
        }
      }
    }
    traceEdges(meshes);
    const top = topSlots(t);
    ghosts.forEach((m, k) => {
      m.visible = placing && top.free.includes(k);
      m.geometry = geo[axisOf(top.level)];
      m.children[0].geometry = edges[axisOf(top.level)];
      m.position.set(...spot(top.level, k));
    });
    const high = (t.levels.length + (placing ? 1 : 0)) * BH;
    const tan = Math.tan((20 * Math.PI) / 180);
    const dist = Math.max((high / 2 + 1.5) / tan, 2.7 / (tan * (W / H)));
    camera.fov = 40;
    camera.updateProjectionMatrix();
    camera.position.set(Math.sin(yaw) * dist * 0.94, high / 2 + dist * 0.34, Math.cos(yaw) * dist * 0.94);
    camera.lookAt(0, high / 2, 0);
    camera.updateMatrixWorld();
    scene.updateMatrixWorld();
  };
});

export default {
  id: 'tower',
  name: 'Block Tower',
  icon: '🧱',
  rule: 'Pull a block, put it on top. Whoever brings the tower down loses.',
  control: 'Drag a block out slowly, then tap a glowing space on top.',
  help: [
    'On your turn drag a block out along its length, then tap one of the glowing spaces on top.',
    'Each level needs blocks under the weight above: a lone side block tips over, a lone middle one is barely safe.',
    'Fast or crooked drags shake the tower, tight blocks more than loose ones. Watch the SHAKE bar.',
    'You may not pull from the highest full level or above. Turn the view with the arrows to reach other ends.',
    `After ${TURN} seconds the game makes the safest move for you. Past a quarter of the way out, that block must be finished.`,
    `Whoever topples the tower loses. It is a draw if no safe block is left or after ${TURN_CAP} turns.`,
  ],
  controls: [{ id: 'left', label: '⟲', aria: 'turn view left' }, { id: 'right', label: '⟳', aria: 'turn view right' }],
  create(api) {
    const { H } = api;
    const t = createTower();
    let turn = Math.random() < 0.5 ? 0 : 1;
    let turns = 0;
    let hold = null;
    let out = null; // the block in hand, waiting to be placed
    let drag = null;
    let fall = null;
    let clock = TURN;
    let time = 0;
    let view45 = 0;
    let yaw = Math.PI / 4;
    let message = '';
    let messageTime = 0;
    let creak = 0;
    const view = scene3d(() => ({ t, hold, out, yaw, fall, placing: !!out && !fall, time }));
    const local = (e) => ({ x: turn ? W - e.x : e.x, y: turn ? H - e.y : e.y });
    const say = (m) => { message = m; messageTime = 1.8; };
    function topple() {
      fall = stability(t);
      // A shake can bring it down while the geometry alone still holds.
      if (hold) fall = { ...stability(t, [hold.i, hold.k]) };
      drag = null;
      clock = 2.2;
      say('CRASH!');
      api.sfx('boom');
      api.shake(12);
    }
    function nextTurn() {
      out = hold = drag = null;
      turn = 1 - turn;
      clock = TURN;
      if (++turns >= TURN_CAP) api.end(-1, 'The tower survived');
      else if (!safePulls(t).length) api.end(-1, 'No safe block left');
    }
    function taken() {
      out = extract(t, hold);
      hold = drag = null;
      api.sfx('good');
      if (stability(t).margin <= t.wobble) topple();
    }
    function put(k) {
      place(t, out, k);
      out = null;
      api.sfx('tap');
      if (stability(t).margin <= t.wobble) topple();
      else nextTurn();
    }
    function timeout() {
      if (!out) {
        const [best] = safePulls(t);
        if (!best) return api.end(-1, 'No safe block left');
        hold = newHold(best.i, best.k, 1);
        out = extract(t, hold);
        hold = null;
      }
      say('TIME: moved for you');
      put(bestSlot(t, out));
    }
    const rotate = (d) => { if (!drag && !fall) view45 += d; };
    return {
      press(p, id) {
        if (p === turn) rotate(id === 'left' ? -1 : 1);
      },
      down(e) {
        if (!view.ready || fall || drag) return;
        const at = local(e);
        if (out) {
          const { level, free } = topSlots(t);
          const near = free.map((k) => {
            const [x, y] = view.project(spot(level, k), H);
            return { k, d: Math.hypot(at.x - x, at.y - y) };
          }).sort((a, b) => a.d - b.d)[0];
          if (near.d < 55) return put(near.k);
          drag = { id: e.id, ...at, orbit: true };
          return;
        }
        const { meshes } = view.camera.userData;
        const mesh = view.pick(at.x, at.y, H, [...meshes.values()].filter((m) => m.visible));
        let found = null;
        t.levels.forEach((level, i) => level.forEach((b, k) => { if (b && meshes.get(b) === mesh) found = [i, k]; }));
        if (!found) { drag = { id: e.id, ...at, orbit: true }; return; }
        const [i, k] = found;
        if (!canPull(t, i, k)) return say('That level is locked');
        if (hold && (hold.i !== i || hold.k !== k)) {
          if (hold.p > 0.25) return say('Finish the block you started');
          hold = null;
        }
        // Pull towards the end that faces the camera.
        const dir = Math.sign(axisOf(i) ? Math.sin(yaw) : Math.cos(yaw)) || 1;
        hold ||= newHold(i, k, dir);
        const c = spot(i, k);
        const end = [...c];
        end[axisOf(i) ? 0 : 2] += hold.dir;
        const [x0, y0] = view.project(c, H);
        const [x1, y1] = view.project(end, H);
        const len = Math.hypot(x1 - x0, y1 - y0) || 1;
        drag = { id: e.id, t: e.t, ...at, ux: (x1 - x0) / len, uy: (y1 - y0) / len, from: hold.p, side0: hold.side, target: hold.p, side: hold.side };
        api.sfx('tap');
      },
      move(e) {
        if (drag?.id !== e.id) return;
        const at = local(e);
        const dx = at.x - drag.x;
        const dy = at.y - drag.y;
        if (drag.orbit) {
          if (Math.abs(dx) > 60) { view45 += dx > 0 ? -1 : 1; drag.x = at.x; }
          return;
        }
        const target = drag.from + (dx * drag.ux + dy * drag.uy) / 130;
        const side = drag.side0 + (dx * -drag.uy + dy * drag.ux) / 130;
        // Timed by the pointer events, so a slow phone does not turn a gentle pull into a yank.
        const dt = clamp((e.t - drag.t) / 1000, 0, 0.1);
        drag.t = e.t;
        if (pullStep(t, hold, target, side, dt)) topple();
        else if (hold.p >= 1) taken();
      },
      up(e) {
        if (drag?.id !== e.id) return;
        drag = null;
      },
      update(dt) {
        if (view.blocked(api, dt)) return;
        time += dt;
        messageTime -= dt;
        yaw += (Math.PI / 4 + (view45 * Math.PI) / 2 - yaw) * Math.min(1, dt * 9);
        clock -= dt;
        if (fall) {
          if (clock <= 0 && clock > -100) {
            clock = -1000;
            api.end(1 - turn, `${NAMES[turn]} toppled the tower`);
          }
          for (const p of [0, 1]) api.status(p, `${NAMES[turn]} toppled it`);
          return;
        }
        t.wobble *= Math.exp(-1.2 * dt);
        creak -= dt;
        if (t.wobble > 0.15 && creak <= 0) {
          creak = 0.18;
          api.sfx('tap');
          api.shake(t.wobble * 4);
        }
        if (!fall && clock <= 0) timeout();
        for (const p of [0, 1]) api.status(p, p === turn ? `YOUR ${out ? 'PLACE' : 'PULL'} ${Math.max(0, Math.ceil(clock))}s` : `${NAMES[turn]} plays`);
      },
      draw(g) {
        g.save();
        if (turn) { g.translate(W, H); g.rotate(Math.PI); }
        if (view.draw(g, H) && !fall) {
          const margin = hold ? stability(t, [hold.i, hold.k]).margin : stability(t).margin;
          const risk = clamp(t.wobble / Math.max(0.05, margin), 0, 1);
          g.fillStyle = '#0c0e26cc';
          g.fillRect(0, H - 34, W, 34);
          text(g, 'SHAKE', 34, H - 17, 13);
          g.fillStyle = '#ffffff2a';
          g.fillRect(66, H - 24, 130, 14);
          g.fillStyle = risk > 0.65 ? '#ff4d5e' : risk > 0.3 ? '#ffe36b' : '#57d98a';
          g.fillRect(66, H - 24, Math.max(3, 130 * risk), 14);
          const grip = hold && t.levels[hold.i][hold.k]?.grip;
          const hint = out ? 'TAP A SPACE ON TOP' : grip ? `${GRIP_NAMES[grip]} block` : 'DRAG A BLOCK';
          text(g, hint, 278, H - 17, 13, grip === 1.7 ? '#ff8a80' : grip === 0.4 ? '#8ff0ad' : '#fff');
          // How much room the weight has, so danger can be read before touching.
          const solid = stability(t).margin;
          text(g, `BALANCE ${solid > 1 ? 'SOLID' : solid > 0.3 ? 'OK' : 'ON THE EDGE'}`, W / 2, 16, 14, solid > 1 ? '#8ff0ad' : solid > 0.3 ? '#ffe36b' : '#ff8a80');
          if (hold && drag && !drag.orbit) {
            g.strokeStyle = '#fff';
            g.lineWidth = 3;
            g.setLineDash([7, 6]);
            g.beginPath();
            g.moveTo(drag.x, drag.y);
            g.lineTo(drag.x + drag.ux * 130, drag.y + drag.uy * 130);
            g.stroke();
            g.setLineDash([]);
          }
          g.fillStyle = COLORS[turn];
          g.fillRect(0, H - 37, W, 3);
        }
        if (messageTime > 0 && view.ready) text(g, message, W / 2, 42, 18, '#ffe36b');
        g.restore();
      },
    };
  },
};
