// Screens and the match loop: lobby, party, board, rewards and results. Rules live elsewhere.
import { sfx, tone, unlockAudio } from '../engine.js';
import { pair } from '../net.js';
import { anythingLeft, decide } from './ai.js';
import { ABILITIES, CLASSES, ENEMIES, THEMES, TRAITS, TWISTS } from './data.js';
import { bossOf, dungeonFight, FIGHTS, randomCode, readCode, showCode } from './gen.js';
import { classesOf, createPeer, isOver, LINKED_SAVE_KEY, PICKS, stateOf, VERSION } from './link.js';
import { createBoard } from './render.js';
import {
  ability, active, areaOf, idx, opportunities, preview, reachable, ready, standing, targets,
} from './rules.js';
import { loadRun, newDuel, newRun, offers, SAVE_KEY, saveRun, settle, surpriseClasses } from './run.js';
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
const QUIET = 1500; // ms without a packet before saying the other phone is silent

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
  let net = null; // { link, peer } while two phones are connected
  let kept = null; // what a lost connection leaves, to carry on from
  let pairing = null; // aborts the pairing screen
  let closeGuide = null;
  const quiet = document.createElement('div');
  quiet.className = 'dd-quiet';
  quiet.setAttribute('role', 'status');
  root.append(quiet);
  const watch = setInterval(() => {
    const text = net && net.link.quiet() > QUIET ? 'Waiting for the other phone...' : '';
    if (quiet.textContent !== text) quiet.textContent = text;
  }, 250);

  // Turning the screen is for one phone shared by two people.
  const turned = (player) => el.classList.toggle('turned', !net && turnOption && player === 1);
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
  /** Drops any two-phone connection. */
  function disconnect() {
    pairing?.abort();
    pairing = null;
    const was = net;
    net = null;
    was?.link.close();
    quiet.textContent = '';
  }
  function leave() {
    game?.destroy();
    game = null;
    turned(0);
  }
  const continueButton = (run, label, act, main) => (run ? `<button class="${main ? 'dd-main' : ''}" data-act="${act}">${label} · fight ${run.fight + 1} of ${FIGHTS} · <span style="white-space:nowrap">${showCode(run.code)}</span></button>` : '');
  const dungeonPanel = (error, main) => `<div class="dd-panel"><h3>Dungeon, together</h3>
    <p>Four fights and a boss. Every code builds a different dungeon.</p>
    <button class="${main ? 'dd-main' : ''}" data-act="random">Random run</button>
    <div class="dd-row"><input type="text" maxlength="7" placeholder="CODE" aria-label="Dungeon code" autocomplete="off" autocapitalize="characters" spellcheck="false">
    <button data-act="code">Play code</button></div>
    ${error ? `<p class="dd-error" role="alert">${error}</p>` : ''}</div>`;
  const BAD_CODE = 'A code is 6 letters or numbers, like K7Q-F2M.';
  const typedCode = () => readCode(el.querySelector('input[type=text]').value);
  const DUEL_PANEL = '<div class="dd-panel"><h3>Duel, against each other</h3><p>Three heroes a side on a mirrored map.</p><button data-act="duel">Set up a duel</button></div>';

  function lobby(error = '') {
    leave();
    disconnect();
    kept = null;
    screen = 'lobby';
    const save = loadRun();
    const linked = loadRun(undefined, LINKED_SAVE_KEY);
    page(`<h2>🏮 Lantern Deep</h2><p class="dd-sub">Turn based fights for two.</p>
      ${continueButton(save, 'Continue', 'continue', true)}
      ${continueButton(linked, 'Continue two-phone run', 'linked', !save)}
      ${dungeonPanel(error, !save && !linked)}
      ${DUEL_PANEL}
      <div class="dd-panel"><h3>Two phones</h3><p>One phone each, on the same wifi or hotspot. Dungeon or duel.</p><button data-act="two">Play on two phones</button></div>
      <label class="dd-check"><input type="checkbox" ${turnOption ? 'checked' : ''}> Turn the screen to face each player</label>
      <div class="dd-row"><button data-act="help">How to play</button><button data-act="exit">Menu</button></div>`, {
      continue: () => begin({ kind: 'dungeon', run: loadRun() }),
      linked: () => begin({ kind: 'dungeon', run: loadRun(undefined, LINKED_SAVE_KEY), slot: LINKED_SAVE_KEY }),
      random: () => partyScreen('dungeon', randomCode()),
      code: () => {
        const code = typedCode();
        if (code) partyScreen('dungeon', code);
        else lobby(BAD_CODE);
      },
      duel: () => partyScreen('duel', randomCode()),
      two: () => connect(),
      help: onHelp,
      exit: onExit,
    });
    el.querySelector('input[type=checkbox]').addEventListener('change', (e) => {
      turnOption = e.target.checked;
      store(TURN_KEY, turnOption ? '1' : '0');
    });
  }

  const heroButton = (p, c, i) => `<button class="dd-hero" data-act="cycle" data-p="${p}" data-i="${i}" aria-label="${PLAYERS[p]} hero ${i + 1}: ${CLASSES[c].name}, tap to change"><i>${CLASSES[c].icon}</i>${CLASSES[c].name}</button>`;
  const nextClass = (c) => {
    const all = Object.keys(CLASSES);
    return all[(all.indexOf(c) + 1) % all.length];
  };
  const partyTitle = (kind, code) => (kind === 'duel' ? 'Duel' : `Dungeon ${showCode(code)}`);

  function partyScreen(kind, code, classes = PICKS[kind].map((l) => [...l])) {
    screen = 'party';
    turned(0);
    const side = (p) => `<div class="dd-panel dd-t${p}"><h3>${SHAPES[p]} ${PLAYERS[p]}</h3><div class="dd-row">${classes[p].map((c, i) => heroButton(p, c, i)).join('')}</div></div>`;
    page(`<h2>${partyTitle(kind, code)}</h2><p class="dd-sub">Tap a hero to change it.</p>${side(0)}${side(1)}
      <div class="dd-row"><button data-act="surprise">🎲 Surprise party</button><button data-act="guide">Hero guide</button></div>
      <button class="dd-main" data-act="start">${kind === 'duel' ? 'Start the duel' : 'Enter the dungeon'}</button>
      <button data-act="back">Back</button>`, {
      cycle: (b) => {
        const list = classes[b.dataset.p];
        list[b.dataset.i] = nextClass(list[b.dataset.i]);
        partyScreen(kind, code, classes);
      },
      surprise: () => partyScreen(kind, code, surpriseClasses(classes[0].length)),
      guide: () => guide(() => partyScreen(kind, code, classes)),
      back: () => lobby(),
      start: () => (kind === 'duel' ? begin({ kind, duel: newDuel(code, classes) }) : begin({ kind, run: newRun(code, classes), fresh: true })),
    });
  }

  // ---------- two phones ----------
  async function connect() {
    leave();
    disconnect();
    screen = 'pair';
    el.textContent = '';
    const abort = new AbortController();
    pairing = abort;
    const link = await pair(el, { app: 'lantern', version: VERSION, title: 'Lantern Deep', signal: abort.signal });
    if (abort.signal.aborted || dead) return link?.close();
    if (!link) return kept ? lostScreen() : lobby();
    const host = link.role === 'host';
    const peer = createPeer({ host, me: kept?.me, send: (m) => link.send(m), onChange: (what) => changed(peer, what) });
    net = { link, peer };
    link.on('message', (m) => peer.receive(m));
    link.on('close', (reason) => {
      if (reason !== 'local' && net?.peer === peer) lost(reason);
    });
    // The host resumes what this phone still holds; the guest waits to be told.
    if (net?.peer !== peer) return null;
    if (!host) return peer.session || peer.party ? null : partnerChoosing();
    if (kept?.session && !isOver(kept.session)) return peer.start(kept.session);
    if (kept?.party?.kind) return peer.setup(kept.party.kind, kept.party.code, kept.party.picks);
    return peer.setup(null);
  }

  /** Where this phone saves the dungeon. A guest never touches its own one-phone save. */
  function slotOf(session) {
    const before = kept?.session?.run?.code === session.run.code ? kept.session.slot : null;
    session.slot ||= before || (net && !net.peer.host ? LINKED_SAVE_KEY : SAVE_KEY);
    return session.slot;
  }
  function save(session) {
    if (session.kind === 'dungeon') saveRun(session.run, undefined, slotOf(session));
  }

  function changed(peer, what) {
    if (net?.peer !== peer) return;
    if (what === 'queue' || what === 'start') save(peer.session);
    if (what === 'start') {
      leave();
      screen = 'game';
      game = battleScreen(peer.session);
    } else if (what === 'party') {
      leave();
      // Leave the guide open; closing it shows the latest choices.
      if (screen !== 'guide') linkedParty();
    } else game?.changed(what);
  }

  function partnerChoosing() {
    screen = 'party';
    const p = 1 - net.peer.me;
    page(`<h2>Connected</h2><p class="dd-sub">You are ${PLAYERS[net.peer.me]} ${SHAPES[net.peer.me]}. ${PLAYERS[p]} ${SHAPES[p]} is choosing what to play...</p>
      <button data-act="back">Leave</button>`, { back: () => lobby() });
  }

  function linkedParty() {
    const { peer } = net;
    const { party } = peer;
    if (!party?.kind) return peer.host ? hostChoice() : partnerChoosing();
    screen = 'party';
    const me = peer.me;
    const other = 1 - me;
    const side = (p) => {
      const mine = p === me;
      const status = party.ready[p] ? '✓ Ready' : mine ? 'Tap a hero to change it' : 'Choosing...';
      return `<div class="dd-panel dd-t${p}"><h3>${SHAPES[p]} ${PLAYERS[p]} ${mine ? '(you)' : ''}</h3><div class="dd-row">${party.picks[p].map((c, i) =>
        (mine ? heroButton(p, c, i) : `<div class="dd-hero"><i>${CLASSES[c].icon}</i>${CLASSES[c].name}</div>`)).join('')}</div><p class="dd-sub">${status}</p></div>`;
    };
    const set = (list, is = false) => peer.pick(list, is);
    return page(`<h2>${partyTitle(party.kind, party.code)}</h2><p class="dd-sub">${party.kind === 'duel' ? 'You against each other.' : 'You fight side by side.'}</p>${side(me)}${side(other)}
      <div class="dd-row"><button data-act="surprise">🎲 Surprise me</button><button data-act="guide">Hero guide</button></div>
      <button class="${party.ready[me] ? '' : 'dd-main'}" data-act="ready">${party.ready[me] ? `Waiting for ${PLAYERS[other]}... tap to change` : "I'm ready"}</button>
      <button data-act="back">${peer.host ? 'Back' : 'Leave'}</button>`, {
      cycle: (b) => {
        const list = [...party.picks[me]];
        list[b.dataset.i] = nextClass(list[b.dataset.i]);
        set(list);
      },
      surprise: () => set(surpriseClasses(party.picks[me].length)[0]),
      ready: () => set(party.picks[me], !party.ready[me]),
      guide: () => guide(() => (net ? linkedParty() : lobby())),
      back: () => (peer.host ? peer.setup(null) : lobby()),
    });
  }

  function hostChoice(error = '') {
    screen = 'party';
    const { peer } = net;
    const saves = [[SAVE_KEY, 'Continue saved dungeon'], [LINKED_SAVE_KEY, 'Continue two-phone run']]
      .map(([key, label]) => ({ key, label, run: loadRun(undefined, key) })).filter((v) => v.run);
    const other = 1 - peer.me;
    page(`<h2>Two phones</h2><p class="dd-sub">You are ${PLAYERS[peer.me]} ${SHAPES[peer.me]}. Choose what you play with ${PLAYERS[other]} ${SHAPES[other]}.</p>
      ${saves.map((v, i) => continueButton(v.run, v.label, `save${i}`, !i)).join('')}
      ${dungeonPanel(error, !saves.length)}
      ${DUEL_PANEL}
      <div class="dd-row"><button data-act="help">How to play</button><button data-act="back">Leave</button></div>`, {
      ...Object.fromEntries(saves.map((v, i) => [`save${i}`, () => peer.start({ kind: 'dungeon', run: v.run, slot: v.key })])),
      random: () => peer.setup('dungeon'),
      code: () => {
        const code = typedCode();
        if (code) peer.setup('dungeon', code);
        else hostChoice(BAD_CODE);
      },
      duel: () => peer.setup('duel'),
      help: onHelp,
      back: () => lobby(),
    });
  }

  function lost(reason) {
    const { peer } = net;
    kept = { session: peer.session, me: peer.me, party: peer.party, left: reason === 'left' };
    disconnect();
    leave();
    lostScreen();
  }
  function lostScreen() {
    screen = 'lost';
    const { session } = kept;
    const solo = session?.kind === 'dungeon' && !isOver(session);
    const detail = solo ? 'The dungeon is saved on both phones.'
      : session?.kind === 'duel' && !isOver(session) ? 'The duel is kept while you stay on this screen.' : '';
    page(`<h2>${kept.left ? 'The other player left' : 'Connection lost'}</h2>
      <p class="dd-sub">${kept.left ? '' : 'Check that both phones are still on the same network. '}${detail}</p>
      <button class="dd-main" data-act="again">Connect again</button>
      ${solo ? '<button data-act="solo">Continue on this phone</button>' : ''}<button data-act="menu">Menu</button>`, {
      again: () => connect(),
      solo: () => {
        const { run, slot } = session;
        kept = null;
        begin({ kind: 'dungeon', run, slot });
      },
      menu: onExit,
    });
  }

  const abilityList = (abil) => `<ul class="dd-list">${abil.map((a) => {
    const d = ABILITIES[a];
    const tags = [d.slot === 'a' ? 'action' : 'bonus', d.uses && `${d.uses} per fight`, d.cd && `rest ${d.cd}`, d.range > 1 && `range ${d.range}`].filter(Boolean).join(', ');
    return `<li><b>${d.icon} ${d.name}</b> (${tags}). ${d.text}</li>`;
  }).join('')}</ul>`;

  function guide(close) {
    screen = 'guide';
    closeGuide = close;
    page(`<h2>Hero guide</h2>${Object.values(CLASSES).map((c) => `<div class="dd-panel"><h3>${c.icon} ${c.name}</h3>
      <p>${c.role}. Health ${c.hp}, defence ${c.def}, move ${c.speed}.</p>${abilityList(c.abil)}</div>`).join('')}
      <button class="dd-main" data-act="close">Back</button>`, { close });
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
    const peer = net?.peer || createPeer({
      session,
      onChange: () => {
        save(session);
        run();
      },
    });
    const linked = peer.linked;
    let S = stateOf(session);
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
    let introOpen = false;
    let ended = false; // the end of this fight has been shown
    let thinking = false; // a foe is about to act
    let cued = ''; // the turn already announced
    let pointed = ''; // the target last shown to the other phone
    let paused = false;
    let fast = false;
    let gate = null; // resolves when the pause menu closes
    let sel = null; // { a, at? } the ability being aimed, or { move } waiting for a second tap
    let log = [];
    let tip = '';
    let resume = null; // leaves the pause menu
    let dieTap = null;
    let toastTimer = 0;
    let panel = ''; // which modal is open
    const tags = new Map();

    const isHuman = (u) => duel || u.side === 0;
    const mine = (u) => isHuman(u) && (!linked || u.owner === peer.me);
    const seat = (p) => `${PLAYERS[p]} ${SHAPES[p]}`;
    const teamColor = (t) => ['#3b9dff', '#ff4d5e', '#a06fc0'][t];

    // ----- board -----
    function makeBoard() {
      // Red sees a duel from its own side of the table.
      board = createBoard(THREE, canvas, linked && duel && peer.me === 1 ? Math.PI : 0);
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
      // The new view lost its panel: show the end of the fight again.
      if (ended) ended = busy = false;
      return introOpen ? intro() : run();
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
        tag.className = `dd-tag dd-t${teamOf(u)}${tag.classList.contains('on') ? ' on' : ''}`;
        tag.hidden = u.dead;
        const icons = Object.keys(u.st).map((k) => STATUS[k]).join('') + (u.down !== null ? `💤${u.down}` : '');
        tag.innerHTML = `${icons ? `<span>${icons}</span>` : ''}<u><i style="width:${(100 * u.hp) / u.max}%"></i></u>`;
      }
      board.invalidate();
    }
    function placeTags() {
      for (const [id, tag] of tags) {
        if (!board.units.has(id)) continue;
        const [x, y] = board.screen(id, ENEMIES[board.units.get(id).u.type]?.boss ? 2.1 : 1.5);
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
      const person = isHuman(u);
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
        await wait(person ? 550 : 280);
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
      box.querySelectorAll('.dd-d20').forEach((d) => d.classList.add('land', ...(e.crit && !d.classList.contains('drop') ? ['crit'] : !e.hit ? ['miss'] : [])));
      if (e.crit) box.querySelector('.dd-dice').classList.add('glow');
      sfx(e.hit ? 'good' : 'bad');
      note(`${u.name} → ${target.name}: ${e.pick}+${e.bonus} vs ${e.def}, ${label.toLowerCase()}`);
      await wait(person ? 1200 : 700);
      dieTap = null;
      box.hidden = true;
    }

    // ----- playing back what the rules did -----
    /** Flying chips where something happens. Never awaited, and skipped when motion is unwanted. */
    function chips(at, colors, n, how) {
      if (at && !fast && !calm()) board.spray(at.x, at.y, colors, n, how);
    }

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
            if (e.hit && used) {
              if (e.crit) chips(board.units.get(e.on).u, ['#ffe36b', '#fff', '#ffb02e'], 18, { up: 1.6, spread: 0.9, ms: 600 });
              await show(used, { x: board.units.get(e.on).u.x, y: board.units.get(e.on).u.y });
            } else {
              chips(board.units.get(e.on).u, ['#b9bdd6', '#8c90ad'], 7, { up: 0.3, spread: 0.55, rise: 0.25, ms: 330 });
              pop(e.on, 'Miss', '#cfd2ff');
            }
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
            chips(who, ['#c9b79a', '#8f8270'], 8, { up: 0.25, spread: 0.55, rise: 0.1 });
            await board.walk(e.id, [e.to], ms(170), 0.05);
            break;
          case 'bump':
            popAt(e.x, e.y, 'Thud!', '#ffd27a');
            sfx('hit');
            chips(e, ['#c9b79a', '#fff'], 8, { up: 0.6 });
            await board.shake(e.id, ms(200));
            break;
          case 'fall':
            sfx('bad');
            popAt(e.x, e.y, 'Into the pit!', '#ffd27a');
            note(`${name} is shoved into a pit`);
            chips(e, ['#8f8270', '#5d5468'], 10, { up: 0.8, spread: 0.5, rise: 0.1, ms: 500 });
            await board.sink(e.id, e.x, e.y, ms(450));
            if (S.units[e.id].hero || ENEMIES[who.type]?.boss) board.pose(e.id);
            break;
          case 'dmg':
            who.hp = e.hp;
            delete who.st.hidden;
            pop(e.id, `-${e.n}`, COLORS[e.type] || '#fff');
            note(`${name} takes ${e.n}${e.type === 'hit' ? '' : ` ${e.type}`} damage`);
            sfx('hit');
            chips(who, e.type === 'fire' ? ['#ff8a2a', '#ffe36b'] : e.type === 'shock' ? ['#7fe8ff', '#fff'] : ['#fff', '#ffd27a'], 8, { up: 0.7, spread: 0.5 });
            syncTags();
            await board.shake(e.id, ms(220));
            break;
          case 'heal':
            who.hp = e.hp;
            delete who.st.burn;
            pop(e.id, `+${e.n}`, '#7dffa8');
            note(`${name} heals ${e.n}`);
            sfx('good');
            chips(who, ['#7dffa8', '#d9fff0'], 10, { up: -0.8, spread: 0.45, rise: 0.3, ms: 600 });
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
            chips(who, ['#7dffa8', '#ffe36b'], 12, { up: -1, spread: 0.5, rise: 0.2, ms: 600 });
            break;
          case 'die':
            if (!who.dead) {
              who.dead = true;
              note(`${name} is defeated`);
              if (!e.pit) {
                chips(who, ['#b08ac8', '#5d4a70', '#e7d7ff'], 14, { up: -0.7, spread: 0.6, rise: 0.25, ms: 620 });
                await board.sink(e.id, who.x, who.y, ms(300));
              }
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
            chips(e, ['#ffe36b', '#ff8a2a', '#5a4a48'], 24, { up: 1.8, spread: 1.6, ms: 650 });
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
            chips(e, ['#c08a48', '#84562a'], 12, { up: 1.2, spread: 0.7 });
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
      if (u) board.highlight([], [activeRing(u)]);
      spotlight(id);
    }
    const activeRing = (u) => ({ x: u.x, y: u.y, color: '#ffe36b', size: 1.22, pool: true });
    /** The arrow over the health bar of whoever is acting. */
    function spotlight(id) {
      for (const [other, tag] of tags) tag.classList.toggle('on', other === id);
    }
    function marks() {
      const u = active(S);
      const fills = [];
      const rings = S.over ? [] : [activeRing(u)];
      spotlight(S.over ? null : u.id);
      for (const p of S.pending) fills.push({ x: p.x, y: p.y, color: '#b06bd6', size: 0.4 });
      if (peer.aim && !mine(u)) rings.push({ x: peer.aim.x, y: peer.aim.y, color: '#ffffff', size: 1.15 });
      if (busy || S.over || !mine(u)) return board.highlight(fills, rings);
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
      const turn = !linked || !isHuman(u) ? `${who}'s turn` : mine(u) ? `Your turn: ${u.name}` : `Waiting for ${PLAYERS[u.owner]}: ${u.name}`;
      $('.dd-who b').textContent = turn;
      // Two phones have no room for both: this player's colour matters more than the unit's class.
      $('.dd-who small').textContent = `${linked ? `You ${SHAPES[peer.me]}` : unitKind(u)} · round ${S.round}${duel ? '' : ` · fight ${session.run.fight + 1}/${FIGHTS}`}`;
      el.classList.toggle('dd-mine', linked && mine(u) && !S.over);
      const order = [...S.order.slice(S.turn), ...S.order.slice(0, S.turn)].map((i) => S.units[i]).filter((v) => !v.dead);
      const now = order.indexOf(S.units[u.id]);
      const list = [...order.slice(now), ...order.slice(0, now)].slice(0, 9);
      $('.dd-order').innerHTML = list.map((v, i) => `<button class="dd-chip dd-t${teamOf(v)}${i ? '' : ' on'}${standing(v) ? '' : ' out'}" data-id="${v.id}" aria-label="${v.name}">${unitIcon(v)}</button>`).join('');
      $('.dd-order').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => unitInfo(S.units[b.dataset.id])));
    }

    const unitLine = (u) => `HP ${u.hp}/${u.max} · Defence ${u.def} · Move ${u.speed}${Object.keys(u.st).map((k) => ` · ${STATUS[k]} ${STATUS_NAME[k].split(' (')[0]}`).join('')}`;

    function footer() {
      bottom.classList.remove('confirm');
      if (S.over && (ended || !busy)) return fill(bottom, '<div class="dd-info">The fight is over.</div>', {});
      const u = active(S);
      if (busy || !mine(u)) {
        const text = !isHuman(u) ? `${u.name} is acting...` : mine(u) ? '' : `Waiting for ${seat(u.owner)}: ${u.name}`;
        const skip = busy || !isHuman(u) ? '<div class="dd-acts"><button data-act="skip">Speed up ⏩</button></div>' : '';
        return fill(bottom, `<div class="dd-info">${text}</div>${skip}`, { skip: hurry });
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
      $('.dd-undo').hidden = busy || !session.undo.length || !mine(u);
      if (linked && mine(u)) {
        const at = sel?.at ? `${sel.at.x},${sel.at.y}` : '';
        if (at !== pointed) peer.point(sel?.at);
        pointed = at;
      }
      if (busy || S.over || !mine(u) || sel) return;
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

    // The peer applies it, saves, and hands it back through run().
    function act(action) {
      if (!busy && !over) peer.submit(action);
    }

    /** Plays one applied action, from this phone, the other one or a foe. */
    async function playItem(item) {
      S = item.state;
      if (item.action.t === 'take') return afterTake();
      busy = true;
      sel = null;
      tip = '';
      if (item.action.t !== 'undo') {
        refresh();
        await play(item.events);
        if (over) return null;
      }
      busy = false;
      sync();
      return run();
    }

    function afterTake() {
      if (S.over) {
        if (session.run.phase === 'reward') rewards();
        return run();
      }
      ended = false;
      log = [];
      sel = null;
      close();
      loadMap();
      busy = true;
      refresh();
      busy = false; // the next fight starts from the intro card
      return intro();
    }

    /** Plays what is waiting, then lets the foes act until a person has to decide something. */
    async function run() {
      if (over || busy || introOpen || !board) return null;
      if (S.over && !ended) return finish();
      const item = peer.next();
      if (item) return playItem(item);
      if (S.over) return null;
      const u = active(S);
      if (mine(u)) {
        turned(u.owner);
        fast = false;
        const turn = `${session.run?.fight}:${S.round}:${S.turn}`;
        if (linked && cued !== turn) {
          cued = turn;
          toast('Your turn!', 1300);
          sfx('go');
          navigator.vibrate?.(120);
        }
        return refresh();
      }
      refresh();
      // Only the host moves the foes, so the two phones never decide apart.
      if (isHuman(u) || !peer.host || thinking) return null;
      thinking = true;
      await (fast || calm() ? sleep(60) : sleep(260));
      await unpaused();
      thinking = false;
      if (over || busy || introOpen || S !== stateOf(session)) return run();
      return peer.foe(decide(S));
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
      // Two phones do not stop for one of them: the other would be left waiting.
      paused = !linked;
      const note = [linked ? 'The match keeps going while this is open.' : '', duel ? '' : `Dungeon ${showCode(session.run.code)}. It saves by itself.`].join(' ').trim();
      return dialog('pause', `<h2>${linked ? 'Match menu' : 'Paused'}</h2>${note ? `<p class="dd-sub">${note}</p>` : ''}
        <button class="dd-main" data-act="resume">Resume</button><button data-act="help">How to play</button>
        <button data-act="quit">${linked ? 'Leave match' : duel ? 'Quit the duel' : 'Save and quit'}</button>`, {
        resume,
        help: onHelp,
        quit: () => {
          if (!duel) save(session);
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
      introOpen = true;
      turned(0);
      const go = () => {
        introOpen = false;
        close();
        run();
      };
      const foes = S.units.filter((u) => u.side === 1 && !u.dead);
      if (duel) {
        return dialog('intro', `<h2>The duel begins</h2><p class="dd-sub">${THEMES[session.duel.theme].name}. ${PLAYERS[S.first]} moves first; ${PLAYERS[1 - S.first]} starts inspired.</p>
          <p class="dd-sub">After round ${S.cap} the edges give way. Round ${S.hard} is the last.</p>
          <button class="dd-main" data-act="go">Fight!</button>`, { go });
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
        <button class="dd-main" data-act="go">Begin</button>`, { go });
    }

    function rewards() {
      const r = session.run;
      const player = linked ? peer.me : r.picked[0] ? 1 : 0;
      const other = 1 - player;
      const partner = `${seat(other)}: ${r.heroes.filter((h) => h.owner === other).map((h) => h.name).join(' and ')}`;
      turned(player);
      const quit = () => lobby();
      const leaveButton = `<button data-act="quit">${linked ? 'Leave match (the run is saved)' : 'Save and quit'}</button>`;
      if (r.picked[player]) {
        return dialog('reward', `<h2>Reward taken</h2><p class="dd-sub">Waiting for ${partner} to pick...</p>${leaveButton}`, { quit });
      }
      const cards = offers(r, player);
      return dialog('reward', `<h2>${SHAPES[player]} ${PLAYERS[player]}, pick a reward</h2><p class="dd-sub">Fight ${r.fight + 1} won. Your heroes rest and recover.</p>
        ${linked && r.picked[other] ? `<p class="dd-sub dd-gold">${seat(other)} has picked.</p>` : ''}
        ${cards.map((c, i) => {
    const h = r.heroes[c.hero];
    return `<button class="dd-card dd-t${player}" data-act="take" data-n="${i}" style="border-left:6px solid var(--team)"><i>${c.icon}</i><span>${c.title}
          <small>${c.text}</small><small>${CLASSES[h.cls].icon} for ${h.name} the ${CLASSES[h.cls].name}</small></span></button>`;
  }).join('')}${leaveButton}`, {
        take: (b) => {
          if (peer.pending) return;
          sfx('good');
          act({ t: 'take', n: Number(b.dataset.n) });
        },
        quit,
      });
    }

    function finish() {
      busy = true;
      ended = true;
      refresh();
      sfx('win');
      if (!duel) {
        settle(session.run);
        save(session);
        if (session.run.phase === 'reward') {
          busy = false; // the other player's pick must still arrive
          rewards();
          return run();
        }
      }
      return endScreen();
    }

    function endScreen() {
      turned(0);
      const [me, them] = peer.wants;
      const status = !linked ? '' : me ? (me === them ? 'Starting...' : them ? `You and ${PLAYERS[1 - peer.me]} chose differently. Agree on one.` : `Waiting for ${seat(1 - peer.me)}...`)
        : them ? `${seat(1 - peer.me)} wants ${them === 'same' ? (duel ? 'a rematch' : 'the same dungeon again') : (duel ? 'a new duel' : 'a new dungeon')}.` : '';
      const buttons = (again, fresh) => `${status ? `<p class="dd-sub dd-gold" role="status">${status}</p>` : ''}
        <button class="dd-main" data-act="again">${again}</button><button data-act="fresh">${fresh}</button><button data-act="lobby">${linked ? 'Menu' : 'Lobby'}</button>`;
      const classes = classesOf(session);
      const acts = (again, fresh) => ({
        again: () => (linked ? peer.want('same') : again()),
        fresh: () => (linked ? peer.want('new') : fresh()),
        lobby: () => lobby(),
      });
      if (duel) {
        const w = S.over.winner;
        const { code } = session.duel;
        return dialog('end', `<h2 class="${w < 0 ? '' : 'dd-gold'}">${w < 0 ? 'Draw!' : !linked ? `${seat(w)} wins!` : w === peer.me ? 'You win!' : `${seat(w)} wins`}</h2><p class="dd-sub">${S.over.why} · round ${S.round}</p>
          ${buttons('Rematch on the same map', 'New duel')}`,
        acts(() => restart({ kind: 'duel', duel: newDuel(code, classes, randomCode()) }), () => partyScreen('duel', randomCode(), classes)));
      }
      const r = session.run;
      const won = r.phase === 'won';
      return dialog('end', `<h2 class="${won ? 'dd-gold' : 'dd-bad'}">${won ? 'Victory!' : 'The party falls'}</h2>
        <p class="dd-sub">${won ? `${ENEMIES[bossOf(r.code)].name} is beaten and the lantern burns on.` : `${S.over.why} in fight ${r.fight + 1} of ${FIGHTS}.`}</p>
        <div class="dd-panel"><p class="dd-sub">Dungeon code</p><h2>${showCode(r.code)}</h2></div>
        ${buttons('Same dungeon again', 'New dungeon')}`,
      acts(() => restart({ kind: 'dungeon', run: newRun(r.code, classes), fresh: true }), () => partyScreen('dungeon', randomCode(), classes)));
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
      if (!at || !mine(u) || peer.pending) return null;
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
      if (busy || !session.undo.length) return;
      tapSound();
      act({ t: 'undo' });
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
      if (!duel) save(session);
      if (!duel && session.run.phase === 'reward') {
        ended = true;
        refresh();
        busy = false;
        rewards();
        run();
        return;
      }
      if (!S.over && (duel || session.fresh || S.round === 1)) {
        refresh();
        busy = false;
        intro();
      } else {
        busy = false;
        run();
      }
    }).catch(() => { if (!over) noGraphics(); });

    return {
      destroy,
      changed(what) {
        if (what === 'queue') run();
        else if (what === 'wants' && panel === 'end') endScreen();
        else if (what === 'aim' && board) marks();
      },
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
        closeGuide();
        return true;
      }
      if (screen === 'pair' && kept) {
        pairing.abort();
        lostScreen();
        return true;
      }
      if (screen !== 'lobby') {
        lobby();
        return true;
      }
      return false;
    },
    destroy() {
      dead = true;
      clearInterval(watch);
      disconnect();
      game?.destroy();
      game = null;
      root.textContent = '';
    },
  };
}
