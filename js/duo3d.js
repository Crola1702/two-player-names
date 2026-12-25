// Shared base for real-time 3D games on two phones. Pairing, menu, result, rematch, lost and silent
// connections, wake lock and exit come from duo.js; this adds the lobby with solo practice, the
// countdown, a fixed 60 Hz simulation with interpolated rendering, host authority with prediction,
// touch controls, orientation and the WebGL view.
//
//   export default duo3d({ id, name, icon, rule, control, help },
//     { version, rules, view, controls, orientation, css, coop, note });
//
//   version      bump whenever rules or messages change
//   orientation  'landscape' (default) or 'portrait'; drawn rotated if the screen will not turn
//   coop         true: the winner is 1 (the team won) or 0 (the team lost), same title on both phones
//   note()       optional line of plain text for the lobby
//   controls     { stick, look, buttons: [{ id, label, name, keys }] }, see duo3d-input.js, or a
//                function (mine, round) returning it, for roles with different controls.
//                Buttons are `.d3-btn.d3-<id>`; the game's css places them.
//
// rules (no DOM, no three.js, tests run them in Node):
//   countdown            ticks before play, usually 180
//   create(random, round) -> { bodies: [], events: [], over: null, ... }. `random` is the same on both
//                        phones: use it for public layout only. Host-only chance uses state.random().
//                        There are always at least two bodies, in fixed slots: never add or remove.
//   fields               numeric body fields sent to the guest; must include x, y, z, yaw
//   control(state, i, cmd)  one command for player i's own body (bodies[0] host, bodies[1] guest).
//                        cmd = { seq, x, y, yaw, pitch, b, a }: stick right/up, look, held button
//                        bits, one-off choice. It is replayed for prediction, so it may only read
//                        the body, the command and fixed data, and everything it remembers between
//                        ticks must be a field. Press edges are yours to detect (keep the last b).
//   step(state)          everything else, once per tick, host only. Set state.over = { winner, detail }
//                        (winner 0, 1 or -1; detail is plain text of at most 120 characters).
//                        state.tick is the number of ticks played (negative in the countdown).
//   save(state, i)       -> plain JSON with whatever else player i may see
//   mask(state, n)       optional: what the guest may know of body n, as an object with every field
//                        (or nothing, to send the real one). Its own body, n = 1, must stay real.
//   load(state, data)    guest: check EVERY value and write it into state; false rejects the packet
//   event(e)             guest: true if e is well formed. step() pushes events to state.events for
//                        sounds and effects; `e.for = i` delivers one to player i only.
//   bot(random)          optional -> (state) => command without seq for player 1 in practice
//   snap                 optional metres: a bigger correction or jump is not smoothed (default 4)
//
// view({ THREE, hud, mine, round, solo, calm, act, aim, renderer })
//   -> { scene, camera, draw(state, poses, dt), event(e), resize?(w, h), render?(renderer), dispose?() }
//   Called every round. `poses[i]` is the interpolated { x, y, z, yaw } of body i; other fields are
//   read from state.bodies[i]. `hud` is an empty div inside the safe area (write with put()).
//   `calm` means reduced motion. act(n) sends a one-off choice; aim(yaw) sets the look direction.
//   Every geometry, material and map in the scene is disposed for you (dispose() for anything else).
//   camera.aspect is handled here; resize() is for an orthographic camera, render() for extra passes.
//   The countdown and "GO!" are the `.d3-count` element, styled by its data-n.
//
// Limits: at most 4096 bytes per message (net.js), so keep bodies in fixed slots and save() small.
// Secrets: the host's phone holds the whole state. Filter in save(state, 1) and with e.for, never
// draw on the host what player 0 must not see, and accept that a tampered host could peek.
import { unlockAudio, tone } from './engine.js';
import { twoPhoneGame } from './duo.js';
import { pair } from './net.js';
import { createGuest, createHost, DT, sanitize } from './duo3d-sync.js';
import { createInput } from './duo3d-input.js';

