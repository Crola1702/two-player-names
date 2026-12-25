// Touch, mouse and keyboard turned into one command per tick, for duo3d.js. Coordinates are those
// of the match element, which may be drawn rotated a quarter turn.
const MOVE_KEYS = { KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0], KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1] };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * spec: { stick: true, look: false, buttons: [{ id, label, keys: ['Space'] }] }. Button i is bit i.
 * The stick floats under any finger on the left part; with `look`, dragging anywhere else turns.
 * Optional for `look`: sens (radians per pixel), yaw (limit to each side), pitch ([min, max]).
 * The spec is read as the fingers move, so a game may change stick and sens during a round.
 */
export function createInput(el, spec, rotated) {
  const abort = new AbortController();
  const opt = { signal: abort.signal };
  const buttons = spec.buttons || [];
  const stick = document.createElement('div');
  stick.className = 'd3-stick';
  stick.append(document.createElement('i'));
  if (spec.stick) el.append(stick);
  const nodes = buttons.map((b) => {
    const node = document.createElement('button');
    node.className = `d3-btn d3-${b.id}`;
    node.textContent = b.label;
    node.setAttribute('aria-label', b.name || b.label);
    el.append(node);
    return node;
  });
  const fingers = new Map(); // pointerId -> { kind, x, y, ox, oy, bit }
  const keys = new Set();
  const look = { yaw: 0, pitch: 0 };
  let move = { x: 0, y: 0 };
  let tapped = 0; // presses shorter than a tick still reach the next command
  let action = 0;

  const local = (e) => {
    const r = el.getBoundingClientRect();
    return rotated() ? { x: e.clientY - r.top, y: r.right - e.clientX } : { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const paint = (bit) => nodes[bit].classList.toggle('on', [...fingers.values()].some((f) => f.bit === bit));
  const release = (id) => {
    const f = fingers.get(id);
    if (!f) return;
    fingers.delete(id);
    if (f.kind === 'move') {
      move = { x: 0, y: 0 };
      stick.style.cssText = '';
      stick.firstChild.style.transform = '';
    }
    if (f.bit !== undefined) paint(f.bit);
  };
  const releaseAll = () => {
    [...fingers.keys()].forEach(release);
    keys.clear();
    tapped = 0;
  };

  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const p = local(e);
    const bit = nodes.indexOf(e.target.closest('.d3-btn'));
    const moving = [...fingers.values()].some((f) => f.kind === 'move');
    const kind = bit >= 0 ? 'button' : spec.stick && !moving && p.x < el.clientWidth * 0.45 ? 'move' : 'look';
    el.setPointerCapture?.(e.pointerId);
    fingers.set(e.pointerId, { kind, x: p.x, y: p.y, ox: p.x, oy: p.y, bit: bit >= 0 ? bit : undefined });
    if (bit >= 0) {
      tapped |= 1 << bit;
      paint(bit);
    }
    if (kind === 'move') {
      stick.style.left = `${p.x}px`;
      stick.style.top = `${p.y}px`;
      stick.style.opacity = 1;
    }
  }, opt);
  el.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    const p = local(e);
    if (f.kind === 'move') {
      let x = (p.x - f.ox) / 50;
      let y = (p.y - f.oy) / 50;
      const m = Math.hypot(x, y);
      // The base follows a thumb that runs past the rim, so turning back answers at once.
      if (m > 1) {
        f.ox += (x - x / m) * 50;
        f.oy += (y - y / m) * 50;
        x /= m;
        y /= m;
        stick.style.left = `${f.ox}px`;
        stick.style.top = `${f.oy}px`;
      }
      move = m < 0.12 ? { x: 0, y: 0 } : { x, y: -y };
      stick.firstChild.style.transform = `translate(${x * 34}px, ${y * 34}px)`;
    } else if (spec.look) {
      // Limited here, so dragging back from a limit answers at once.
      const sens = spec.sens ?? 0.0055;
      const side = spec.yaw ?? Infinity;
      const [low, high] = spec.pitch ?? [-1.4, 1.4];
      look.yaw = clamp(look.yaw - (p.x - f.x) * sens, -side, side);
      look.pitch = clamp(look.pitch - (p.y - f.y) * sens, low, high);
    }
    f.x = p.x;
    f.y = p.y;
  }, opt);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, (e) => release(e.pointerId), opt);
  el.addEventListener('contextmenu', (e) => e.preventDefault(), opt);

  addEventListener('keydown', (e) => {
    const bit = buttons.findIndex((b) => b.keys?.includes(e.code));
    if (bit < 0 && !MOVE_KEYS[e.code]) return;
    e.preventDefault();
    keys.add(e.code);
    if (bit >= 0 && !e.repeat) tapped |= 1 << bit;
  }, opt);
  addEventListener('keyup', (e) => keys.delete(e.code), opt);
  addEventListener('blur', releaseAll, opt);

  return {
    releaseAll,
    /** Sends a one-off choice (1 to 65535) with the next command. */
    act(code) { action = code; },
    reset(yaw = 0) { Object.assign(look, { yaw, pitch: 0 }); },
    cmd(seq) {
      let { x, y } = move;
      let b = tapped;
      for (const f of fingers.values()) if (f.bit !== undefined) b |= 1 << f.bit;
      for (const code of keys) {
        if (MOVE_KEYS[code]) { x += MOVE_KEYS[code][0]; y += MOVE_KEYS[code][1]; }
        buttons.forEach((button, i) => { if (button.keys?.includes(code)) b |= 1 << i; });
      }
      // Rounded exactly as sent, so the guest's prediction matches the host.
      const cmd = {
        seq, x: Math.round(clamp(x, -1, 1) * 100) / 100, y: Math.round(clamp(y, -1, 1) * 100) / 100,
        yaw: Math.round(Math.atan2(Math.sin(look.yaw), Math.cos(look.yaw)) * 1000) / 1000, pitch: Math.round(look.pitch * 1000) / 1000, b, a: action,
      };
      tapped = action = 0;
      return cmd;
    },
    destroy() {
      releaseAll();
      abort.abort();
    },
  };
}
