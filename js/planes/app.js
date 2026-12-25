// HUD, sounds and styles of the dogfight, plugged into the shared 3D base.
import { tone, sfx } from '../engine.js';
import { duo3d, put } from '../duo3d.js';
import def from './index.js';
import { aimed, BULLET, clock, CONTROLS, GOAL, HP, LIMIT, RANGE, RULES, VERSION } from './sim.js';
import { createView } from './render.js';

const HUD = `<div class="pl-me"><b></b><span><i class="pl-bar pl-hp" aria-label="Health"><i></i></i><i class="pl-bar pl-fuel" aria-label="Boost"><i></i></i></span></div>
  <div class="pl-score" role="status"><b class="pl-mark pl-s1"></b><i class="pl-time"></i><b class="pl-mark pl-s2"></b></div>
  <div class="pl-aim"></div><div class="pl-lead"></div><div class="pl-arrow"><i></i><b></b></div><div class="pl-msg" role="status"></div><div class="pl-hurt"></div>`;

const CSS = `
.pl-me { left: 8px; top: 8px; display: flex; gap: 8px; align-items: center; background: #0b0c1ab0; border-radius: 12px; padding: 5px 10px 5px 6px; }
.pl-me b, .pl-mark, .pl-arrow b { display: grid; place-items: center; font-style: normal; font-weight: 900; border: 2px solid #fff; border-radius: 50%; background: #3b9dff; }
.pl-mark.pl-s2, .pl-arrow.pl-s2 b, .pl-me.pl-s2 b { border-radius: 5px; background: #ff4d5e; }
.pl-me.pl-s1 b { background: #3b9dff; }
.pl-me b { width: 32px; height: 32px; font-size: 18px; }
.pl-me span { display: flex; flex-direction: column; gap: 4px; }
.pl-bar { display: block; width: 110px; height: 11px; background: #ffffff30; border-radius: 6px; overflow: hidden; }
.pl-bar i { display: block; height: 100%; background: #7fd86b; transform-origin: 0 50%; }
.pl-bar.low i { background: #ffe36b; }
.pl-fuel { height: 7px; }
.pl-fuel i { background: #ffc53d; }
.pl-score { left: 50%; top: 8px; transform: translateX(-50%); display: flex; gap: 10px; align-items: center; background: #0b0c1ab0; border-radius: 12px; padding: 4px 8px; font-variant-numeric: tabular-nums; }
.pl-mark { min-width: 34px; height: 30px; font-size: 18px; }
.pl-time { font-style: normal; font-size: 15px; }
.pl-aim, .pl-lead { left: 0; top: 0; width: 26px; height: 26px; margin: -13px; border-radius: 50%; display: none; }
.pl-aim { border: 2px solid #ffffffd0; box-shadow: 0 0 2px #000; }
.pl-aim::after { content: ''; position: absolute; left: 9px; top: 9px; width: 4px; height: 4px; border-radius: 50%; background: #fff; }
.pl-lead { width: 36px; height: 36px; margin: -18px; border: 4px dashed #ffe36b; filter: drop-shadow(0 0 2px #000); }
.pl-lead.locked { border-style: solid; }
.pl-arrow { left: 0; top: 0; width: 0; height: 0; display: none; }
.pl-arrow i { position: absolute; left: -15px; top: -15px; width: 30px; height: 30px; }
.pl-arrow i::before { content: ''; position: absolute; left: 4px; top: -13px; border: 11px solid transparent; border-bottom: 15px solid #fff; border-top: 0; filter: drop-shadow(0 0 2px #000); }
.pl-arrow b { position: absolute; left: -23px; top: -13px; width: 46px; height: 26px; font-size: 13px; }
.pl-msg { left: 0; right: 0; top: 52px; text-align: center; font-size: 22px; font-weight: 900; color: #ffe36b; text-shadow: 0 0 4px #000, 0 2px 4px #000; }
.pl-hurt { inset: 0; opacity: 0; box-shadow: inset 0 0 50px 14px #ff5b2e; transition: opacity .25s; }
.pl-hurt.on { opacity: .75; }
.d3 .d3-count { top: 24%; }
#play .d3 button.d3-fire { right: calc(16px + var(--r)); bottom: calc(20px + var(--b)); width: 100px; height: 100px; font-size: 20px; background: #c2571acc; }
#play .d3 button.d3-boost { right: calc(134px + var(--r)); bottom: calc(14px + var(--b)); width: 74px; height: 74px; }
#play .d3 button.d3-roll { right: calc(30px + var(--r)); bottom: calc(140px + var(--b)); width: 72px; height: 72px; background: #6a48d8cc; }
#play .d3 button.d3-roll.wait { opacity: .4; }
`;

