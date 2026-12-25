// Touch, mouse and keyboard turned into one command per tick. Coordinates are those of the
// match element, which may be drawn rotated a quarter turn on a portrait screen.
import { clamp, canSee, EYE, WEAPONS } from './sim.js';

const KEY = 'two-player-names:bunker-sensitivity';
export function sensitivity(value) {
  try {
    if (value !== undefined) localStorage.setItem(KEY, value);
    return clamp(Number(localStorage.getItem(KEY)) || 1, 0.4, 2.5);
  } catch { return value ?? 1; }
}

export function createInput(root, canvas, { active, onMenu }) {
  const abort = new AbortController();
  const opt = { signal: abort.signal };
  const stickEl = root.querySelector('.bk-stick');
  const knob = stickEl.firstChild;
  const fingers = new Map(); // pointerId -> { role, x, y, ox, oy, el }
  const keys = new Set();
  const look = { yaw: 0, pitch: 0 };
  let move = { f: 0, s: 0 };
  let sens = sensitivity();
  let fireHeld = 0;
  const latch = { jump: false, fire: false, reload: false, next: false, weapon: null };
  let assisting = 0; // 0..1: aim is near the rival

  const rotated = () => root.classList.contains('rot');
  const local = (e) => (rotated() ? { x: e.clientY, y: innerWidth - e.clientX } : { x: e.clientX, y: e.clientY });
  const turn = (dx, dy, scale) => {
    look.yaw -= dx * scale;
    look.pitch = clamp(look.pitch - dy * scale, -1.4, 1.4);
  };

  const release = (id) => {
    const finger = fingers.get(id);
    if (!finger) return;
    fingers.delete(id);
    if (finger.role === 'move') {
      move = { f: 0, s: 0 };
      stickEl.style.cssText = '';
      knob.style.transform = '';
    }
    if (finger.role === 'fire') fireHeld--;
    finger.el?.classList.remove('on');
  };
  const releaseAll = () => {
    [...fingers.keys()].forEach(release);
    keys.clear();
    move = { f: 0, s: 0 };
  };

  root.addEventListener('pointerdown', (e) => {
    if (!active() || e.target.closest('.bk-panel, .bk-pause')) return;
    e.preventDefault();
    if (e.pointerType === 'mouse') {
      if (document.pointerLockElement !== canvas) return canvas.requestPointerLock?.()?.catch?.(() => {});
      latch.fire = true;
      fireHeld++;
      fingers.set(e.pointerId, { role: 'fire' });
      return undefined;
    }
    const p = local(e);
    const el = e.target.closest('[data-b]');
    const role = el?.dataset.b || (p.x < root.clientWidth * 0.45 && ![...fingers.values()].some((f) => f.role === 'move') ? 'move' : 'look');
    root.setPointerCapture?.(e.pointerId);
    fingers.set(e.pointerId, { role, x: p.x, y: p.y, ox: p.x, oy: p.y, el });
    el?.classList.add('on');
    if (role === 'fire') { fireHeld++; latch.fire = true; }
    if (role === 'jump') latch.jump = true;
    if (role === 'reload') latch.reload = true;
    if (role === 'next') latch.next = true;
    if (role === 'move') {
      stickEl.style.left = `${p.x}px`;
      stickEl.style.top = `${p.y}px`;
      stickEl.style.opacity = 1;
    }
    return undefined;
  }, opt);

  root.addEventListener('pointermove', (e) => {
    const finger = fingers.get(e.pointerId);
    if (!finger || e.pointerType === 'mouse') return;
    const p = local(e);
    if (finger.role === 'move') {
      let x = (p.x - finger.ox) / 50;
      let y = (p.y - finger.oy) / 50;
      const m = Math.hypot(x, y);
      if (m > 1) { x /= m; y /= m; }
      move = m < 0.15 ? { f: 0, s: 0 } : { f: -y, s: x };
      knob.style.transform = `translate(${x * 34}px, ${y * 34}px)`;
    } else if (finger.role === 'look' || finger.role === 'fire') {
      // Mild aim assist: the view slows down when it is on the rival.
      turn(p.x - finger.x, p.y - finger.y, 0.0055 * sens * (1 - 0.4 * assisting));
    }
    finger.x = p.x;
    finger.y = p.y;
  }, opt);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) root.addEventListener(type, (e) => release(e.pointerId), opt);
  root.addEventListener('contextmenu', (e) => e.preventDefault(), opt);

  addEventListener('mousemove', (e) => {
    if (document.pointerLockElement === canvas && active()) turn(e.movementX, e.movementY, 0.0022 * sens);
  }, opt);
  addEventListener('keydown', (e) => {
    if (e.code === 'Escape' || e.code === 'KeyP') return onMenu();
    if (!active()) return undefined;
    if (/^(Key[WASDRQ]|Arrow|Space|Digit[123])/.test(e.code)) e.preventDefault();
    keys.add(e.code);
    if (e.repeat) return undefined;
    if (e.code === 'Space') latch.jump = true;
    if (e.code === 'KeyR') latch.reload = true;
    if (e.code === 'KeyQ') latch.next = true;
    if (e.code.startsWith('Digit')) latch.weapon = Number(e.code.slice(5)) - 1;
    return undefined;
  }, opt);
  addEventListener('keyup', (e) => keys.delete(e.code), opt);
  addEventListener('blur', releaseAll, opt);
  document.addEventListener('pointerlockchange', () => !document.pointerLockElement && releaseAll(), opt);

  let weapon = 0;
  return {
    releaseAll,
    setSensitivity(v) { sens = sensitivity(v); },
    reset(yaw) {
      look.yaw = yaw;
      look.pitch = 0;
      weapon = 0;
      latch.weapon = null;
    },
    /** Slight pull towards the rival while the player is aiming or firing. Same for both phones. */
    assist(me, foe, dt) {
      assisting = 0;
      if (foe.dead || me.dead || ![...fingers.values()].some((f) => f.role === 'look' || f.role === 'fire')) return;
      const dx = foe.x - me.x;
      const dz = foe.z - me.z;
      const yaw = Math.atan2(-dx, -dz) - look.yaw;
      const off = Math.atan2(Math.sin(yaw), Math.cos(yaw));
      const pitch = Math.atan2(foe.y + 1.1 - me.y - EYE, Math.hypot(dx, dz)) - look.pitch;
      if (Math.hypot(off, pitch) > 0.12 || !canSee(me, foe)) return;
      assisting = 1;
      look.yaw += clamp(off, -0.35 * dt, 0.35 * dt);
      look.pitch += clamp(pitch, -0.25 * dt, 0.25 * dt);
    },
    cmd(seq, me, rt) {
      const k = (...codes) => (codes.some((c) => keys.has(c)) ? 1 : 0);
      const f = clamp(move.f + k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), -1, 1);
      const s = clamp(move.s + k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), -1, 1);
      if (latch.weapon !== null && me.owned & (1 << latch.weapon)) weapon = latch.weapon;
      if (latch.next) {
        for (let i = 1; i < WEAPONS.length; i++) {
          const w = (weapon + i) % WEAPONS.length;
          if (me.owned & (1 << w)) { weapon = w; break; }
        }
      }
      if (!(me.owned & (1 << weapon))) weapon = 0; // a new life starts with the pistol only
      // Rounded exactly as sent, so the guest's prediction matches the host.
      const cmd = {
        seq, f: Math.round(f * 100) / 100, s: Math.round(s * 100) / 100,
        yaw: Math.round(Math.atan2(Math.sin(look.yaw), Math.cos(look.yaw)) * 1000) / 1000, pitch: Math.round(look.pitch * 1000) / 1000,
        j: latch.jump, fire: fireHeld > 0 || latch.fire, r: latch.reload, w: weapon, rt: Math.round(rt * 10) / 10,
      };
      latch.jump = latch.fire = latch.reload = latch.next = false;
      latch.weapon = null;
      return cmd;
    },
    destroy() {
      releaseAll();
      abort.abort();
      if (document.pointerLockElement) document.exitPointerLock();
    },
  };
}
