// Shell: menu, how-to, pause, result, scores and PWA install.
import { runGame, unlockAudio, setMuted, isMuted, NAMES } from './engine.js';
import { GAMES } from './games/index.js';

const $ = (s) => document.querySelector(s);
const menu = $('#menu');
const play = $('#play');
const overlay = $('#overlay');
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

$('#grid').innerHTML = GAMES.map((g) => `<button data-id="${g.id}"><i aria-hidden="true">${g.icon}</i><span>${g.name}</span></button>`).join('');
showScore();

function hideOverlay() {
  overlay.hidden = true;
  overlay.innerHTML = '';
  overlay.onclick = null;
}
/** Same content twice, the top copy rotated for player 2. */
function showOverlay(body, middle = '') {
  overlay.innerHTML = `<div class="card flip">${body}</div><div class="actions">${middle}</div><div class="card">${body}</div>`;
  overlay.hidden = false;
}

function stop() {
  runner?.destroy();
  runner = null;
}

function howTo(def) {
  stop();
  play.hidden = false;
  menu.hidden = true;
  showOverlay(`<h2>${def.icon} ${def.name}</h2><p>${def.rule}</p><p class="hint">${def.control}</p>`, '<button class="big">TAP TO START</button>');
  overlay.onclick = () => { unlockAudio(); start(def); };
}

function start(def) {
  stop();
  hideOverlay();
  runner = runGame(def, play, {
    onPause() {
      showOverlay('<h2>Paused</h2>', '<button class="big" data-act="resume">Resume</button><button data-act="rematch">Restart</button><button data-act="menu">Quit to menu</button>');
    },
    onEnd({ winner, detail }) {
      if (winner >= 0) score[winner]++;
      save();
      showScore();
      const title = winner < 0 ? 'DRAW!' : `${NAMES[winner]} WINS!`;
      showOverlay(`<h2 class="w${winner}">${title}</h2><p>${detail}</p><p class="hint">Total: Blue ${score[0]} · Red ${score[1]}</p>`,
        '<button class="big" data-act="rematch">Rematch</button><button data-act="menu">Menu</button>');
      // Ignore taps still in flight from the last move.
      overlay.classList.add('locked');
      setTimeout(() => overlay.classList.remove('locked'), 600);
    },
  });
}

overlay.addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'resume') { hideOverlay(); runner?.resume(); }
  if (act === 'rematch') { unlockAudio(); start(current); }
  if (act === 'menu') history.back();
});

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
addEventListener('popstate', toMenu);
if (history.state?.game) history.replaceState(null, '');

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
