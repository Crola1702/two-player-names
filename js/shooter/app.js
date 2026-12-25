// Screens and the match loop: lobby, practice against the bot, two-phone play and the result.
import { sfx, tone, unlockAudio } from '../engine.js';
import { pair } from '../net.js';
import { createBot } from './bot.js';
import { createInput, sensitivity } from './input.js';
import { createView } from './render.js';
import { applyCmd, createMatch, DT, EYE, facingCentre, KILLS, rayWorld, spread, stepMatch, WEAPONS } from './sim.js';
import { createGuest, createHost, validEvents, validResult, VERSION } from './sync.js';
import { CSS } from './style.js';

const PICKED = { rifle: 'Rifle', shotgun: 'Scatter gun', health: 'Health', armor: 'Armour', ammo: 'Ammo' };
const GUN_SOUND = [[520, 0.09, 'square', 0.07, 0, -380], [150, 0.2, 'sawtooth', 0.16, 0, -100], [340, 0.06, 'square', 0.06, 0, -220]];

const slider = () => `<label class="bk-sens">Look sensitivity
  <input type="range" min="0.4" max="2.5" step="0.1" value="${sensitivity()}" aria-label="Look sensitivity"></label>`;

const HUD = `<canvas class="bk-canvas" aria-label="Arena"></canvas>
  <div class="bk-hurt"></div>
  <div class="bk-hud">
    <div class="bk-vitals"><div>♥ <b class="bk-hp">100</b></div><div>🛡 <b class="bk-armor">0</b></div></div>
    <div class="bk-score"><span class="bk-you">0</span><small class="bk-time">5:00</small><span class="bk-them">0</span></div>
    <div class="bk-ammo"><small class="bk-weapon">Pistol</small><b class="bk-rounds">12</b></div>
    <div class="bk-msg" role="status"></div>
    <div class="bk-cross"></div><div class="bk-mark">✕</div><div class="bk-dir"><i></i></div>
  </div>
  <div class="bk-stick"><i></i></div>
  <button class="bk-btn bk-fire" data-b="fire" aria-label="Fire">FIRE</button>
  <button class="bk-btn bk-jump" data-b="jump" aria-label="Jump">⤒</button>
  <button class="bk-btn bk-reload" data-b="reload" aria-label="Reload">⟳</button>
  <button class="bk-btn bk-next" data-b="next" aria-label="Switch weapon">⇄</button>
  <button class="bk-pause" aria-label="Match menu">II</button>
  <div class="bk-panel" hidden></div>`;