export { DT };
const NO_3D = '3D is not available on one of the phones';

/** Writes only on change: every DOM write makes the phone lay out and paint again. */
export function put(node, value) {
  if (node.textContent !== String(value)) node.textContent = value;
}

const CSS = `
.d3 { position: absolute; inset: 0; --t: env(safe-area-inset-top); --r: env(safe-area-inset-right); --b: env(safe-area-inset-bottom); --l: env(safe-area-inset-left); }
.d3:has(> .duo) { position: fixed; left: 0; top: 0; right: auto; bottom: auto; width: 100vw; width: 100dvw; height: 100vh; height: 100dvh; overflow: hidden; }
/* A screen that will not turn: draw the match a quarter turn clockwise. */
.d3.rot:has(> .duo) { left: 100vw; left: 100dvw; width: 100vh; width: 100dvh; height: 100vw; height: 100dvw; transform-origin: 0 0; transform: rotate(90deg);
  --t: env(safe-area-inset-right); --r: env(safe-area-inset-bottom); --b: env(safe-area-inset-left); --l: env(safe-area-inset-top); }
#play .d3 .duo-bar { position: absolute; z-index: 3; right: calc(8px + var(--r)); top: calc(8px + var(--t)); min-height: 0; padding: 0; background: none; border: 0; }
#play .d3 .duo-bar span { display: none; }
#play .d3 .duo-note { position: absolute; right: 60px; top: 12px; font-size: 13px; white-space: nowrap; text-shadow: 0 1px 3px #000; }
#play .d3 .duo-bar button { width: 52px; height: 44px; background: #0b0c1aa8; font-weight: 900; }
#play .d3 .duo-panel, #play .d3 .duo-panel * { touch-action: pan-x pan-y; }
.d3 .duo-panel { background: #0b0c1ad8; }
.d3 .duo-box { padding: 10px 16px; gap: 8px; }
.d3 .duo-game { position: absolute; inset: 0; overflow: hidden; -webkit-user-select: none; user-select: none; }
.d3 .duo-game > canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.d3-hud { position: absolute; inset: var(--t) var(--r) var(--b) var(--l); pointer-events: none; font-weight: 800; text-shadow: 0 1px 3px #000; }
.d3-hud > * { position: absolute; }
.d3-count { position: absolute; left: 0; right: 0; top: 22%; text-align: center; font-size: 72px; font-weight: 900; pointer-events: none; text-shadow: 0 3px 8px #000; }
.d3-count.small { font-size: 18px; }
.d3-stick { position: absolute; left: calc(92px + var(--l)); top: calc(100% - 84px - var(--b)); width: 104px; height: 104px; margin: -52px;
  border-radius: 50%; border: 2px solid #ffffff90; background: #0b0c1a50; opacity: .55; pointer-events: none; display: grid; place-items: center; }
.d3-stick i { width: 46px; height: 46px; border-radius: 50%; background: #fff; opacity: .8; }
#play .d3 button.d3-btn { position: absolute; width: 66px; height: 66px; min-height: 0; padding: 0; border-radius: 50%; font-size: 15px; font-weight: 900;
  color: #fff; background: #1b1d3ab8; border: 2px solid #ffffffa0; touch-action: none; }
#play .d3 button.d3-btn::after { content: ''; position: absolute; inset: -9px; border-radius: 50%; } /* invisible margin */
#play .d3 button.d3-btn.on { filter: brightness(1.6); transform: scale(.94); }
.d3-lobby { position: absolute; inset: 0; overflow-y: auto; display: flex; padding: 12px; text-align: center; background: var(--bg); }
#play .d3-lobby, #play .d3-lobby * { touch-action: pan-y; }
.d3-lobby > div { margin: auto; width: min(100%, 360px); display: flex; flex-direction: column; gap: 10px; }
.d3-lobby h2 { font-size: 26px; font-weight: 900; }
.d3-lobby p { font-size: 15px; line-height: 1.4; }
.d3-lobby button { min-height: 50px; font-weight: 800; }
.d3-lobby .big { background: #2fbf71; font-size: 18px; }
`;

