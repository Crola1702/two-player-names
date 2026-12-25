// Screens and the match loop: lobby, party, board, rewards and results. Rules live elsewhere.
import { sfx, tone, unlockAudio } from '../engine.js';
import { anythingLeft, decide } from './ai.js';
import { ABILITIES, CLASSES, ENEMIES, THEMES, TRAITS, TWISTS } from './data.js';
import { bossOf, dungeonFight, FIGHTS, randomCode, readCode, showCode } from './gen.js';
import { createBoard } from './render.js';
import {
  ability, active, areaOf, idx, opportunities, preview, reachable, ready, standing, step, targets,
} from './rules.js';
import { choose, loadRun, newDuel, newRun, offers, saveRun, settle, surpriseClasses } from './run.js';
import { CSS } from './style.js';

const TURN_KEY = 'two-player-names:dungeon-turn';
const HINT_KEY = 'two-player-names:dungeon-hints';
const PLAYERS = ['Blue', 'Red'];
const SHAPES = ['●', '■'];
const HINTS = {
  move: 'Tap a lit tile to move. Orange tiles give a foe a free swing.',
  attack: 'Pick an ability, or just tap a foe next to you, to see your odds.',
  push: 'Pushes near pits, ledges, fire and barrels hurt far more.',
  down: 'A friend is down! Stand next to them and use Help Up.',
  bonus: 'You still have a bonus action before ending the turn.',
  view: 'Drag to turn the board, pinch to zoom. Hold a figure for details.',
};
const STATUS = { burn: '🔥', stun: '💫', slow: '🐌', hidden: '👻', bless: '✨' };
const STATUS_NAME = { burn: 'Burning', stun: 'Stunned', slow: 'Slowed', hidden: 'Hidden', bless: 'Inspired (+2 to hit)' };
const COLORS = { fire: '#ff8a2a', shock: '#7fe8ff', hit: '#ffffff', fall: '#ffd27a' };

const store = (key, value) => {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch { /* private mode */ }
  return null;
};
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const unitIcon = (u) => (CLASSES[u.type] || ENEMIES[u.type]).icon;
const unitKind = (u) => (CLASSES[u.type] || ENEMIES[u.type]).name;
const teamOf = (u) => (u.owner === null ? 2 : u.owner);
const pct = (p) => `${Math.round(p * 100)}%`;
const round = (n) => Math.round(n * 10) / 10;