export function launch(root, { onExit, onHelp }) {
  if (!document.getElementById('bk-css')) document.head.insertAdjacentHTML('beforeend', `<style id="bk-css">${CSS}</style>`);
  root.textContent = '';
  const lifetime = new AbortController();
  let match = null; // the running match, if any
  let left = false;
  const exit = () => { left = true; onExit(); };

  function page(html, actions) {
    root.innerHTML = `<div class="bk-screen"><div class="bk-box">${html}</div></div>`;
    const box = root.querySelector('.bk-box');
    for (const [label, run, primary] of actions) {
      const b = document.createElement('button');
      b.textContent = label;
      if (primary) b.className = 'bk-main';
      b.addEventListener('click', () => { unlockAudio(); run(); });
      box.append(b);
    }
    box.querySelector('input')?.addEventListener('input', (e) => sensitivity(Number(e.target.value)));
  }

  function lobby(note = '') {
    match?.destroy();
    match = null;
    page(`<h2>🔫 Bunker 1v1</h2>${note ? `<p class="bk-note">${note}</p>` : ''}
      <p>A duel in a small bunker. First to ${KILLS}. Play it in landscape.</p>${slider()}`, [
      ['Play on two phones', twoPhones, true],
      ['Practice: easy', () => begin({ level: 'easy' })],
      ['Practice: normal', () => begin({ level: 'normal' })],
      ['Practice: hard', () => begin({ level: 'hard' })],
      ['How to play', onHelp],
      ['Menu', exit],
    ]);
  }

  async function twoPhones() {
    root.textContent = '';
    const link = await pair(root, { app: 'bunker', version: VERSION, title: 'Bunker 1v1: two phones', signal: lifetime.signal });
    if (lifetime.signal.aborted) return link?.close();
    if (!link) return lobby();
    return begin({ link });
  }

  async function begin(options) {
    page('<p>Loading the arena...</p>', []);
    try {
      const THREE = await import('../vendor/three.min.js');
      if (lifetime.signal.aborted) return;
      match = play(THREE, options);
    } catch (e) {
      console.warn(e);
      options.link?.close();
      match?.destroy();
      match = null;
      page('<h2>3D is not available</h2><p>This browser could not start WebGL. Close other tabs or try another browser.</p>', [['Menu', exit, true]]);
    }
  }

  function play(THREE, { link, level }) {
    root.innerHTML = `<div class="bk">${HUD}</div>`;
    const el = root.firstChild;
    const $ = (s) => el.querySelector(s);
    const canvas = $('canvas');
    const panel = $('.bk-panel');
    const role = link?.role || 'practice';
    const mine = role === 'guest' ? 1 : 0;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const abort = new AbortController();
    const opt = { signal: abort.signal };

    const view = createView(THREE, canvas, { foeColor: 1 - mine, onLost: () => fail('The 3D view stopped. The phone may be low on memory.') });
    let round = 0;
    let game = null; // { match, host, bot } or { guest }
    let seq = 0;
    let acc = 0;
    let last = 0;
    let raf = 0;
    let menu = false;
    let result = null;
    let wants = [false, false]; // rematch: me, rival
    let outbox = [];
    let wasDead = false;
    let wasReloading = false;
    let msgTimer = 0;
    let markTimer = 0;
    let hurtTimer = 0;
    let slow = 0;
    let frames = 0;
    let spent = 0;
    let wake = null;
    const lockScreen = async () => { try { wake = await navigator.wakeLock?.request('screen'); } catch { /* optional */ } };

    const input = createInput(el, canvas, { active: () => !menu && !result && !!game, onMenu: () => toggleMenu() });

    const me = () => (game.guest ? game.guest.me : game.match.players[0]);
    const other = () => (game.guest ? game.guest.other : game.match.players[1]);

    const say = (text, time = 1.6) => {
      $('.bk-msg').textContent = text;
      msgTimer = time;
    };

    function newRound(n) {
      round = n;
      seq = 0;
      acc = 0;
      result = null;
      wants = [false, false];
      outbox = [];
      wasReloading = false;
      panel.hidden = true;
      menu = false;
      if (role === 'guest') game = { guest: createGuest(n) };
      else {
        const m = createMatch();
        game = { match: m, host: createHost(m, n), bot: link ? null : createBot(level) };
        input.reset(m.players[0].yaw);
      }
      wasDead = role === 'guest'; // the guest aims at the centre when its first state arrives
      say('Fight!');
      sfx('go');
    }

    // ----- panels: match menu, result, errors -----
    function show(html, actions) {
      panel.innerHTML = `<div class="bk-box">${html}</div>`;
      const box = panel.firstChild;
      for (const [label, run, primary] of actions) {
        const b = document.createElement('button');
        b.textContent = label;
        if (primary) b.className = 'bk-main';
        b.addEventListener('click', () => { unlockAudio(); run(); });
        box.append(b);
      }
      box.querySelector('input')?.addEventListener('input', (e) => input.setSensitivity(Number(e.target.value)));
      panel.hidden = false;
      input.releaseAll();
    }

    function toggleMenu(open = !menu) {
      if (result || !game) return;
      menu = open;
      panel.hidden = !menu;
      if (!menu) return;
      if (document.pointerLockElement) document.exitPointerLock();
      show(`<h2>${link ? 'Match menu' : 'Paused'}</h2>${link ? '<p>The match keeps going while this is open.</p>' : ''}${slider()}`, [
        ['Resume', () => toggleMenu(false), true],
        ['How to play', onHelp],
        ['Leave match', () => (link ? exit() : lobby())],
      ]);
    }

    function fail(text) {
      cancelAnimationFrame(raf);
      link?.close();
      result = { error: true };
      show(`<h2>Match ended</h2><p>${text}</p>`, [['Back to Bunker', () => lobby(), true], ['Menu', exit]]);
    }

    function finish(over) {
      if (result) return;
      result = over;
      menu = false;
      if (document.pointerLockElement) document.exitPointerLock();
      sfx('win');
      showResult();
    }
    function showResult() {
      const title = result.winner < 0 ? 'DRAW!' : result.winner === mine ? 'YOU WIN!' : 'YOU LOSE';
      const note = wants[0] ? 'Waiting for your rival...' : wants[1] ? 'Your rival wants a rematch.' : '';
      show(`<h2>${title}</h2><p>You ${result.kills[mine]} · Rival ${result.kills[1 - mine]}</p><p class="bk-note">${note}</p>`,
        [['Rematch', rematch, true], ['Menu', exit]]);
    }
    function rematch() {
      if (!link) return newRound(round + 1);
      wants[0] = true;
      link.send({ t: 'rematch', n: round });
      return maybeStart();
    }
    function maybeStart() {
      if (role === 'host' && wants[0] && wants[1]) {
        link.send({ t: 'start', n: round + 1 });
        newRound(round + 1);
      } else showResult();
    }

    // ----- events from the rules (local or received) -----
    const volume = (from) => 1 - Math.min(0.8, Math.hypot(from.x - me().x, from.z - me().z) / 40);
    const gunSound = (w, v) => {
      const [f, d, type, vol, when, slide] = GUN_SOUND[w];
      tone(f, d, type, vol * v, when, slide);
    };
    const eyes = (p) => [p.x, p.y + EYE - 0.12, p.z];

    function handle(events) {
      for (const e of events) {
        const byMe = e.by === mine;
        if (e.k === 'shot' && !(byMe && game.guest)) {
          view.shot(eyes(byMe ? me() : other()), e.ends, byMe, calm);
          gunSound(e.w, byMe ? 1 : volume(other()));
        }
        if (e.k === 'hit' && byMe) {
          markTimer = 0.18;
          tone(1150, 0.05, 'triangle', 0.12);
        }
        if (e.k === 'hit' && e.to === mine) {
          hurtTimer = calm ? 0.25 : 0.5;
          const from = other();
          const angle = me().yaw - Math.atan2(me().x - from.x, me().z - from.z);
          $('.bk-dir').style.transform = `rotate(${angle}rad)`;
          sfx('hit');
        }
        if (e.k === 'kill') {
          say(byMe ? 'You tagged your rival!' : 'Your rival tagged you. Back in a moment...', 2.2);
          sfx(byMe ? 'good' : 'bad');
        }
        if (e.k === 'pick' && byMe) {
          say(`+ ${PICKED[e.item]}`, 1);
          tone(720, 0.1, 'triangle', 0.14, 0, 360);
        }
      }
    }

    /** The guest shows its own shot at once; the host still decides what it hit. */
    function predictedShot(cmd) {
      const p = me();
      const o = [p.x, p.y + EYE, p.z];
      const ends = spread(p, p.weapon, cmd.seq).map((d) => {
        const t = rayWorld(o, d, WEAPONS[p.weapon].range);
        return o.map((c, i) => c + d[i] * t);
      });
      view.shot(eyes(p), ends, true, calm);
      gunSound(p.weapon, 1);
    }

    function step() {
      if (link && link.quiet() > 1500) return; // freeze until the other phone is back
      if (game.guest) {
        const g = game.guest;
        if (!g.ready || result) return;
        g.tick();
        input.assist(g.me, g.other, DT);
        const cmd = input.cmd(++seq, g.me, g.renderTick());
        if (menu) Object.assign(cmd, { f: 0, s: 0, j: false, fire: false });
        if (g.predict(cmd)) predictedShot(cmd);
        if (seq % 2 === 0) link.send(g.packet(), true);
        return;
      }
      if (menu && !link) return; // only practice can really pause
      const { match: m, host, bot } = game;
      if (!result) {
        input.assist(m.players[0], m.players[1], DT);
        const cmd = input.cmd(++seq, m.players[0], 1e9);
        if (menu) Object.assign(cmd, { f: 0, s: 0, j: false, fire: false });
        if (bot) applyCmd(m, 1, bot.cmd(m));
        host.tick(cmd);
      }
      const events = m.events.splice(0);
      handle(events);
      outbox.push(...events);
      if (link && m.tick % 2 === 0) {
        if (outbox.length) link.send({ t: 'e', n: round, e: outbox.splice(0, 40) });
        if (!result) link.send(host.snapshot(), true);
      }
      if (m.over && !result) {
        link?.send({ t: 'e', n: round, e: outbox.splice(0, 40) });
        link?.send({ t: 'over', n: round, o: m.over });
        finish(m.over);
      }
    }

    // Written only when it changes: every write makes the phone lay out and paint the HUD again.
    const put = (selector, value) => {
      const node = $(selector);
      if (node.textContent !== String(value)) node.textContent = value;
    };
    const fade = (selector, value) => {
      const { style } = $(selector);
      if (style.opacity !== String(value)) style.opacity = value;
    };

    function hud(dt) {
      const p = me();
      const q = other();
      put('.bk-hp', p.hp);
      put('.bk-armor', p.armor);
      put('.bk-you', `YOU ${p.kills}`);
      put('.bk-them', `${q.kills} RIVAL`);
      const time = Math.ceil(game.guest ? game.guest.time : game.match.time);
      put('.bk-time', `${Math.floor(time / 60)}:${String(time % 60).padStart(2, '0')}`);
      const w = WEAPONS[p.weapon];
      put('.bk-weapon', w.name);
      put('.bk-rounds', p.reload > 0 ? 'Reloading' : `${p.mag[p.weapon]} / ${w.unlimited ? '∞' : p.reserve[p.weapon]}`);
      if (p.reload > 0 && !wasReloading) tone(210, 0.07, 'square', 0.08);
      wasReloading = p.reload > 0;
      msgTimer -= dt;
      markTimer -= dt;
      hurtTimer -= dt;
      put('.bk-msg', link && link.quiet() > 1500 ? 'Waiting for the other phone...' : msgTimer > 0 ? $('.bk-msg').textContent : '');
      fade('.bk-mark', markTimer > 0 ? 1 : 0);
      const hurt = Math.max(0, Math.min(1, hurtTimer * 3)).toFixed(2);
      fade('.bk-hurt', hurt);
      fade('.bk-dir', hurt);
    }

    function frame(now) {
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.1, Math.max(0, (now - last) / 1000)) : 0;
      last = now;
      if (!game) return;
      acc += dt;
      while (acc >= DT) {
        step();
        acc -= DT;
      }
      if (game.guest && !game.guest.ready) return;
      const p = me();
      if (p.dead) wasDead = true;
      else if (wasDead) {
        // Back to life: look into the arena.
        input.reset(facingCentre(p));
        p.yaw = facingCentre(p);
        wasDead = false;
      }
      hud(dt);
      view.draw({ me: p, offset: game.guest?.offset || { x: 0, y: 0, z: 0 }, other: other(),
        itemBits: game.guest ? game.guest.items : game.match.items.reduce((bits, wait, i) => bits | (wait ? 0 : 1 << i), 0), calm, reload: p.reload }, dt);
      // Adapt the resolution once a slow patch is clear.
      frames++;
      spent += dt;
      if (spent > 2) {
        slow = spent / frames > 0.022 ? slow + 1 : 0;
        if (slow >= 2) { view.slower(); slow = 0; }
        frames = 0;
        spent = 0;
      }
    }

    // ----- layout: landscape, drawn rotated if the screen will not turn -----
    const resize = () => {
      el.classList.toggle('rot', innerHeight > innerWidth);
      view.resize(el.clientWidth, el.clientHeight);
      input.releaseAll();
    };
    const goLandscape = async () => {
      if (!matchMedia('(pointer: coarse)').matches) return;
      try {
        if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
        await screen.orientation.lock('landscape');
      } catch { /* iOS and desktop: the rotated view or turning the phone does it */ }
    };
    addEventListener('resize', resize, opt);
    el.addEventListener('pointerup', goLandscape, opt);
    $('.bk-pause').addEventListener('pointerup', () => toggleMenu(), opt);
    $('.bk-pause').addEventListener('click', (e) => e.detail === 0 && toggleMenu(), opt);
    document.addEventListener('visibilitychange', () => {
      input.releaseAll();
      last = 0;
      if (document.hidden) { if (!link) toggleMenu(true); } else lockScreen();
    }, opt);

    link?.on('message', (m) => {
      if (m.t === 'ready' && role === 'host' && !game) {
        link.send({ t: 'start', n: 1 });
        newRound(1);
      } else if (m.t === 'start' && role === 'guest' && Number.isSafeInteger(m.n) && m.n === round + 1) newRound(m.n);
      else if (!game) return;
      else if (m.t === 'i' && game.host) game.host.receive(m);
      else if (m.t === 's' && game.guest) game.guest.receive(m);
      else if (m.t === 'e' && game.guest && m.n === round) handle(validEvents(m));
      else if (m.t === 'over' && game.guest && m.n === round && validResult(m.o)) {
        game.guest.over = m.o;
        finish(m.o);
      } else if (m.t === 'rematch' && m.n === round && result) {
        wants[1] = true;
        maybeStart();
      }
    });
    link?.on('close', (reason) => {
      if (reason !== 'local' && !abort.signal.aborted) fail(reason === 'left' ? 'The other player left.' : 'Connection lost. Check that both phones are still on the same network.');
    });

    resize();
    lockScreen();
    goLandscape();
    if (!link) newRound(1);
    else {
      say('Starting...', 30);
      if (role === 'guest') link.send({ t: 'ready' });
    }
    raf = requestAnimationFrame(frame);

    return {
      back() {
        if (result || !game) return false;
        toggleMenu();
        return true;
      },
      destroy() {
        abort.abort();
        cancelAnimationFrame(raf);
        input.destroy();
        view.dispose();
        link?.close();
        wake?.release().catch(() => {});
        if (document.fullscreenElement) {
          screen.orientation?.unlock?.();
          document.exitFullscreen().catch(() => {});
        }
        root.textContent = '';
      },
    };
  }

  lobby();
  return {
    back: () => !left && !!match?.back(),
    destroy() {
      lifetime.abort();
      match?.destroy();
      match = null;
      root.textContent = '';
    },
  };
}
