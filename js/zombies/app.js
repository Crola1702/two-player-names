// HUD, radar, shop, sounds and styles of the zombie nights, plugged into the shared 3D base.
import { tone, sfx } from '../engine.js';
import { duo3d, put } from '../duo3d.js';
import def from './index.js';
import { AMMO, BOARD, BOARDS, CONTROLS, EYE, GATES, GUNS, HALF, KINDS, PRICE, READY, REACH, RESERVE, RIFLE, RULES, STACKS, VERSION, WAVES, pick } from './sim.js';
import { createView, COLORS } from './render.js';

const hex = (side) => `#${COLORS[side].toString(16).padStart(6, '0')}`;

const HUD = `<div class="zb-hurt"></div><div class="zb-dir"><i></i></div>
  <div class="zb-top"><b class="zb-wave"></b><span class="zb-left"></span></div>
  <div class="zb-team"><div class="zb-who"><b></b><i><u></u></i></div><div class="zb-who mate"><b></b><i><u></u></i><span></span></div></div>
  <canvas class="zb-radar" width="180" height="180" aria-label="Radar: zombies, your partner and the gates"></canvas>
  <div class="zb-cross"></div><div class="zb-mark">✕</div>
  <div class="zb-msg" role="status"></div><div class="zb-state" role="status"></div>
  <div class="zb-shop" role="group" aria-label="Shop" hidden>
    <span class="zb-pts"></span>
    <button data-buy="${RIFLE}"><b>Rifle</b><i>${PRICE[RIFLE]}</i></button>
    <button data-buy="${AMMO}"><b>Ammo</b><i>${PRICE[AMMO]}</i></button>
    <button data-buy="${BOARD}"><b>Boards</b><i>${PRICE[BOARD]}</i></button>
    <button data-buy="${READY}"><b>READY</b><i></i></button>
  </div>
  <div class="zb-ammo"><b></b><span></span></div>`;

const CSS = `
.zb-team { left: 8px; top: 6px; display: flex; flex-direction: column; gap: 4px; }
.zb-who { display: flex; align-items: center; gap: 6px; font-size: 12px; }
.zb-who b { width: 24px; height: 24px; display: grid; place-items: center; border: 2px solid #fff; border-radius: 50%; }
.zb-who.square b { border-radius: 4px; }
.zb-who i { width: 96px; height: 10px; border-radius: 5px; background: #0b0c1acc; border: 1px solid #ffffff70; overflow: hidden; }
.zb-who u { display: block; height: 100%; background: #6bff9a; }
.zb-who.low u { background: #ffb02e; }
.zb-who.mate i { width: 70px; }
#play .zb-radar { inset: 66px auto auto 8px; width: 90px; height: 90px; border-radius: 50%; background: #0b0c1a90; border: 1px solid #ffffff50; }
.zb-top { left: 50%; top: 6px; transform: translateX(-50%); display: flex; gap: 8px; align-items: baseline; white-space: nowrap; background: #0b0c1ab0; border-radius: 10px; padding: 3px 12px; font-size: 17px; }
.zb-top span { font-size: 13px; }
.zb-cross { left: 50%; top: 50%; width: 4px; height: 4px; margin: -2px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 1px #000, -10px 0 0 #fff, 10px 0 0 #fff, 0 -10px 0 #fff, 0 10px 0 #fff; }
.zb-cross.on { background: #ff5b2e; width: 8px; height: 8px; margin: -4px; box-shadow: 0 0 0 1px #000, -12px 0 0 -1px #ff5b2e, 12px 0 0 -1px #ff5b2e, 0 -12px 0 -1px #ff5b2e, 0 12px 0 -1px #ff5b2e; }
.zb-mark { left: 50%; top: 50%; transform: translate(-50%, -50%); font-size: 30px; opacity: 0; }
.zb-dir { left: 50%; top: 50%; width: 0; height: 0; opacity: 0; }
.zb-dir i { position: absolute; left: -36px; top: -92px; width: 72px; height: 16px; border-top: 8px solid #ff5b2e; border-radius: 50% 50% 0 0; }
.d3-hud > .zb-hurt { inset: 0; opacity: 0; box-shadow: inset 0 0 70px 16px #c0182a; }
.zb-msg { left: 0; right: 0; top: 40px; text-align: center; font-size: 20px; font-weight: 900; color: #ffe36b; }
.zb-state { left: 0; right: 0; top: 64%; text-align: center; font-size: 17px; white-space: pre-line; }
.zb-ammo { left: 50%; bottom: 8px; transform: translateX(-50%); display: flex; gap: 8px; align-items: baseline; white-space: nowrap; background: #0b0c1ab0; border-radius: 10px; padding: 2px 12px; }
.zb-ammo b { font-size: 22px; font-variant-numeric: tabular-nums; }
.zb-ammo span { font-size: 12px; }
.d3-hud > .zb-shop { left: 50%; top: 68px; transform: translateX(-50%); display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; width: max-content; pointer-events: auto; }
.d3-hud > .zb-shop[hidden] { display: none; }
.zb-pts { width: 100%; text-align: center; font-size: 14px; }
#play .d3 .zb-shop button { width: 84px; height: 58px; min-height: 0; padding: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; background: #1b1d3ae6; border: 2px solid #ffffffa0; border-radius: 12px; font-size: 15px; font-weight: 900; color: #fff; touch-action: none; }
#play .d3 .zb-shop button i { font-style: normal; font-size: 12px; color: #ffe36b; }
#play .d3 .zb-shop button.no { opacity: .45; }
#play .d3 .zb-shop button[data-buy="${READY}"] { background: #237a4bf0; }
.d3 .d3-count { top: 24%; font-size: 64px; }
.d3 .d3-count.small { font-size: 18px; }
#play .d3 button.d3-fire { right: calc(22px + var(--r)); bottom: calc(38px + var(--b)); width: 104px; height: 104px; font-size: 20px; background: #d9582ecc; }
#play .d3 button.d3-reload { right: calc(142px + var(--r)); bottom: calc(14px + var(--b)); width: 68px; height: 68px; font-size: 12px; }
`;