export function launch(root, { onExit, onHelp }) {
  if (!document.getElementById('dd-css')) document.head.insertAdjacentHTML('beforeend', `<style id="dd-css">${CSS}</style>`);
  root.textContent = '';
  const el = document.createElement('div');
  el.className = 'dd';
  root.append(el);
  let turnOption = store(TURN_KEY) === '1';
  let seen = new Set((store(HINT_KEY) || '').split(','));
  let game = null; // the running battle screen
  let screen = 'lobby';
  let dead = false;

  const turned = (player) => el.classList.toggle('turned', turnOption && player === 1);
  const tapSound = () => {
    unlockAudio();
    sfx('tap');
  };

  /** Fills `box` with html and wires every [data-act] button to `acts`. */
  function fill(box, html, acts) {
    box.innerHTML = html;
    box.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => {
      tapSound();
      acts[b.dataset.act]?.(b);
    }));
  }
  const page = (html, acts) => fill(el, `<div class="dd-scroll"><div class="dd-col">${html}</div></div>`, acts);

  // ---------- lobby and party ----------
  function lobby(error = '') {
    game?.destroy();
    game = null;
    screen = 'lobby';
    turned(0);
    const save = loadRun();
    page(`<h2>🏮 Lantern Deep</h2><p class="dd-sub">Turn based fights for two on one phone.</p>
      ${save ? `<button class="dd-main" data-act="continue">Continue · fight ${save.fight + 1} of ${FIGHTS} · ${showCode(save.code)}</button>` : ''}
      <div class="dd-panel"><h3>Dungeon, together</h3>
        <p>Four fights and a boss. Every code builds a different dungeon.</p>
        <button class="${save ? '' : 'dd-main'}" data-act="random">Random run</button>
        <div class="dd-row"><input type="text" maxlength="7" placeholder="CODE" aria-label="Dungeon code" autocomplete="off" autocapitalize="characters" spellcheck="false">
        <button data-act="code">Play code</button></div>
        ${error ? `<p class="dd-error" role="alert">${error}</p>` : ''}</div>
      <div class="dd-panel"><h3>Duel, against each other</h3><p>Three heroes a side on a mirrored map.</p><button data-act="duel">Set up a duel</button></div>
      <label class="dd-check"><input type="checkbox" ${turnOption ? 'checked' : ''}> Turn the screen to face each player</label>
      <div class="dd-row"><button data-act="help">How to play</button><button data-act="exit">Menu</button></div>`, {
      continue: () => begin({ kind: 'dungeon', run: loadRun() }),
      random: () => partyScreen('dungeon', randomCode()),
      code: () => {
        const code = readCode(el.querySelector('input[type=text]').value);
        if (code) partyScreen('dungeon', code);
        else lobby('A code is 6 letters or numbers, like K7Q-F2M.');
      },
      duel: () => partyScreen('duel', randomCode()),
      help: onHelp,
      exit: onExit,
    });
    el.querySelector('input[type=checkbox]').addEventListener('change', (e) => {
      turnOption = e.target.checked;
      store(TURN_KEY, turnOption ? '1' : '0');
    });
  }

  function partyScreen(kind, code, classes = kind === 'duel' ? [['bulwark', 'prowler', 'lampkeeper'], ['bulwark', 'sparkwright', 'lampkeeper']] : [['bulwark', 'lampkeeper'], ['prowler', 'sparkwright']]) {
    screen = 'party';
    turned(0);
    const all = Object.keys(CLASSES);
    const side = (p) => `<div class="dd-panel dd-t${p}"><h3>${SHAPES[p]} ${PLAYERS[p]}</h3><div class="dd-row">${classes[p].map((c, i) =>
      `<button class="dd-hero" data-act="cycle" data-p="${p}" data-i="${i}" aria-label="${PLAYERS[p]} hero ${i + 1}: ${CLASSES[c].name}, tap to change"><i>${CLASSES[c].icon}</i>${CLASSES[c].name}</button>`).join('')}</div></div>`;
    page(`<h2>${kind === 'duel' ? 'Duel' : `Dungeon ${showCode(code)}`}</h2><p class="dd-sub">Tap a hero to change it.</p>${side(0)}${side(1)}
      <div class="dd-row"><button data-act="surprise">🎲 Surprise party</button><button data-act="guide">Hero guide</button></div>
      <button class="dd-main" data-act="start">${kind === 'duel' ? 'Start the duel' : 'Enter the dungeon'}</button>
      <button data-act="back">Back</button>`, {
      cycle: (b) => {
        const list = classes[b.dataset.p];
        list[b.dataset.i] = all[(all.indexOf(list[b.dataset.i]) + 1) % all.length];
        partyScreen(kind, code, classes);
      },
      surprise: () => partyScreen(kind, code, surpriseClasses(classes[0].length)),
      guide: () => guide(kind, code, classes),
      back: () => lobby(),
      start: () => (kind === 'duel' ? begin({ kind, code, classes, duel: newDuel(code, classes) }) : begin({ kind, run: newRun(code, classes), fresh: true })),
    });
  }

  const abilityList = (abil) => `<ul class="dd-list">${abil.map((a) => {
    const d = ABILITIES[a];
    const tags = [d.slot === 'a' ? 'action' : 'bonus', d.uses && `${d.uses} per fight`, d.cd && `rest ${d.cd}`, d.range > 1 && `range ${d.range}`].filter(Boolean).join(', ');
    return `<li><b>${d.icon} ${d.name}</b> (${tags}). ${d.text}</li>`;
  }).join('')}</ul>`;

  function guide(kind, code, classes) {
    screen = 'guide';
    const close = () => partyScreen(kind, code, classes);
    page(`<h2>Hero guide</h2>${Object.values(CLASSES).map((c) => `<div class="dd-panel"><h3>${c.icon} ${c.name}</h3>
      <p>${c.role}. Health ${c.hp}, defence ${c.def}, move ${c.speed}.</p>${abilityList(c.abil)}</div>`).join('')}
      <button class="dd-main" data-act="close">Back</button>`, { close });
    guide.close = close;
  }

  function begin(session) {
    if (session.kind === 'dungeon' && !session.run) return lobby('That save could not be read.');
    screen = 'game';
    game = battleScreen(session);
    return null;
  }

  // ---------- the battle ----------
  function battleScreen(session) {
    const duel = session.kind === 'duel';
    let S = duel ? session.duel.state : session.run.battle;
    const themeId = () => (duel ? session.duel.theme : dungeonFight(session.run.code, session.run.fight).theme);
    el.innerHTML = `<header class="dd-top"><div class="dd-who" role="status"><b></b><small></small></div>
        <button data-k="log" aria-label="Combat log">📜</button><button data-k="pause" aria-label="Pause">II</button></header>
      <div class="dd-order"></div>
      <div class="dd-field"><canvas aria-label="Battle board"></canvas><div class="dd-tags"></div><div class="dd-toast" aria-live="polite"></div>
<button class="dd-undo" hidden>↶ Undo move</button><button class="dd-view" aria-label="Reset the view">⌖</button><div class="dd-die" hidden></div></div>
      <footer class="dd-bottom"></footer><div class="dd-modal" hidden></div>`;
    const $ = (s) => el.querySelector(s);
    const field = $('.dd-field');
    const tagBox = $('.dd-tags');
    const bottom = $('.dd-bottom');
    const modal = $('.dd-modal');
    let canvas = $('canvas');
    let board = null;
    let THREE = null;
    let over = false; // the screen is closing
    let busy = true;
    let paused = false;
    let fast = false;
    let gate = null; // resolves when the pause menu closes
    let sel = null; // { a, at? } the ability being aimed, or { move } waiting for a second tap
    let undo = [];
    let log = [];
    let tip = '';
    let resume = null; // leaves the pause menu
    let dieTap = null;
    let toastTimer = 0;
    let panel = ''; // which modal is open
    const tags = new Map();

    const isHuman = (u) => duel || u.side === 0;
    const teamColor = (t) => ['#3b9dff', '#ff4d5e', '#a06fc0'][t];

    // ----- board -----
    function makeBoard() {
      board = createBoard(THREE, canvas);
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        if (over) return;
        dialog('lost', `<h2>The 3D view stopped</h2><p>${duel ? 'The duel is kept here.' : 'Your run is saved.'} Waiting for the phone to give the graphics back.</p>
          <button class="dd-main" data-act="rebuild">Restart view</button><button data-act="quit">Back to the lobby</button>`, { rebuild, quit: () => lobby() });
      });
      canvas.addEventListener('webglcontextrestored', () => {
        if (panel === 'lost') rebuild();
      });
      gestures(canvas);
      board.onDraw(placeTags);
    }
    function rebuild() {
      const old = canvas;
      canvas = document.createElement('canvas');
      canvas.setAttribute('aria-label', 'Battle board');
      old.replaceWith(canvas);
      board?.dispose();
      board = null;
      try {
        makeBoard();
      } catch {
        return noGraphics();
      }
      close();
      loadMap();
      refresh();
      return run();
    }
    function noGraphics() {
      dialog('lost', `<h2>3D is not available</h2><p>This browser could not start WebGL. Close other tabs or try another browser.${duel ? '' : ' Your run is saved.'}</p>
        <button class="dd-main" data-act="quit">Back to the lobby</button>`, { quit: () => lobby() });
    }
    const resize = () => board?.resize(field.clientWidth, field.clientHeight, devicePixelRatio || 1);
    const observer = new ResizeObserver(resize);
    observer.observe(field);

    function loadMap() {
      board.setMap(S.tiles, THEMES[themeId()], S.warn, S.collapse);
      board.setDark(S.twist === 'dark');
      board.setUnits(S.units);
      resize();
      syncTags();
    }
    function sync() {
      if (!board) return;
      board.setProps(S.tiles, S.warn, S.collapse);
      for (const u of S.units) {
        const e = board.units.get(u.id);
        if (!e) board.addUnit(u);
        else {
          e.u = { ...u, st: { ...u.st } };
          board.pose(u.id);
        }
      }
      syncTags();
    }

    function syncTags() {
      for (const [id, tag] of tags) {
        if (!board.units.has(id)) {
          tag.remove();
          tags.delete(id);
        }
      }
      for (const [id, { u }] of board.units) {
        let tag = tags.get(id);
        if (!tag) {
          tag = document.createElement('div');
          tags.set(id, tag);
          tagBox.append(tag);
        }
        tag.className = `dd-tag dd-t${teamOf(u)}`;
        tag.hidden = u.dead;
        const icons = Object.keys(u.st).map((k) => STATUS[k]).join('') + (u.down !== null ? `💤${u.down}` : '');
        tag.innerHTML = `${icons ? `<span>${icons}</span>` : ''}<u><i style="width:${(100 * u.hp) / u.max}%"></i></u>`;
      }
      board.invalidate();
    }
    function placeTags() {
      for (const [id, tag] of tags) {
        if (!board.units.has(id)) continue;
        const [x, y] = board.screen(id, ENEMIES[board.units.get(id).u.type]?.boss ? 1.9 : 1.3);
        tag.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      }
    }

    // ----- text over the board -----
    function pop(id, text, color = '#fff') {
      const e = board.units.get(id);
      if (e) popAt(e.u.x, e.u.y, text, color);
    }
    function popAt(x, y, text, color = '#fff') {
      const [px, py] = board.project(x, y, 1.1);
      const span = document.createElement('span');
      span.className = 'dd-pop';
      span.textContent = text;
      span.style.color = color;
      span.style.transform = `translate(${px}px, ${py}px) translate(-50%, -50%)`;
      tagBox.append(span);
      setTimeout(() => span.remove(), 1100);
    }
    function toast(text, ms = 1500) {
      clearTimeout(toastTimer);
      $('.dd-toast').innerHTML = text ? `<span>${text}</span>` : '';
      if (text && ms) toastTimer = setTimeout(() => { $('.dd-toast').innerHTML = ''; }, ms);
    }
    const note = (line) => {
      log.push(line);
      if (log.length > 60) log.shift();
    };
    /** Shows a first time tip in place of the unit line until the next thing happens. */
    function hint(key) {
      if (seen.has(key)) return;
      seen.add(key);
      store(HINT_KEY, [...seen].join(','));
      tip = HINTS[key];
      footer();
    }

    // ----- the die -----
    async function showDie(e) {
      const u = board.units.get(e.id).u;
      const box = $('.dd-die');
      const mine = isHuman(u);
      const target = board.units.get(e.on).u;
      box.className = `dd-die dd-t${teamOf(u)}`;
      box.innerHTML = `<div><small>${u.name} rolls against ${target.name}</small>
        <div class="dd-dice">${e.rolls.map(() => '<div class="dd-d20 spin">?</div>').join('')}</div><b>&nbsp;</b>
        <small>${e.adv > 0 ? 'Advantage' : e.adv < 0 ? 'Disadvantage' : `${pct(e.chance)} to hit`}${e.why.length ? `: ${e.why.join(', ')}` : ''}</small><small>Tap to hurry</small></div>`;
      box.hidden = false;
      const wait = (ms) => new Promise((done) => {
        const timer = setTimeout(done, fast ? Math.min(ms, 120) : ms);
        dieTap = () => {
          clearTimeout(timer);
          done();
        };
      });
      if (!calm() && !fast) {
        tone(300, 0.04, 'square', 0.04);
        tone(380, 0.04, 'square', 0.04, 0, 100);
        await wait(mine ? 550 : 280);
      }
      let dropped = false;
      box.querySelectorAll('.dd-d20').forEach((d, i) => {
        d.classList.remove('spin');
        d.textContent = e.rolls[i];
        if (e.rolls.length > 1 && (e.rolls[i] !== e.pick || dropped)) d.classList.add('drop');
        else if (e.rolls.length > 1) dropped = true;
      });
      const [label, cls] = e.fumble ? ['FUMBLE!', 'dd-bad'] : e.crit ? ['CRITICAL HIT!', 'dd-gold'] : e.hit ? ['HIT', 'dd-good'] : ['MISS', 'dd-bad'];
      const b = box.querySelector('b');
      b.className = cls;
      b.textContent = `${e.pick} + ${e.bonus} = ${e.pick + e.bonus} vs ${e.def}: ${label}`;
      b.style.fontSize = '19px';
      sfx(e.hit ? 'good' : 'bad');
      note(`${u.name} → ${target.name}: ${e.pick}+${e.bonus} vs ${e.def}, ${label.toLowerCase()}`);
      await wait(mine ? 1200 : 700);
      dieTap = null;
      box.hidden = true;
    }

    // ----- playing back what the rules did -----
    const unpaused = () => (paused ? new Promise((done) => { gate = done; }) : null);
    async function play(events) {
      const ms = (n) => (fast || calm() ? 0 : n);
      let used = null;
      for (const e of events) {
        await unpaused();
        if (over) return;
        const who = board.units.get(e.id)?.u;
        const name = who?.name;
        switch (e.e) {
          case 'round':
            toast(`Round ${e.n}`, 1100);
            note(`Round ${e.n}`);
            break;
          case 'turn':
            fast = false;
            if (who) {
              banner(S.units[e.id]);
              if (isHuman(S.units[e.id])) turned(S.units[e.id].owner);
              highlightActive(e.id);
            }
            await board.wait(ms(220));
            break;
          case 'use': {
            const ab = ABILITIES[e.a];
            used = { ...e, ab };
            note(`${name} uses ${ab.name}`);
            pop(e.id, `${ab.icon} ${ab.name}`, '#ffe36b');
            if (!ab.roll) await show(used, e);
            else await board.wait(ms(200));
            break;
          }
          case 'roll':
            await showDie(e);
            if (e.hit && used) await show(used, { x: board.units.get(e.on).u.x, y: board.units.get(e.on).u.y });
            else pop(e.on, 'Miss', '#cfd2ff');
            break;
          case 'opportunity':
            toast('Opportunity attack!', 1100);
            used = { id: e.id, ab: ABILITIES.bite };
            note(`${name} takes a free swing`);
            break;
          case 'move':
            if (e.path.length) {
              tone(180, 0.05, 'triangle', 0.06);
              await board.walk(e.id, e.path, ms(120));
            }
            break;
          case 'leap':
            await board.walk(e.id, [e.to], ms(380), 1.2);
            break;
          case 'push':
            await board.walk(e.id, [e.to], ms(170), 0.05);
            break;
          case 'bump':
            popAt(e.x, e.y, 'Thud!', '#ffd27a');
            sfx('hit');
            await board.shake(e.id, ms(200));
            break;
          case 'fall':
            sfx('bad');
            popAt(e.x, e.y, 'Into the pit!', '#ffd27a');
            note(`${name} is shoved into a pit`);
            await board.sink(e.id, e.x, e.y, ms(450));
            if (S.units[e.id].hero || ENEMIES[who.type]?.boss) board.pose(e.id);
            break;
          case 'dmg':
            who.hp = e.hp;
            delete who.st.hidden;
            pop(e.id, `-${e.n}`, COLORS[e.type] || '#fff');
            note(`${name} takes ${e.n}${e.type === 'hit' ? '' : ` ${e.type}`} damage`);
            sfx('hit');
            syncTags();
            await board.shake(e.id, ms(220));
            break;
          case 'heal':
            who.hp = e.hp;
            delete who.st.burn;
            pop(e.id, `+${e.n}`, '#7dffa8');
            note(`${name} heals ${e.n}`);
            sfx('good');
            syncTags();
            await board.wait(ms(250));
            break;
          case 'down':
            who.down = 3;
            who.st = {};
            board.pose(e.id);
            syncTags();
            pop(e.id, 'Down!', '#ff9b9b');
            note(`${name} is down`);
            await board.wait(ms(300));
            break;
          case 'revive':
            who.down = null;
            board.pose(e.id);
            syncTags();
            pop(e.id, 'Back up!', '#7dffa8');
            break;
          case 'die':
            if (!who.dead) {
              who.dead = true;
              note(`${name} is defeated`);
              if (!e.pit) await board.sink(e.id, who.x, who.y, ms(300));
              board.pose(e.id);
              syncTags();
            }
            break;
          case 'status':
            who.st[e.s] = 1;
            pop(e.id, `${STATUS[e.s]} ${STATUS_NAME[e.s].split(' (')[0]}`, '#e7d7ff');
            if (e.s === 'hidden') board.pose(e.id);
            syncTags();
            await board.wait(ms(200));
            break;
          case 'explode':
            board.setProps(S.tiles, S.warn, S.collapse);
            sfx('boom');
            note('A barrel explodes');
            await board.burst(e.x, e.y, '#ff8a2a', 1.7, ms(420));
            break;
          case 'ignite':
            board.setProps(S.tiles, S.warn, S.collapse);
            tone(140, 0.2, 'sawtooth', 0.06, 0, 120);
            await board.wait(ms(90));
            break;
          case 'zap':
            sfx('shot');
            toast('The water is electrified!', 1100);
            await Promise.all(e.tiles.map((p) => board.burst(p.x, p.y, '#7fe8ff', 0.45, ms(350))));
            break;
          case 'break':
          case 'shrine':
            board.setProps(S.tiles, S.warn, S.collapse);
            popAt(e.x, e.y, e.e === 'break' ? 'Crack!' : 'The shrine is hit!', '#ffd75e');
            break;
          case 'spawn':
            board.addUnit(e.unit);
            syncTags();
            pop(e.unit.id, `${e.unit.name}!`, '#d9a9ff');
            await board.wait(ms(300));
            break;
          case 'text':
            popAt(e.x, e.y, e.text, '#e7d7ff');
            await board.wait(ms(250));
            break;
          case 'note':
            toast(e.text, 1600);
            note(e.text);
            await board.wait(ms(400));
            break;
          default:
        }
      }
    }
    /** The flash, projectile or lunge of an ability. */
    async function show(used, at) {
      const ms = fast || calm() ? 0 : 1;
      const u = board.units.get(used.id)?.u;
      const ab = used.ab;
      if (!u) return;
      const color = ab.element ? COLORS[ab.element] : ab.heal || ab.status === 'bless' ? '#7dffa8' : '#fff4c2';
      if (ab.leap || ab.summon) return;
      if (ab.shape === 'around' || ab.shape === 'near') {
        if (!ab.roll) await board.burst(u.x, u.y, color, ab.shape === 'near' ? 2.2 : 1.4, 380 * ms);
        else await board.lunge(used.id, at.x, at.y, 220 * ms);
      } else if (at.x === u.x && at.y === u.y) await board.burst(u.x, u.y, color, 0.7, 300 * ms);
      else if (ab.range > 1) {
        tone(520, 0.12, 'triangle', 0.08, 0, ab.element === 'shock' ? 600 : -260);
        await board.bolt([u.x, u.y], [at.x, at.y], color, 280 * ms);
        if (ab.shape === 'blast') {
          sfx('boom');
          await board.burst(at.x, at.y, color, 1.4, 360 * ms);
        }
      } else await board.lunge(used.id, at.x, at.y, 220 * ms);
    }

    // ----- highlights, header and buttons -----
    function highlightActive(id) {
      const u = board.units.get(id)?.u;
      if (u) board.highlight([], [{ x: u.x, y: u.y, color: '#ffe36b' }]);
    }
    function marks() {
      const u = active(S);
      const fills = [];
      const rings = S.over ? [] : [{ x: u.x, y: u.y, color: '#ffe36b' }];
      for (const p of S.pending) fills.push({ x: p.x, y: p.y, color: '#b06bd6', size: 0.4 });
      if (busy || S.over || !isHuman(u)) return board.highlight(fills, rings);
      if (!sel?.a) {
        for (const r of reachable(S, u).values()) {
          const risky = opportunities(S, u, r.path).length;
          fills.push({ x: r.x, y: r.y, color: risky ? '#ff9a2e' : u.side ? '#ff8d98' : '#79c4ff', size: 0.62 });
        }
        if (sel?.move) {
          for (const [x, y] of sel.move.path) fills.push({ x, y, color: '#ffffff', size: 0.34 });
          for (const o of opportunities(S, u, sel.move.path)) rings.push({ x: o.x, y: o.y, color: '#ff3b30' });
        }
      } else {
        const ab = ability(sel.a, u);
        const color = ab.aim === 'ally' || ab.heal ? '#6dff9e' : ab.leap ? '#7fe8ff' : '#ff5b4d';
        for (const t of targets(S, u, sel.a)) {
          if (ab.aim === 'tile' && !ab.leap) fills.push({ x: t.x, y: t.y, color, size: 0.3 });
          else {
            fills.push({ x: t.x, y: t.y, color, size: 0.9 });
            rings.push({ x: t.x, y: t.y, color });
          }
        }
        if (sel.at) {
          if (!ab.leap) for (const p of areaOf(S, u, sel.a, sel.at)) fills.push({ x: p.x, y: p.y, color: '#ffb02e', size: 0.96 });
          rings.push({ x: sel.at.x, y: sel.at.y, color: '#ffffff', size: 1.15 });
          for (const v of sel.info?.victims || []) {
            const w = sel.info.after.units[v.id];
            if (w.x !== S.units[v.id].x || w.y !== S.units[v.id].y) fills.push({ x: w.x, y: w.y, color: '#ffffff', size: 0.4 });
          }
        }
      }
      return board.highlight(fills, rings);
    }

    function banner(u) {
      const t = teamOf(u);
      el.style.setProperty('--team', teamColor(t));
      const who = duel ? `${PLAYERS[u.side]} ${SHAPES[u.side]} ${u.name}` : u.side ? `Foe ▲ ${u.name}` : `${PLAYERS[u.owner]} ${SHAPES[u.owner]} ${u.name}`;
      $('.dd-who b').textContent = `${who}'s turn`;
      $('.dd-who small').textContent = `${unitKind(u)} · round ${S.round}${duel ? '' : ` · fight ${session.run.fight + 1}/${FIGHTS}`}`;
      const order = [...S.order.slice(S.turn), ...S.order.slice(0, S.turn)].map((i) => S.units[i]).filter((v) => !v.dead);
      const now = order.indexOf(S.units[u.id]);
      const list = [...order.slice(now), ...order.slice(0, now)].slice(0, 9);
      $('.dd-order').innerHTML = list.map((v, i) => `<button class="dd-chip dd-t${teamOf(v)}${i ? '' : ' on'}${standing(v) ? '' : ' out'}" data-id="${v.id}" aria-label="${v.name}">${unitIcon(v)}</button>`).join('');
      $('.dd-order').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => unitInfo(S.units[b.dataset.id])));
    }

    const unitLine = (u) => `HP ${u.hp}/${u.max} · Defence ${u.def} · Move ${u.speed}${Object.keys(u.st).map((k) => ` · ${STATUS[k]} ${STATUS_NAME[k].split(' (')[0]}`).join('')}`;

    function footer() {
      bottom.classList.remove('confirm');
      if (S.over && !busy) return fill(bottom, '<div class="dd-info">The fight is over.</div>', {});
      const u = active(S);
      if (busy || !isHuman(u)) {
        return fill(bottom, `<div class="dd-info">${isHuman(u) ? '' : `${u.name} is acting...`}</div><div class="dd-acts"><button data-act="skip">Speed up ⏩</button></div>`, { skip: hurry });
      }
      if (sel?.at) return confirmPanel(u);
      const usable = u.abil.filter((a) => {
        if (a === 'aid') return ready(S, u, a) && targets(S, u, a).length;
        if (a === 'quaff') return u.uses.quaff > 0;
        return true;
      });
      const buttons = usable.map((a) => {
        const ab = ability(a, u);
        const sub = u.cd[a] ? `wait ${u.cd[a]}` : u.uses[a] === 0 ? 'used up' : `${ab.slot === 'a' ? 'action' : 'bonus'}${u.uses[a] ? ` ×${u.uses[a]}` : ''}`;
        const off = !ready(S, u, a) || !targets(S, u, a).length;
        return `<button data-act="pick" data-a="${a}" class="${sel?.a === a ? 'on' : ''}" ${off && sel?.a !== a ? 'data-off="1" style="opacity:.4"' : ''}>${ab.icon} ${ab.name}<small>${sub}</small></button>`;
      });
      const nothing = !anythingLeft(S);
      buttons.push(`<button data-act="end" class="dd-end${nothing ? ' dd-main' : ''}">End turn<small>&nbsp;</small></button>`);
      let line = tip ? `<span class="dd-gold">${tip}</span>` : `${unitLine(u)}<br>Move left ${S.move} · Action ${S.acted ? 'used' : 'ready'} · Bonus ${S.bonus ? 'used' : 'ready'}`;
      if (sel?.a) {
        const ab = ability(sel.a, u);
        line = `${ab.text}<br><span class="dd-gold">${targets(S, u, sel.a).length ? 'Tap a lit target.' : 'No target in reach.'}</span>`;
      } else if (sel?.move) {
        const by = opportunities(S, u, sel.move.path).map((o) => o.name).join(', ');
        line = `<span class="dd-bad">Leaving melee: ${by} gets a free swing.</span><br>Tap the same tile again to move.`;
      }
      return fill(bottom, `<div class="dd-info">${line}</div><div class="dd-acts${buttons.length > 6 ? ' four' : ''}">${buttons.join('')}</div>`, {
        pick: (b) => (b.dataset.off && sel?.a !== b.dataset.a ? explain(b.dataset.a) : pickAbility(b.dataset.a)),
        end: () => act({ t: 'end' }),
      });
    }
    
    function explain(a) {
      const u = active(S);
      const ab = ability(a, u);
      const why = u.cd[a] ? 'Still resting.' : u.uses[a] === 0 ? 'No uses left this fight.' : !ready(S, u, a) ? `Your ${ab.slot === 'a' ? 'action' : 'bonus action'} is already used.` : 'No target in reach. Move closer.';
      toast(`${ab.name}: ${why}`, 2000);
    }

    function pickAbility(a) {
      const u = active(S);
      sel = sel?.a === a ? null : { a };
      if (sel && ability(a, u).aim === 'self') aimAt({ x: u.x, y: u.y });
      else refresh();
      if (sel && (ABILITIES[a].push || ABILITIES[a].leap)) hint('push');
    }

    function aimAt(at) {
      sel = { a: sel.a, at, info: preview(S, sel.a, at.x, at.y) };
      refresh();
    }

    function confirmPanel(u) {
      const { a, at, info } = sel;
      const ab = ability(a, u);
      const main = info.victims.find((v) => S.units[v.id].x === at.x && S.units[v.id].y === at.y && v.info);
      let head;
      if (main) {
        head = ab.dmg ? `${pct(main.chance)} hit · ${round(main.expected)} dmg expected` : `${pct(main.chance)} to succeed`;
      } else if (ab.summon) head = 'Call for help';
      else if (ab.aim === 'foe' && !S.units.some((v) => !v.dead && v.x === at.x && v.y === at.y)) head = 'Breaks it for sure';
      else if (!info.victims.length) head = ab.leap ? 'Jump here' : ab.status === 'hidden' ? 'Slip out of sight' : ab.heal ? 'Heal' : 'Ready';
      else head = info.victims.every((v) => v.delta >= 0 && v.friend) ? 'Always works' : ab.roll ? 'Each target rolls' : 'Always hits';
      const lines = info.victims.map((v) => {
        const amount = v.info && ab.dmg ? `${v === main ? '' : `${pct(v.chance)}, `}${round(v.info.average)} on a hit` : v.delta > 0 ? `+${round(v.delta)} HP` : v.delta < 0 ? `-${round(-v.delta)} HP` : v.moved ? 'moved' : STATUS_NAME[ab.status]?.split(' (')[0] || '';
        return `<span class="${v.friend && v.delta < 0 ? 'dd-bad' : ''}">${v.name}: ${amount}${v.fate ? `, ${v.fate}` : ''}</span>`;
      });
      const why = main?.info ? [...main.info.plus.map((x) => `+ ${x}`), ...main.info.minus.map((x) => `- ${x}`), main.info.cover ? '- cover (+2 defence)' : ''].filter(Boolean) : [];
      bottom.classList.add('confirm');
      fill(bottom, `<div class="dd-info"><div>${ab.icon} ${ab.name}</div><div class="dd-odds">${head}</div>
        ${why.length ? `<div>${why.join(' · ')}</div>` : ''}<div>${[...lines, ...info.notes.map((n) => `<span class="dd-gold">${n}</span>`)].join(' · ') || ab.text}</div></div>
        <div class="dd-confirm"><button data-act="cancel">Cancel</button><button class="dd-main" data-act="ok">Confirm</button></div>`, {
        cancel: () => { sel = null; refresh(); },
        ok: () => act({ t: 'use', a, x: at.x, y: at.y }),
      });
    }

    function refresh() {
      if (!board || over) return;
      const u = active(S);
      banner(u);
      footer();
      marks();
      $('.dd-undo').hidden = busy || !undo.length || !isHuman(u);
      if (busy || S.over || !isHuman(u) || sel) return;
      if (S.units.some((v) => v.side === u.side && v.down !== null && !v.dead)) hint('down');
      else if (!seen.has('move')) hint('move');
      else if (!seen.has('attack')) hint('attack');
      else if (S.acted && !S.bonus) hint('bonus');
      else hint('view');
    }

    // ----- turns -----
    function hurry() {
      fast = true;
      board?.skip();
      dieTap?.();
    }

    async function act(action) {
      if (busy || over) return;
      const before = S;
      const r = step(S, action);
      if (!r) return;
      busy = true;
      sel = null;
      tip = '';
      S = r.state;
      if (!duel) {
        session.run.battle = S;
        saveRun(session.run);
      }
      const quiet = action.t === 'move' && r.events.every((e) => e.e === 'move');
      if (quiet) undo.push(before);
      else undo = [];
      refresh();
      await play(r.events);
      if (over) return;
      busy = false;
      sync();
      run();
    }

    /** Lets the foes play until a person has to decide something. */
    async function run() {
      if (over) return;
      if (S.over) return finish();
      const u = active(S);
      if (isHuman(u)) {
        turned(u.owner);
        fast = false;
        return refresh();
      }
      refresh();
      await (fast || calm() ? sleep(60) : sleep(260));
      await unpaused();
      if (over || busy) return null;
      return act(decide(S));
    }

    // ----- panels over the board -----
    function dialog(kind, html, acts) {
      panel = kind;
      modal.hidden = false;
      fill(modal, `<div class="dd-scroll"><div class="dd-col">${html}</div></div>`, acts);
    }
    function close() {
      panel = '';
      modal.hidden = true;
      modal.innerHTML = '';
      paused = false;
      gate?.();
      gate = null;
    }

    function pause() {
      if (panel === 'pause') return resume();
      if (panel === 'lost') return null;
      const back = panel;
      resume = () => {
        close();
        if (back === 'intro') intro();
        else if (back === 'reward') rewards();
      };
      paused = true;
      return dialog('pause', `<h2>Paused</h2>${duel ? '' : `<p class="dd-sub">Dungeon ${showCode(session.run.code)}. It saves by itself.</p>`}
        <button class="dd-main" data-act="resume">Resume</button><button data-act="help">How to play</button>
        <button data-act="quit">${duel ? 'Quit the duel' : 'Save and quit'}</button>`, {
        resume,
        help: onHelp,
        quit: () => {
          if (!duel) saveRun(session.run);
          lobby();
        },
      });
    }

    function unitInfo(u) {
      if (panel && panel !== 'info') return;
      const traits = u.traits.map((t) => TRAITS[t].name).join(', ');
      dialog('info', `<h2>${unitIcon(u)} ${u.name}</h2><p class="dd-sub">${duel || u.side === 0 ? `${PLAYERS[u.owner]} · ` : ''}${unitKind(u)}${traits ? ` · ${traits}` : ''}</p>
        <div class="dd-panel"><p>${unitLine(u)} · To hit +${u.atk}</p>${ENEMIES[u.type] ? `<p>${ENEMIES[u.type].text}</p>` : ''}${abilityList(u.abil.filter((a) => a !== 'aid'))}</div>
        <button class="dd-main" data-act="ok">Close</button>`, { ok: close });
    }
    function showLog() {
      if (panel) return;
      dialog('info', `<h2>Combat log</h2><div class="dd-panel"><ul class="dd-list">${log.slice(-25).reverse().map((l) => `<li>${l}</li>`).join('') || '<li>Nothing yet.</li>'}</ul></div>
        <button class="dd-main" data-act="ok">Close</button>`, { ok: close });
    }

    function intro() {
      turned(0);
      const foes = S.units.filter((u) => u.side === 1 && !u.dead);
      if (duel) {
        return dialog('intro', `<h2>The duel begins</h2><p class="dd-sub">${THEMES[session.duel.theme].name}. ${PLAYERS[S.first]} moves first; ${PLAYERS[1 - S.first]} starts inspired.</p>
          <p class="dd-sub">After round ${S.cap} the edges give way. Round ${S.hard} is the last.</p>
          <button class="dd-main" data-act="go">Fight!</button>`, { go: () => { close(); run(); } });
      }
      const boss = foes.find((u) => ENEMIES[u.type].boss);
      const counts = new Map();
      for (const u of foes) {
        const label = [ENEMIES[u.type].icon, ...u.traits.map((t) => TRAITS[t].name), u.name].join(' ');
        counts.set(label, (counts.get(label) || 0) + 1);
      }
      return dialog('intro', `<h2>${boss ? `Boss: ${boss.name}` : `Fight ${session.run.fight + 1} of ${FIGHTS}`}</h2>
        <p class="dd-sub">${THEMES[themeId()].name} · dungeon ${showCode(session.run.code)}</p>
        ${S.twist === 'none' ? '' : `<div class="dd-panel"><h3>Twist: ${TWISTS[S.twist].name}</h3><p>${TWISTS[S.twist].text}</p></div>`}
        <div class="dd-panel">${boss ? `<p>${ENEMIES[boss.type].text}</p>` : ''}<h3>Foes</h3><ul class="dd-list">${[...counts].map(([label, n]) => `<li>${label}${n > 1 ? ` ×${n}` : ''}</li>`).join('')}</ul></div>
        <button class="dd-main" data-act="go">Begin</button>`, { go: () => { close(); run(); } });
    }

    function rewards() {
      const r = session.run;
      const player = r.picked[0] ? 1 : 0;
      turned(player);
      const cards = offers(r, player);
      dialog('reward', `<h2>${SHAPES[player]} ${PLAYERS[player]}, pick a reward</h2><p class="dd-sub">Fight ${r.fight + 1} won. Your heroes rest and recover.</p>
        ${cards.map((c, i) => {
    const h = r.heroes[c.hero];
    return `<button class="dd-card dd-t${player}" data-act="take" data-n="${i}" style="border-left:6px solid var(--team)"><i>${c.icon}</i><span>${c.title}
          <small>${c.text}</small><small>${CLASSES[h.cls].icon} for ${h.name} the ${CLASSES[h.cls].name}</small></span></button>`;
  }).join('')}<button data-act="quit">Save and quit</button>`, {
        take: (b) => {
          const events = choose(r, player, Number(b.dataset.n));
          if (!events) return;
          sfx('good');
          saveRun(r);
          if (r.phase === 'reward') rewards();
          else {
            S = r.battle;
            undo = [];
            log = [];
            close();
            loadMap();
            refresh();
            busy = false; // the next fight starts from the intro card
            intro();
          }
        },
        quit: () => lobby(),
      });
    }

    function finish() {
      busy = true;
      refresh();
      sfx('win');
      if (duel) {
        turned(0);
        const w = S.over.winner;
        return dialog('end', `<h2 class="${w < 0 ? '' : 'dd-gold'}">${w < 0 ? 'Draw!' : `${SHAPES[w]} ${PLAYERS[w]} wins!`}</h2><p class="dd-sub">${S.over.why} · round ${S.round}</p>
          <button class="dd-main" data-act="again">Rematch on the same map</button><button data-act="fresh">New duel</button><button data-act="lobby">Lobby</button>`, {
          again: () => restart({ ...session, duel: newDuel(session.code, session.classes, randomCode()) }),
          fresh: () => partyScreen('duel', randomCode(), session.classes),
          lobby: () => lobby(),
        });
      }
      const r = session.run;
      settle(r);
      saveRun(r);
      if (r.phase === 'reward') return rewards();
      turned(0);
      const won = r.phase === 'won';
      const classes = [0, 1].map((p) => r.heroes.filter((h) => h.owner === p).map((h) => h.cls));
      return dialog('end', `<h2 class="${won ? 'dd-gold' : 'dd-bad'}">${won ? 'Victory!' : 'The party falls'}</h2>
        <p class="dd-sub">${won ? `${ENEMIES[bossOf(r.code)].name} is beaten and the lantern burns on.` : `${S.over.why} in fight ${r.fight + 1} of ${FIGHTS}.`}</p>
        <div class="dd-panel"><p class="dd-sub">Dungeon code</p><h2>${showCode(r.code)}</h2></div>
        <button class="dd-main" data-act="again">Same dungeon again</button><button data-act="fresh">New dungeon</button><button data-act="lobby">Lobby</button>`, {
        again: () => restart({ kind: 'dungeon', run: newRun(r.code, classes), fresh: true }),
        fresh: () => partyScreen('dungeon', randomCode(), classes),
        lobby: () => lobby(),
      });
    }
    function restart(next) {
      destroy();
      screen = 'game';
      game = battleScreen(next);
    }

    // ----- touch -----
    function tapTile(px, py) {
      if (busy) return hurry();
      if (S.over || panel) return null;
      const u = active(S);
      const walkable = sel?.a ? null : reachable(S, u);
      const wanted = sel?.a ? targets(S, u, sel.a) : [...walkable.values()];
      const at = board.pick(px, py, wanted);
      tip = '';
      if (!at || !isHuman(u)) return null;
      const hit = wanted.some((t) => t.x === at.x && t.y === at.y);
      if (sel?.a) {
        if (hit) return aimAt(at);
        sel = null;
        return refresh();
      }
      const other = S.units.find((v) => !v.dead && v.x === at.x && v.y === at.y);
      if (other) {
        // Shortcut: tapping a foe picks the best plain attack that reaches it.
        const a = other.side !== u.side && u.abil.find((k) => ABILITIES[k].slot === 'a' && ABILITIES[k].roll && !ABILITIES[k].shape && ready(S, u, k) && targets(S, u, k).some((t) => t.x === at.x && t.y === at.y));
        if (a) {
          sel = { a };
          return aimAt(at);
        }
        sel = null;
        refresh();
        return toast(`${other.name}: HP ${other.hp}/${other.max}, defence ${other.def}. Hold for details.`, 2200);
      }
      if (hit) {
        const dest = walkable.get(idx(at.x, at.y));
        const again = sel?.move && sel.move.x === at.x && sel.move.y === at.y;
        if (again || !opportunities(S, u, dest.path).length) return act({ t: 'move', x: at.x, y: at.y });
        sel = { move: dest };
        return refresh();
      }
      sel = null;
      return refresh();
    }

    function gestures(target) {
      const fingers = new Map();
      let moved = false;
      let long = 0;
      /** Canvas coordinates, also when the whole screen is turned around for Red. */
      const local = (e) => {
        const r = target.getBoundingClientRect();
        return el.classList.contains('turned') ? [r.right - e.clientX, r.bottom - e.clientY] : [e.clientX - r.left, e.clientY - r.top];
      };
      target.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        unlockAudio();
        target.setPointerCapture?.(e.pointerId);
        const at = local(e);
        fingers.set(e.pointerId, { at, from: at });
        moved = fingers.size > 1;
        clearTimeout(long);
        if (!moved) {
          long = setTimeout(() => {
            const t = board.pick(...at);
            const u = t && S.units.find((v) => !v.dead && v.x === t.x && v.y === t.y);
            if (u) {
              moved = true;
              unitInfo(u);
            }
          }, 500);
        }
      });
      target.addEventListener('pointermove', (e) => {
        const f = fingers.get(e.pointerId);
        if (!f) return;
        const at = local(e);
        if (!moved && Math.hypot(at[0] - f.from[0], at[1] - f.from[1]) < 10) return;
        moved = true;
        clearTimeout(long);
        const [dx, dy] = [at[0] - f.at[0], at[1] - f.at[1]];
        if (fingers.size === 1) board.control({ turn: -dx * 0.007, dz: -dy * 0.015 });
        else {
          const other = [...fingers].find(([id]) => id !== e.pointerId)[1];
          const before = Math.hypot(f.at[0] - other.at[0], f.at[1] - other.at[1]);
          const after = Math.hypot(at[0] - other.at[0], at[1] - other.at[1]);
          board.control({ zoom: before > 20 ? after / before : 1, dx: -dx * 0.008, dz: -dy * 0.008 });
        }
        f.at = at;
      });
      const up = (e) => {
        clearTimeout(long);
        const f = fingers.get(e.pointerId);
        fingers.delete(e.pointerId);
        if (f && !moved && e.type === 'pointerup') tapTile(...f.at);
      };
      target.addEventListener('pointerup', up);
      target.addEventListener('pointercancel', up);
      target.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    $('[data-k=pause]').addEventListener('click', () => { tapSound(); pause(); });
    $('[data-k=log]').addEventListener('click', () => { tapSound(); showLog(); });
    $('.dd-view').addEventListener('click', () => { tapSound(); board?.reset(); });
    $('.dd-die').addEventListener('pointerdown', () => dieTap?.());
    $('.dd-undo').addEventListener('click', () => {
      if (busy || !undo.length) return;
      tapSound();
      S = undo.pop();
      sel = null;
      if (!duel) {
        session.run.battle = S;
        saveRun(session.run);
      }
      sync();
      refresh();
    });

    function destroy() {
      over = true;
      observer.disconnect();
      clearTimeout(toastTimer);
      gate?.();
      dieTap?.();
      board?.dispose();
      board = null;
    }

    // ----- start -----
    dialog('loading', '<p class="dd-sub">Lighting the lanterns...</p>', {});
    import('../vendor/three.min.js').then((lib) => {
      if (over || dead) return;
      THREE = lib;
      try {
        makeBoard();
      } catch {
        noGraphics();
        return;
      }
      loadMap();
      close();
      busy = false;
      if (!duel) saveRun(session.run);
      if (!duel && session.run.phase === 'reward') {
        busy = true;
        refresh();
        rewards();
        return;
      }
      if (duel || session.fresh || S.round === 1) {
        busy = true;
        refresh();
        busy = false;
        intro();
      } else run();
    }).catch(() => { if (!over) noGraphics(); });

    return {
      destroy,
      back() {
        if (panel === 'info') close();
        else if (panel === 'end' || panel === 'lost') lobby();
        else if (panel !== 'loading') pause();
        else lobby();
        return true;
      },
    };
  }

  lobby();
  return {
    back() {
      if (game) return game.back();
      if (screen === 'guide') {
        guide.close();
        return true;
      }
      if (screen === 'party') {
        lobby();
        return true;
      }
      return false;
    },
    destroy() {
      dead = true;
      game?.destroy();
      game = null;
      root.textContent = '';
    },
  };
}