/** The other end of a practice match: it only has to start the round and agree to rematches. */
function loopback() {
  let receive = null;
  return {
    role: 'host',
    solo: true,
    send(m) { if (m.t === 'duo-again') queueMicrotask(() => receive({ t: 'duo-again', n: m.n })); },
    on(type, fn) {
      if (type !== 'message') return;
      receive = fn;
      queueMicrotask(() => fn({ t: 'duo-ready' }));
    },
    quiet: () => 0,
    close() {},
  };
}

export function duo3d(def, game) {
  return { ...def, launch: (root, hooks) => launch(root, hooks, def, game) };
}

function launch(root, { onExit, onHelp }, def, game) {
  const { rules, orientation = 'landscape' } = game;
  const style = document.createElement('style');
  style.textContent = CSS + (game.css || '');
  document.head.append(style);
  root.textContent = '';
  const box = document.createElement('div');
  box.className = 'd3';
  root.append(box);
  const abort = new AbortController();
  const opt = { signal: abort.signal };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = matchMedia('(pointer: coarse)').matches;
  let shell = null;
  let solo = false;
  let round = null; // the running round, to resize it
  let gl = null; // one canvas and renderer for every round, so rematches create no contexts
  let ratio = Math.min(devicePixelRatio || 1, 1.75);
  let lib = null;
  let current = null; // the running round

  function renderer(THREE) {
    if (gl) return gl;
    const canvas = document.createElement('canvas');
    // Ask for the context ourselves: three.js logs a console error when it cannot get one.
    const context = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!context) throw new Error(NO_3D);
    gl = new THREE.WebGLRenderer({ canvas, context, antialias: true });
    return gl;
  }

  const rotate = () => {
    const tall = innerHeight > innerWidth;
    box.classList.toggle('rot', orientation === 'landscape' ? tall : !tall && coarse);
  };
  const resize = () => {
    rotate();
    round?.resize();
  };

  /** Draws one round inside the shell's element. The shell calls this for every match and rematch. */
  function createRound(api) {
    const el = api.el;
    const host = api.mine === 0;
    const state = rules.create(api.random, api.round);
    if (host) state.random = Math.random;
    const sim = host ? createHost(rules, state) : createGuest(rules, state);
    const bot = solo ? rules.bot?.(Math.random) : null;
    const poses = state.bodies.map((p) => ({ x: p.x, y: p.y, z: p.z, yaw: p.yaw }));
    const prev = poses.map((p) => ({ ...p }));
    const still = { x: 0, y: 0, z: 0, yaw: 0 };
    let view = null;
    let input = null;
    let count = null;
    let alive = true;
    let started = solo; // host: the guest's view is ready
    let frozen = false;
    let menu = false;
    let lost = false;
    let raf = 0;
    let acc = 0;
    let last = 0;
    let seq = 0;
    let shown = null;
    let outbox = [];
    let frames = 0;
    let spent = 0;
    let slow = 0;

    const onLost = (e) => { e.preventDefault(); lost = true; };
    const onRestored = () => { lost = false; };

    const emit = () => {
      for (const e of state.events) {
        if (e.for === undefined || e.for === 0) view.event(e);
        if (!solo && (e.for === undefined || e.for === 1)) outbox.push(e);
      }
      state.events.length = 0;
    };

    function step() {
      const offset = host ? still : sim.offset;
      state.bodies.forEach((p, i) => {
        const o = !host && i === 1 ? offset : still;
        const q = prev[i];
        q.x = p.x + o.x;
        q.y = p.y + o.y;
        q.z = p.z + o.z;
        q.yaw = p.yaw + o.yaw;
      });
      if (host) {
        if (!started || state.over) return;
        const cmd = input.cmd(++seq);
        if (menu) Object.assign(cmd, { x: 0, y: 0, b: 0, a: 0 });
        sim.step(cmd, bot ? sanitize({ seq, x: 0, y: 0, yaw: 0, pitch: 0, b: 0, a: 0, ...bot(state) }) : null);
        emit();
        if (!solo && (seq % 2 === 0 || state.over)) {
          if (outbox.length) api.send({ t: 'd3-e', e: outbox.splice(0, 30) });
          api.send(sim.snapshot(), !state.over);
        }
        if (state.over) api.end(state.over.winner, state.over.detail);
      } else {
        sim.tick();
        const cmd = input.cmd(++seq);
        if (menu) Object.assign(cmd, { x: 0, y: 0, b: 0, a: 0 });
        sim.predict(cmd);
        if (seq % 2 === 0) api.send(sim.packet(), true);
      }
    }

    function countdown() {
      const waiting = host ? !started : !sim.ready;
      const n = waiting ? 'wait' : state.tick < 0 ? Math.ceil(-state.tick * DT) : state.tick < 50 ? 'go' : '';
      if (n === shown) return;
      shown = n;
      count.dataset.n = n;
      count.className = `d3-count${n === 'wait' ? ' small' : ''}`;
      count.textContent = n === 'wait' ? 'Waiting for the other phone...' : n === 'go' ? 'GO!' : n;
      if (typeof n === 'number') tone(440, 0.15, 'square', 0.1);
      if (n === 'go') tone(880, 0.35, 'square', 0.12);
    }

    function frame(now) {
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.1, Math.max(0, (now - last) / 1000)) : 0;
      last = now;
      if (!frozen) {
        acc += dt;
        while (acc >= DT) {
          step();
          acc -= DT;
        }
      }
      const alpha = Math.min(1, acc / DT);
      state.bodies.forEach((p, i) => {
        const o = !host && i === 1 ? sim.offset : still;
        const q = prev[i];
        const out = poses[i];
        const jump = Math.hypot(p.x + o.x - q.x, p.z + o.z - q.z) > (rules.snap ?? 4);
        const f = jump ? 1 : alpha;
        out.x = q.x + (p.x + o.x - q.x) * f;
        out.y = q.y + (p.y + o.y - q.y) * f;
        out.z = q.z + (p.z + o.z - q.z) * f;
        out.yaw = q.yaw + Math.atan2(Math.sin(p.yaw + o.yaw - q.yaw), Math.cos(p.yaw + o.yaw - q.yaw)) * f;
      });
      countdown();
      if (lost) return;
      view.draw(state, poses, dt);
      if (view.render) view.render(gl);
      else gl.render(view.scene, view.camera);
      // Lower the resolution once a slow patch is clear.
      frames++;
      spent += dt;
      if (spent > 2) {
        slow = spent / frames > 0.022 ? slow + 1 : 0;
        if (slow >= 2 && ratio > 0.75) { ratio -= 0.25; fit(); slow = 0; }
        frames = 0;
        spent = 0;
      }
    }

    function fit() {
      input.releaseAll();
      const [w, h] = [el.clientWidth, el.clientHeight];
      gl.setPixelRatio(ratio);
      gl.setSize(w, h, false);
      view.camera.aspect = w / h || 1;
      view.camera.updateProjectionMatrix();
      view.resize?.(w, h);
    }

    (lib ||= import('./vendor/three.min.js')).then((THREE) => {
      if (!alive) return;
      renderer(THREE);
      const canvas = gl.domElement;
      canvas.addEventListener('webglcontextlost', onLost);
      canvas.addEventListener('webglcontextrestored', onRestored);
      const hud = document.createElement('div');
      hud.className = 'd3-hud';
      count = document.createElement('div');
      count.className = 'd3-count';
      count.setAttribute('role', 'status');
      el.append(canvas, hud);
      const controls = typeof game.controls === 'function' ? game.controls(api.mine, api.round) : game.controls;
      input = createInput(el, controls, () => box.classList.contains('rot'));
      el.append(count);
      view = game.view({ THREE, hud, mine: api.mine, round: api.round, solo, calm, act: input.act, aim: input.reset, renderer: gl });
      round = { resize: fit };
      resize();
      if (!host) api.send({ t: 'd3-ready' });
      raf = requestAnimationFrame(frame);
    }).catch((e) => {
      console.warn(e);
      lib = null;
      if (alive) api.end(-1, NO_3D);
    });

    return {
      message(m) {
        if (host) {
          if (m.t === 'd3-ready') started = true;
          else if (m.t === 'd3-i') sim.receive(m);
        } else if (m.t === 'd3-s') sim.receive(m);
        else if (m.t === 'd3-e' && view && Array.isArray(m.e)) {
          for (const e of m.e.slice(0, 30)) if (e && typeof e === 'object' && rules.event(e)) view.event(e);
        }
      },
      freeze(on) {
        frozen = on;
        input?.releaseAll();
      },
      menu(open) {
        menu = open;
        input?.releaseAll();
        if (solo) frozen = open;
      },
      pause() { input?.releaseAll(); last = 0; },
      destroy() {
        alive = false;
        cancelAnimationFrame(raf);
        input?.destroy();
        if (gl) {
          gl.domElement.removeEventListener('webglcontextlost', onLost);
          gl.domElement.removeEventListener('webglcontextrestored', onRestored);
        }
        view?.scene.traverse((o) => {
          o.geometry?.dispose();
          o.dispose?.(); // instanced meshes own GPU buffers
          for (const m of [o.material].flat()) {
            m?.map?.dispose();
            m?.dispose();
          }
        });
        view?.scene.clear();
        view?.dispose?.();
        gl?.renderLists.dispose();
        round = null;
      },
    };
  }

  const shellDef = twoPhoneGame(def, {
    version: game.version,
    coop: game.coop,
    create(api) {
      const made = createRound(api);
      current = made;
      return made;
    },
    connect: (...args) => (solo ? Promise.resolve(loopback()) : pair(...args)),
  });
  function play(alone) {
    unlockAudio();
    solo = alone;
    box.textContent = '';
    shell = shellDef.launch(box, { onExit, onHelp });
  }

  function lobby() {
    box.innerHTML = '<div class="d3-lobby"><div></div></div>';
    const panel = box.firstChild.firstChild;
    const add = (tag, text) => panel.appendChild(Object.assign(document.createElement(tag), { textContent: text }));
    add('h2', `${def.icon} ${def.name}`);
    add('p', def.rule);
    const note = game.note?.();
    if (note) add('p', note);
    const actions = [['Play on two phones', () => play(false)], ...(rules.bot ? [['Practice alone', () => play(true)]] : []),
      ['How to play', onHelp], ['Menu', onExit]];
    actions.forEach(([label, run], i) => {
      const b = add('button', label);
      if (!i) b.className = 'big';
      b.addEventListener('click', run);
    });
  }

  // Full screen and a locked orientation where the browser allows it.
  box.addEventListener('pointerup', async () => {
    if (!coarse || !box.querySelector('.duo')) return;
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      await screen.orientation.lock(orientation);
    } catch { /* iOS and desktop: the rotated view does it */ }
  }, opt);
  addEventListener('resize', resize, opt);
  document.addEventListener('visibilitychange', () => current?.pause(), opt);
  rotate();
  lobby();

  return {
    back: () => !!shell?.back(),
    destroy() {
      abort.abort();
      shell?.destroy();
      gl?.dispose();
      gl?.forceContextLoss();
      gl = null;
      if (document.fullscreenElement) {
        screen.orientation?.unlock?.();
        document.exitFullscreen().catch(() => {});
      }
      style.remove();
      root.textContent = '';
    },
  };
}
