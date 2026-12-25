// Shell: menu, how-to, instructions, pause, result, scores and PWA install.
import { runGame, unlockAudio, setMuted, isMuted, NAMES, swallowClick } from './engine.js';
import { GAMES, GROUPS } from './games/index.js';

const $ = (s) => document.querySelector(s);
const menu = $('#menu');
const play = $('#play');
const overlay = $('#overlay');
const help = $('#help');
const SCORE_KEY = 'two-player-names:score';
let score = [0, 0];
try {
  const saved = JSON.parse(localStorage.getItem(SCORE_KEY));
  if (Array.isArray(saved) && saved.every(Number.isFinite)) score = saved;
} catch { /* private mode or corrupted value: start at zero */ }
const save = () => { try { localStorage.setItem(SCORE_KEY, JSON.stringify(score)); } catch { /* ignore */ } };
const showScore = () => { $('#s1').textContent = score[0]; $('#s2').textContent = score[1]; };

let runner = null;
let current = null;
let anywhere = null; // what a tap on the empty part of the overlay does

/**
 * A button press that works with any finger (`click` only fires for the first one) and never fires
 * for a press that began on whatever was on screen before.
 */
function onTap(root, run) {
  const downs = new Map();
  root.addEventListener('pointerdown', (e) => downs.set(e.pointerId, e.target.closest('button') || root));
  root.addEventListener('pointercancel', (e) => downs.delete(e.pointerId));
  root.addEventListener('pointerup', (e) => {
    const start = downs.get(e.pointerId);
    downs.delete(e.pointerId);
    const end = document.elementFromPoint(e.clientX, e.clientY);
    if (start && root.contains(end) && (end.closest('button') || root) === start) { swallowClick(); run(start); }
  });
  // Keyboard and assistive technology send a click without a pointer.
  root.addEventListener('click', (e) => e.detail === 0 && run(e.target.closest('button') || root));
}

const tile = (id) => {
  const g = GAMES.find((x) => x.id === id);
  return `<button data-id="${g.id}"><i aria-hidden="true">${g.icon}</i><span>${g.name}</span></button>`;
};
$('#grid').innerHTML = GROUPS.map((g) => `<section${g.online ? ' class="online"' : ''}><h2>${g.title}</h2>${g.note ? `<p>${g.note}</p>` : ''}
  <div>${g.ids.map(tile).join('')}</div></section>`).join('');
showScore();

function hideOverlay() {
  overlay.hidden = true;
  overlay.innerHTML = '';
  anywhere = null;
}
/** Same content twice, the top copy rotated for player 2 (unless each player has their own phone). */
function showOverlay(body, middle = '', single = false) {
  overlay.innerHTML = `${single ? '' : `<div class="card flip">${body}</div>`}<div class="actions">${middle}</div><div class="card">${body}</div>`;
  overlay.hidden = false;
}

/** Pieces flying out of the middle towards both players. */
const confetti = (winner) => `<div class="confetti w${winner}" aria-hidden="true">${Array.from({ length: 20 }, (_, i) => {
  const angle = (i / 20) * Math.PI * 2;
  const far = 110 + (i % 4) * 45;
  return `<span style="--x:${Math.round(Math.cos(angle) * far)}px;--y:${Math.round(Math.sin(angle) * far * 1.6)}px"></span>`;
}).join('')}</div>`;

function stop() {
  runner?.destroy();
  runner = null;
}

const HELP_BUTTON = '<button data-act="help">How to play</button>';

function howTo(def) {
  stop();
  play.hidden = false;
  menu.hidden = true;
  showOverlay(`<h2>${def.icon} ${def.name}</h2><p>${def.rule}</p><p class="hint">${def.control}</p>`,
    `<button class="big" data-act="start">TAP TO START</button>${HELP_BUTTON}`, !!def.launch);
  anywhere = () => { unlockAudio(); start(def); };
}

