// Shell shared by the flat two-phone games: pairing, menu, result, rematch and lost connections.
// A game only writes its rules and screen:
//
//   export default twoPhoneGame({ id, name, icon, rule, control, help }, { version, css, create });
//
//   create(api) builds the round inside api.el and returns { message(m), freeze(on), destroy() }.
//   api.mine         0 host (blue), 1 guest (red)
//   api.round        1, 2, 3... use it to alternate who starts
//   api.random()     same sequence on both phones: never use it for secrets
//   api.send(m, d)   m needs a string `t` without the "duo-" prefix; d = true for droppable realtime data
//   api.end(w, text) winner 0, 1 or -1 for a draw; if both phones decide at once, the host's word counts
//   message(m)       from the other phone: untrusted, check every field and never insert it as HTML
//   freeze(on)       the other phone is silent (true) or back (false): stop clocks meanwhile
//   menu(open)       optional: the match menu was opened or closed
//
//   Also optional: coop (winner 1 = the team won, 0 = it lost) and connect (in place of pair(); a link
//   with `solo` set is practice on one phone). duo3d.js builds on this for real-time 3D.
import { sfx, swallowClick, unlockAudio } from './engine.js';
import { pair } from './net.js';

const SILENT = 1500;
const CSS = `
#play .duo { position: absolute; inset: 0; display: flex; flex-direction: column; background: var(--bg); }
.duo-bar { flex: none; display: flex; align-items: center; justify-content: space-between; min-height: 44px; padding: 0 10px; background: var(--panel); font-weight: 800; font-size: 14px; border-bottom: 3px solid var(--blue); }
.duo-bar.guest { border-color: var(--red); }
.duo-bar span { white-space: nowrap; }
.duo-bar button { min-width: 48px; min-height: 40px; }
.duo-game { flex: 1; min-height: 0; position: relative; }
.duo-panel { position: absolute; inset: 0; z-index: 5; overflow-y: auto; display: flex; background: #0b0c1ae8; }
#play .duo-panel, #play .duo-panel * { touch-action: pan-y; }
.duo-box { margin: auto; width: min(100%, 360px); padding: 16px; display: flex; flex-direction: column; gap: 12px; text-align: center; }
.duo-box h2 { font-size: 26px; font-weight: 900; }
.duo-box p { font-size: 15px; line-height: 1.4; }
.duo-box button { min-height: 52px; font-weight: 800; }
.duo-box .big { background: #2fbf71; font-size: 18px; }
`;

/** Browsers may skip `click` for a tap right after a drag, so buttons act on pointerup. Click covers the keyboard. */
function onTap(button, run) {
  let down = null;
  button.addEventListener('pointerdown', (e) => { down = e.pointerId; });
  button.addEventListener('pointercancel', () => { down = null; });
  button.addEventListener('pointerup', (e) => {
    const mine = down === e.pointerId;
    down = null;
    if (mine && button.contains(document.elementFromPoint(e.clientX, e.clientY))) { swallowClick(); run(); }
  });
  button.addEventListener('click', (e) => e.detail === 0 && run());
}

/** Small seeded generator (mulberry32), so both phones can deal the same public things. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A result from the other phone, or null. */
export function validOver(m, round) {
  return m.n === round && [-1, 0, 1].includes(m.w) && typeof m.d === 'string' && m.d.length <= 120 ? { winner: m.w, detail: m.d } : null;
}

export function twoPhoneGame(def, game) {
  return { ...def, launch: (root, options) => launch(root, options, def, game) };
}