function view({ THREE, hud, mine, calm, solo, act }) {
  const world = createView(THREE, { mine, calm });
  hud.innerHTML = HUD;
  const $ = (s) => hud.querySelector(s);
  const wave = $('.zb-wave');
  const left = $('.zb-left');
  const cross = $('.zb-cross');
  const mark = $('.zb-mark');
  const msg = $('.zb-msg');
  const note = $('.zb-state');
  const hurt = $('.zb-hurt');
  const dir = $('.zb-dir');
  const ammo = $('.zb-ammo b');
  const gunName = $('.zb-ammo span');
  const shop = $('.zb-shop');
  const points = $('.zb-pts');
  const radar = $('.zb-radar').getContext('2d');
  const bars = [...hud.querySelectorAll('.zb-who')].map((row, i) => {
    const side = i ? 1 - mine : mine;
    row.classList.toggle('square', side === 1);
    row.querySelector('b').textContent = side + 1;
    row.querySelector('b').style.background = hex(side);
    return { row, fill: row.querySelector('u'), text: row.querySelector('span') };
  });
  const partner = solo ? 'the bot' : 'your partner';
  const buttons = [...shop.querySelectorAll('button')].map((b) => {
    const item = Number(b.dataset.buy);
    const tap = (e) => {
      e.stopPropagation(); // not a look or move finger
      e.preventDefault();
      act(item);
      sfx('tap');
    };
    b.addEventListener('pointerdown', tap);
    b.addEventListener('click', (e) => e.detail === 0 && tap(e)); // keyboard
    return { b, item, cost: b.querySelector('i') };
  });

  let said = 0;
  let marked = 0;
  let struck = 0;
  let from = null; // where the last blow came from
  let shots = 0;
  let radarWait = 0;
  let chewed = 0;
  let time = 0;
  let me = null;

  const say = (text, seconds = 2) => {
    put(msg, text);
    said = seconds;
  };
  const show = (node, value) => { if (node.style.opacity !== value) node.style.opacity = value; };

  return {
    scene: world.scene,
    camera: world.camera,
    event(e) {
      if (e.k === 'shot') {
        if (e.by === mine) {
          if (e.hit) {
            marked = 0.15;
            tone(1200, 0.04, 'square', 0.05);
          }
        } else tone(230, 0.06, 'square', 0.03, 0, -140);
        if (me) world.tracer(e.by === mine ? [me.x, EYE - 0.15, me.z] : me.mate, [e.x, e.y, e.z]);
        if (e.hit) world.puff(e.x, e.y, e.z, 0xc8f27a, 5);
      } else if (e.k === 'die') {
        world.puff(e.x, KINDS[e.w].h * 0.6, e.z, 0x9ccc6a, e.w === 3 ? 30 : 14);
        world.puff(e.x, 0.6, e.z, 0xd8d0c0, 6);
        tone(e.w === 3 ? 90 : 180, e.w === 3 ? 0.4 : 0.12, 'sawtooth', 0.09, 0, -60);
      } else if (e.k === 'hurt' && e.to === mine) {
        struck = 0.7;
        from = [e.x, e.z];
        sfx('hit');
      } else if (e.k === 'down') {
        say(e.who === mine ? 'You are down!' : `${solo ? 'The bot' : 'Your partner'} is down!`);
        tone(220, 0.5, 'sawtooth', 0.14, 0, -120);
      } else if (e.k === 'up') {
        say(e.who === mine ? 'Back on your feet!' : `${solo ? 'The bot' : 'Your partner'} is back up`);
        sfx('good');
      } else if (e.k === 'chew') {
        world.plank(e.g);
        if (e.gone) say(`The ${['north', 'east', 'south', 'west'][e.g]} gate is open!`);
        if (time - chewed > 0.25) {
          chewed = time;
          tone(120, 0.07, 'square', 0.07);
        }
      } else if (e.k === 'buy' && e.by === mine) {
        say(e.item === BOARD ? 'Gates boarded up' : e.item === RIFLE ? 'Rifle! Hold FIRE' : 'Rifle ammo full', 1.4);
        sfx('good');
      } else if (e.k === 'buy' && e.item === BOARD) {
        say(`${solo ? 'The bot' : 'Your partner'} boarded the gates`, 1.4);
      } else if (e.k === 'wave') {
        say(e.n === WAVES ? 'Last wave! Hold on until sunrise' : `Wave ${e.n}`, 2.2);
        tone(196, 0.5, 'sawtooth', 0.1);
        tone(147, 0.7, 'sawtooth', 0.1, 0, -20);
      } else if (e.k === 'clear') {
        say(`Wave ${e.n} cleared, +20`, 2.5);
        tone(523, 0.15, 'triangle', 0.15);
        tone(784, 0.25, 'triangle', 0.15, 0.12);
      }
    },
    draw(state, poses, dt) {
      time += dt;
      world.draw(state, poses, dt);
      const self = state.bodies[mine];
      const them = state.bodies[1 - mine];
      const p = poses[mine];
      const t = poses[1 - mine];
      me = { x: p.x, z: p.z, mate: [t.x, EYE - 0.3, t.z] };

      // Our own shots are heard and seen at once, before the host answers.
      if (self.shots > shots) {
        world.fire();
        tone(self.gun ? 270 : 340, 0.07, 'square', 0.07, 0, -240);
      }
      shots = Math.max(shots, self.shots);

      put(wave, state.wave ? `WAVE ${state.wave}/${WAVES}` : 'GET READY');
      put(left, state.rest ? `next in ${Math.ceil(state.rest)}` : `${state.left} to go`);
      for (const [i, bar] of bars.entries()) {
        const who = i ? them : self;
        const width = `${Math.round(who.hp)}%`;
        if (bar.fill.style.width !== width) bar.fill.style.width = width;
        bar.row.classList.toggle('low', who.hp < 40);
        if (bar.text) put(bar.text, who.down ? 'DOWN' : '');
      }
      const gun = GUNS[self.gun];
      put(ammo, self.reload > 0 ? 'Reloading' : self.ammo);
      put(gunName, self.gun ? `${gun.name}, ${self.res} spare` : gun.name);

      // The shop, between waves once the first has been fought.
      const open = state.rest > 0 && state.wave > 0 && !self.down;
      if (shop.hidden === open) shop.hidden = !open;
      if (open) {
        put(points, `${self.pts} points${them.ready ? `, ${partner} is ready` : ''}`);
        for (const { b, item, cost } of buttons) {
          const have = item === RIFLE ? self.rifle : item === AMMO ? self.rifle && self.res >= RESERVE
            : item === BOARD ? state.boards.every((v) => v >= BOARDS) : 0;
          b.classList.toggle('no', item === READY ? self.ready > 0 : !!have || self.pts < PRICE[item] || (item === AMMO && !self.rifle));
          put(cost, item === READY ? (self.ready ? 'waiting' : 'next wave') : item === RIFLE && self.rifle ? 'owned' : item === AMMO && !self.rifle ? 'for rifle' : have ? 'full' : PRICE[item]);
        }
      }

      const far = Math.hypot(t.x - p.x, t.z - p.z);
      put(note, self.down ? `DOWN\n${self.rev > 0 ? `Getting up... ${Math.round(self.rev * 100)}%` : `Hang on for ${partner}`}`
        : them.down ? (them.rev > 0 && far < REACH ? `Reviving ${Math.round(them.rev * 100)}%` : `Stand next to ${partner} (${Math.round(far)} m)`) : '');

      said -= dt;
      if (said <= 0 && msg.textContent) put(msg, '');
      marked -= dt;
      show(mark, marked > 0 ? '1' : '0');
      struck = Math.max(0, struck - dt);
      show(hurt, self.down ? '0.8' : (Math.min(1, struck * 1.6) * (calm ? 0.6 : 1)).toFixed(2));
      show(dir, struck > 0 ? '1' : '0');
      if (struck > 0 && from) {
        const angle = p.yaw - Math.atan2(p.x - from[0], p.z - from[1]);
        dir.style.transform = `rotate(${angle.toFixed(2)}rad)`;
      }
      cross.classList.toggle('on', !self.down && !!pick(state, mine));
      cross.hidden = !!self.down;

      // The radar turns with you: up is where you look.
      radarWait -= dt;
      if (radarWait > 0) return;
      radarWait = 0.1;
      radar.setTransform(1, 0, 0, 1, 0, 0);
      radar.clearRect(0, 0, 180, 180);
      radar.translate(90, 90);
      radar.rotate(p.yaw);
      radar.scale(5, 5);
      radar.translate(-p.x, -p.z);
      radar.lineWidth = 0.35;
      radar.strokeStyle = '#c28d4b';
      radar.strokeRect(-HALF, -HALF, HALF * 2, HALF * 2);
      GATES.forEach((g, i) => {
        radar.fillStyle = state.boards[i] ? '#ffe36b' : '#ff5b2e';
        const w = g.ox ? 0.9 : 3.2;
        radar.fillRect(g.x - w / 2, g.z - (g.ox ? 3.2 : 0.9) / 2, w, g.ox ? 3.2 : 0.9);
      });
      radar.fillStyle = '#8a6a45';
      for (const s of STACKS) radar.fillRect(s.x - s.r * 0.8, s.z - s.r * 0.8, s.r * 1.6, s.r * 1.6);
      radar.fillStyle = '#b6f26b';
      for (let n = 2; n < state.bodies.length; n++) {
        const z = state.bodies[n];
        if (!z.kind) continue;
        radar.beginPath();
        radar.arc(poses[n].x, poses[n].z, z.kind === 3 ? 1.1 : 0.6, 0, Math.PI * 2);
        radar.fill();
      }
      radar.fillStyle = hex(1 - mine);
      radar.strokeStyle = '#fff';
      radar.beginPath();
      if (mine) radar.arc(t.x, t.z, 1, 0, Math.PI * 2);
      else radar.rect(t.x - 0.9, t.z - 0.9, 1.8, 1.8);
      radar.fill();
      radar.stroke();
      // Yourself: an arrow.
      radar.translate(p.x, p.z);
      radar.rotate(-p.yaw);
      radar.fillStyle = '#fff';
      radar.beginPath();
      radar.moveTo(0, -1.3);
      radar.lineTo(0.9, 0.9);
      radar.lineTo(-0.9, 0.9);
      radar.fill();
    },
  };
}

export const launch = (root, hooks) => duo3d(def, {
  version: VERSION,
  coop: true,
  rules: RULES,
  view,
  controls: CONTROLS,
  css: CSS,
}).launch(root, hooks);