function start(def) {
  stop();
  hideOverlay();
  // Games with their own screens (two phones) run themselves.
  if (def.launch) {
    runner = def.launch(play, { onExit: () => history.back(), onHelp: () => openHelp(def) });
    return;
  }
  runner = runGame(def, play, {
    onPause() {
      showOverlay('<h2>Paused</h2>', '<button class="big" data-act="resume">Resume</button><button data-act="rematch">Restart</button><button data-act="menu">Quit to menu</button>' + HELP_BUTTON);
    },
    onEnd({ winner, detail }) {
      if (winner >= 0) score[winner]++;
      save();
      showScore();
      const title = winner < 0 ? 'DRAW!' : `${NAMES[winner]} WINS!`;
      const badge = winner < 0 ? '' : `<i class="win-badge c${winner + 1}" aria-hidden="true">${winner + 1}</i>`;
      showOverlay(`${badge}<h2 class="w${winner}">${title}</h2><p>${detail}</p>
        <p class="chips" aria-label="Total score"><span class="c1">● Blue ${score[0]}</span><span class="c2">■ Red ${score[1]}</span></p>`,
        `<button class="big" data-act="rematch">Rematch</button><button data-act="menu">Menu</button>${winner < 0 ? '' : confetti(winner)}`);
      // Ignore taps still in flight from the last move.
      overlay.classList.add('locked');
      setTimeout(() => overlay.classList.remove('locked'), 600);
    },
  });
}

onTap(overlay, (el) => {
  const act = el.dataset.act;
  if (act === 'start' || (!act && anywhere)) anywhere?.();
  if (act === 'help') openHelp(current);
  if (act === 'resume') { hideOverlay(); runner?.resume(); }
  if (act === 'rematch') { unlockAudio(); start(current); }
  if (act === 'menu') history.back();
});

// ---------- instructions ----------
const bullets = (def) => `<ul>${def.help.map((line) => `<li>${line}</li>`).join('')}</ul>`;
let closing = false;

/** All games from the menu, or one game with a flip button for the player across the phone. */
function openHelp(def) {
  if (!help.hidden) return;
  $('#help-title').textContent = def ? `${def.icon} ${def.name}` : 'How to play';
  $('#help-body').innerHTML = def ? bullets(def)
    : GAMES.map((g) => `<details><summary><span aria-hidden="true">${g.icon}</span> ${g.name}</summary>${bullets(g)}</details>`).join('');
  $('#help-flip').hidden = !def;
  help.classList.remove('flip');
  help.hidden = false;
  menu.inert = play.inert = overlay.inert = true;
  $('#help-body').scrollTop = 0;
  // Its own history entry, so Android Back closes this screen only.
  history.pushState({ help: true }, '');
  $('#help-close').focus({ preventScroll: true });
}
function closeHelp() {
  help.hidden = true;
  closing = false;
  menu.inert = play.inert = overlay.inert = false;
}
$('#help-open').addEventListener('click', () => openHelp());
onTap($('#help-close'), () => {
  if (closing) return; // a double tap must not go back twice
  closing = true;
  history.back();
});
onTap($('#help-flip'), () => help.classList.toggle('flip'));

function toMenu() {
  stop();
  hideOverlay();
  overlay.classList.remove('locked');
  play.hidden = true;
  menu.hidden = false;
}

$('#grid').addEventListener('click', (e) => {
  const id = e.target.closest('button')?.dataset.id;
  if (!id) return;
  unlockAudio();
  current = GAMES.find((g) => g.id === id);
  // One history entry per game, so Android Back returns to the menu.
  history.pushState({ game: id }, '');
  howTo(current);
});
addEventListener('popstate', () => {
  if (!help.hidden) closeHelp();
  // A running two-phone match asks before leaving.
  else if (runner?.back?.()) history.pushState({ game: current.id }, '');
  else toMenu();
});
if (history.state) history.replaceState(null, '');

$('#mute').addEventListener('click', () => {
  setMuted(!isMuted());
  $('#mute').textContent = isMuted() ? '🔇' : '🔊';
  $('#mute').setAttribute('aria-pressed', isMuted());
});
$('#reset').addEventListener('click', () => {
  if (!confirm('Reset the total score?')) return;
  score = [0, 0];
  save();
  showScore();
});
addEventListener('pointerdown', unlockAudio, { once: true });

// ---------- install ----------
let installEvent = null;
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
  $('#install').hidden = false;
});
$('#install').addEventListener('click', async () => {
  $('#install').hidden = true;
  await installEvent?.prompt();
  installEvent = null;
});
addEventListener('appinstalled', () => { $('#install').hidden = true; });
if (!standalone && /iphone|ipad|ipod/i.test(navigator.userAgent)) $('#ios-hint').hidden = false;

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