function view({ THREE, hud, mine, calm, solo, act }) {
  const scene = createView(THREE, { mine, calm });
  const box = hud.parentElement;
  hud.innerHTML = HUD;
  const $ = (s) => hud.querySelector(s);
  const me$ = $('.pl-me');
  const hp = $('.pl-hp');
  const fuel = $('.pl-fuel i');
  const marks = hud.querySelectorAll('.pl-mark');
  const time = $('.pl-time');
  const aim = $('.pl-aim');
  const lead = $('.pl-lead');
  const arrow = $('.pl-arrow');
  const msg = $('.pl-msg');
  const hurt = $('.pl-hurt');
  me$.classList.add(mine ? 'pl-s2' : 'pl-s1');
  me$.querySelector('b').textContent = mine + 1;
  arrow.classList.add(mine ? 'pl-s1' : 'pl-s2');
  const rivalName = solo ? 'The bot' : 'Your rival';
  const v = new THREE.Vector3();
  const rivalPose = { x: 0, y: 0, z: 0 };
  const speed = { x: 0, y: 0, z: 0 };
  let poses = null;
  let width = 0;
  let height = 0;
  let said = 0;
  let stung = 0;
  let gun = 0;
  let roll = null; // the ROLL button, made by the base

  const say = (text, seconds = 1.6) => {
    put(msg, text);
    said = seconds;
  };
  const show = (node, on) => {
    const value = on ? 'block' : 'none';
    if (node.style.display !== value) node.style.display = value;
  };
  /** Screen position of a world point, or null if it is behind the camera. */
  const project = (x, y, z) => {
    v.set(x, y, z).applyMatrix4(scene.camera.matrixWorldInverse);
    if (v.z > -1) return null;
    v.applyMatrix4(scene.camera.projectionMatrix);
    return v;
  };
  const place = (node, p) => { node.style.transform = `translate(${((p.x + 1) / 2) * width}px, ${((1 - p.y) / 2) * height}px)`; };

  return {
    scene: scene.scene,
    camera: scene.camera,
    resize() {
      width = hud.parentElement.clientWidth;
      height = hud.parentElement.clientHeight;
    },
    event(e) {
      if (e.k === 'hit') {
        if (poses) scene.burst(poses[e.to], 0xffe36b, 3, 0.4, 14);
        if (e.to === mine) {
          stung = 0.3;
          scene.bump(0.5);
          sfx('hit');
        } else tone(1200, 0.04, 'square', 0.06);
      } else if (e.k === 'down') {
        if (poses) {
          scene.burst(poses[e.to], 0xffa21f, 14, 1.6, 18);
          scene.burst(poses[e.to], 0x5a6078, 10, 2, 8);
        }
        sfx('boom');
        say(e.to === mine ? 'Bail out!' : `${rivalName} bails out!`, 2.5);
        if (e.by === mine) sfx('good');
      } else if (e.k === 'bump' && e.to === mine) {
        scene.bump(1);
        tone(120, 0.15, 'square', 0.14);
        say('Pull up!', 0.8);
      } else if (e.k === 'pick' && e.for === mine) {
        say(e.ring ? 'Boost full!' : 'Repaired!', 1);
        tone(660, 0.1, 'triangle', 0.16);
        tone(990, 0.15, 'triangle', 0.16, 0.1);
      }
    },
    draw(state, all, dt) {
      poses = all;
      // Tell the host which of its ticks we are looking at, so our shots count where we saw them.
      if (mine && state.tick > 0) act(Math.min(0xffff, state.tick));
      scene.draw(state, all, dt);
      if (!width) this.resize();
      const me = state.bodies[mine];
      const rival = state.bodies[1 - mine];
      hp.firstChild.style.transform = `scaleX(${me.hp / HP})`;
      hp.classList.toggle('low', me.hp < 45);
      fuel.style.transform = `scaleX(${me.fuel})`;
      put(marks[0], state.bodies[0].kills);
      put(marks[1], state.bodies[1].kills);
      put(time, state.tick < 0 ? `first to ${GOAL}` : clock(LIMIT - state.tick));
      roll ||= box.querySelector('.d3-roll');
      roll?.classList.toggle('wait', me.cool > 0);

      gun -= dt;
      if (me.fire && gun <= 0) {
        gun = 0.13;
        sfx('shot');
      }

      const p = all[mine];
      const r = all[1 - mine];
      const flying = me.down <= 0 && state.tick >= 0;
      // Where the nose points, and where to point it to hit a rival that keeps going.
      const nose = flying && project(p.x - Math.sin(p.yaw) * Math.cos(me.pitch) * 40, p.y + Math.sin(me.pitch) * 40, p.z - Math.cos(p.yaw) * Math.cos(me.pitch) * 40);
      show(aim, !!nose);
      if (nose) place(aim, nose);

      if (dt > 0) {
        const ease = 1 - Math.exp(-dt * 6);
        for (const k of ['x', 'y', 'z']) {
          const now = (r[k] - rivalPose[k]) / dt;
          if (Math.abs(now) < 60) speed[k] += (now - speed[k]) * ease;
          rivalPose[k] = r[k];
        }
      }
      const far = Math.hypot(r.x - p.x, r.y - p.y, r.z - p.z);
      const t = far / BULLET;
      const spot = flying && rival.down <= 0 && far < RANGE * 1.2 && project(r.x + speed.x * t, r.y + speed.y * t, r.z + speed.z * t);
      const front = !!spot && Math.abs(spot.x) < 0.9 && Math.abs(spot.y) < 0.85;
      show(lead, front);
      if (front) {
        place(lead, spot);
        lead.classList.toggle('locked', aimed({ x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: me.pitch }, r, speed.x, speed.y, speed.z));
      }

      v.set(r.x, r.y, r.z).applyMatrix4(scene.camera.matrixWorldInverse);
      const ahead = v.z < -1;
      const [cx, cy] = [v.x, v.y];
      const seen = ahead && project(r.x, r.y, r.z);
      const off = !seen || Math.abs(seen.x) > 0.95 || Math.abs(seen.y) > 0.92;
      show(arrow, off && rival.down <= 0 && me.down <= 0);
      if (off) {
        const angle = Math.atan2(cx, cy);
        let x = width / 2 + Math.sin(angle) * (width / 2 - 44);
        const y = height / 2 - Math.cos(angle) * (height / 2 - 62);
        // Low down it stays between the thumbs.
        if (y > height * 0.55) x = Math.max(190, Math.min(width - 230, x));
        arrow.style.transform = `translate(${x}px, ${y}px)`;
        arrow.firstChild.style.transform = `rotate(${angle}rad) translateY(-9px)`;
        put(arrow.lastChild, `${Math.round(far)} m`);
      }

      stung = Math.max(0, stung - dt);
      hurt.classList.toggle('on', stung > 0);
      said -= dt;
      if (said <= 0 && msg.textContent) put(msg, '');
    },
  };
}

export const launch = (root, hooks) => duo3d(def, {
  version: VERSION,
  rules: RULES,
  view,
  controls: CONTROLS,
  css: CSS,
}).launch(root, hooks);