function launch(root, { onExit, onHelp }, def, { version, css = '', create, coop, connect: open = pair }) {
  const style = document.createElement('style');
  style.textContent = CSS + css;
  document.head.append(style);
  const lifetime = new AbortController();
  const opt = { signal: lifetime.signal };
  let link = null;
  let game = null;
  let round = 0;
  let result = null;
  let wants = [false, false]; // rematch: me, rival
  let wins = [0, 0];
  let menu = false;
  let frozen = false;
  let left = false;
  let wake = null;
  let panel = null;
  let mine = 0;

  const exit = () => { left = true; onExit(); };
  const lockScreen = async () => { try { wake = await navigator.wakeLock?.request('screen'); } catch { /* optional */ } };

  /** `lines` are plain text. `actions` is a list of [label, handler, primary]. */
  function show(title, lines, actions) {
    panel?.remove();
    panel = document.createElement('div');
    panel.className = 'duo-panel';
    const box = document.createElement('div');
    box.className = 'duo-box';
    const add = (tag, text) => box.appendChild(Object.assign(document.createElement(tag), { textContent: text }));
    add('h2', title);
    lines.filter(Boolean).forEach((line) => add('p', line));
    for (const [label, run, primary] of actions) {
      const b = add('button', label);
      if (primary) b.className = 'big';
      onTap(b, () => { unlockAudio(); run(); });
    }
    panel.append(box);
    (root.querySelector('.duo') || root).append(panel);
  }
  const hide = () => { panel?.remove(); panel = null; };

  function endRound() {
    game?.destroy();
    game = null;
  }

  async function connect() {
    endRound();
    root.textContent = '';
    panel = null;
    link = await open(root, { app: def.id, version, title: def.name, signal: lifetime.signal });
    if (lifetime.signal.aborted) return link?.close();
    if (!link) return exit();
    mine = link.role === 'host' ? 0 : 1;
    round = 0;
    wins = [0, 0];
    result = null;
    menu = false;
    frozen = false;
    root.innerHTML = `<div class="duo"><div class="duo-bar ${link.role}"><span></span><b class="duo-note" role="status"></b><button aria-label="Match menu">II</button></div><div class="duo-game"></div></div>`;
    root.querySelector('.duo-bar span').textContent = `${def.icon} You are ${mine ? 'RED ■' : 'BLUE ●'}`;
    onTap(root.querySelector('.duo-bar button'), () => toggleMenu());
    link.on('message', receive);
    link.on('close', (reason) => {
      if (reason === 'local' || lifetime.signal.aborted) return;
      endRound();
      result = { lost: true };
      show('Match ended', [reason === 'left' ? 'The other player left.' : 'Connection lost. Check that both phones are still on the same network.'],
        [['Connect again', connect, true], ['Menu', exit]]);
    });
    lockScreen();
    if (mine) link.send({ t: 'duo-ready' });
    return undefined;
  }

  function begin(n, seed) {
    endRound();
    round = n;
    result = null;
    wants = [false, false];
    menu = false;
    hide();
    const el = root.querySelector('.duo-game');
    el.textContent = '';
    const current = () => round === n && !result;
    game = create({
      el, mine, round: n, random: seeded(seed),
      send: (m, droppable) => current() && link.send({ ...m, n }, droppable),
      end(winner, detail = '') {
        if (!current()) return;
        link.send({ t: 'duo-over', n, w: winner, d: detail });
        finish({ winner, detail });
      },
    });
    if (frozen) game.freeze?.(true);
    sfx('go');
  }

  function finish(over) {
    if (result) wins = result.before; // the host's verdict replaces the guest's own
    const before = [...wins];
    if (over.winner >= 0) wins[over.winner]++;
    result = { ...over, before };
    menu = false;
    sfx('win');
    showResult();
  }
  function showResult() {
    const title = result.winner < 0 ? 'DRAW!'
      : coop ? (result.winner ? 'YOU MADE IT!' : 'MISSION FAILED') : result.winner === mine ? 'YOU WIN!' : 'YOU LOSE';
    show(title,
      [result.detail, coop ? '' : `Matches won: you ${wins[mine]}, rival ${wins[1 - mine]}`,
        wants[0] ? 'Waiting for your rival...' : wants[1] ? 'Your rival wants a rematch.' : ''],
      [['Rematch', rematch, true], ['Menu', exit]]);
  }
  function rematch() {
    wants[0] = true;
    link.send({ t: 'duo-again', n: round });
    next();
  }
  function next() {
    if (!mine && wants[0] && wants[1]) start(round + 1);
    else showResult();
  }
  function start(n) {
    const seed = Math.floor(Math.random() * 2 ** 32);
    link.send({ t: 'duo-start', n, seed });
    begin(n, seed);
  }

  function receive(m) {
    if (m.t === 'duo-ready') { if (!mine && !round) start(1); }
    else if (m.t === 'duo-start') {
      if (mine && m.n === round + 1 && Number.isInteger(m.seed) && (!round || result)) begin(m.n, m.seed);
    } else if (m.t === 'duo-over') {
      const over = validOver(m, round);
      if (over && round && (mine || !result)) finish(over);
    } else if (m.t === 'duo-again') {
      if (m.n === round && result) { wants[1] = true; next(); }
    } else if (game && !result && m.n === round) game.message(m);
  }

  function toggleMenu() {
    if (!game || result) return;
    menu = !menu;
    game.menu?.(menu);
    if (!menu) return hide();
    show('Match menu', [link.solo ? 'Paused.' : 'The match keeps going while this is open.'],
      [['Resume', () => toggleMenu(), true], ['How to play', onHelp], ['Leave match', exit]]);
  }

  const watch = setInterval(() => {
    if (!link || !round || result) return;
    const silent = link.quiet() > SILENT;
    if (silent === frozen) return;
    frozen = silent;
    root.querySelector('.duo-note').textContent = silent ? 'Waiting...' : '';
    game?.freeze?.(silent);
  }, 250);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && link) lockScreen(); }, opt);

  connect();
  return {
    back() {
      if (left || !game || result) return false;
      toggleMenu();
      return true;
    },
    destroy() {
      lifetime.abort();
      clearInterval(watch);
      endRound();
      link?.close();
      wake?.release().catch(() => {});
      style.remove();
      root.textContent = '';
    },
  };
}
