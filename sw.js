// The github.io origin is shared with other projects: only touch caches with our prefix.
const PREFIX = 'two-player-names-';
const CACHE = `${PREFIX}v17`;
const FILES = [
  './', './index.html', './style.css', './manifest.webmanifest',
  './js/main.js', './js/engine.js', './js/games/index.js',
  './js/games/survival.js', './js/games/bomb.js', './js/games/matching.js', './js/games/tictactoe.js',
  './js/games/assault.js', './js/games/music.js', './js/games/mafia.js', './js/games/maze.js',
  './js/games/crossy.js', './js/games/hammer.js', './js/games/whirlwind.js', './js/games/mommy.js',
  './js/games/meteor.js', './js/games/duel.js', './js/games/ship.js', './js/games/carrom.js',
  './js/vendor/three.min.js', './js/vendor/three.LICENSE.txt',
  './js/vendor/qrcode.js', './js/vendor/qrcode.LICENSE.txt', './js/vendor/jsQR.js', './js/vendor/jsQR.LICENSE.txt',
  './js/games/three-view.js', './js/games/sumo.js', './js/games/bowling.js', './js/games/tower.js',
  './js/games/seabattle.js', './js/games/liarsdice.js',
  './js/dungeon/ai.js', './js/dungeon/app.js', './js/dungeon/data.js', './js/dungeon/gen.js', './js/dungeon/index.js', './js/dungeon/link.js', './js/dungeon/render.js', './js/dungeon/rules.js', './js/dungeon/run.js', './js/dungeon/style.js',
  './js/duo3d.js', './js/duo3d-input.js', './js/duo3d-sync.js',
  './js/karts/index.js', './js/karts/app.js', './js/karts/bot.js', './js/karts/render.js', './js/karts/sim.js', './js/karts/track.js',
  './js/planes/index.js', './js/planes/app.js', './js/planes/bot.js', './js/planes/render.js', './js/planes/sim.js',
  './js/tanks/index.js', './js/tanks/app.js', './js/tanks/bot.js', './js/tanks/render.js', './js/tanks/sim.js',
  './js/zombies/index.js', './js/zombies/app.js', './js/zombies/bot.js', './js/zombies/render.js', './js/zombies/sim.js',
  './js/sniper/index.js', './js/sniper/app.js', './js/sniper/bot.js', './js/sniper/render.js', './js/sniper/sim.js',
  './js/bomb/index.js', './js/bomb/app.js', './js/bomb/art.js', './js/bomb/render.js', './js/bomb/sim.js',
  './js/wizards/index.js', './js/wizards/app.js', './js/wizards/bot.js', './js/wizards/glyph.js', './js/wizards/render.js', './js/wizards/sim.js',
  './js/props/index.js', './js/props/app.js', './js/props/bot.js', './js/props/render.js', './js/props/sim.js',
  './js/maze/index.js', './js/maze/app.js', './js/maze/bot.js', './js/maze/render.js', './js/maze/sim.js',
  './js/duo.js', './js/net.js', './js/shooter/index.js', './js/shooter/app.js', './js/shooter/style.js', './js/shooter/input.js',
  './js/shooter/render.js', './js/shooter/map.js', './js/shooter/sim.js', './js/shooter/sync.js', './js/shooter/bot.js',
  './js/games/hockey.js', './js/games/snakes.js', './js/games/paint.js', './js/games/connect.js', './js/games/golf.js',
  './js/games/thief.js', './js/games/knifefight.js', './js/games/siege.js', './js/games/spikes.js',
  './js/games/barrier.js', './js/games/checkers.js', './js/games/dots.js', './js/games/potato.js', './js/games/knives.js', './js/games/longgolf.js', './js/games/throw.js', './js/games/cannon.js', './js/games/birds.js', './js/games/ballistics.js',
  './js/games/drawguess.js', './js/games/drawguess-words.js', './js/games/blockrush.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Network first so updates reach installed users; cache when offline or slow.
async function respond(request) {
  const cache = await caches.open(CACHE);
  // The limit covers only the wait for an answer: a big file may take longer to download.
  const abort = new AbortController();
  const limit = setTimeout(() => abort.abort(), 3000);
  try {
    const res = await fetch(request.url, { cache: 'no-cache', signal: abort.signal });
    clearTimeout(limit);
    if (res.ok) {
      cache.put(request, res.clone()).catch(() => {});
      return res;
    }
    return (await cache.match(request, { ignoreSearch: true })) || res;
  } catch {
    const hit = await cache.match(request, { ignoreSearch: true })
      || (request.mode === 'navigate' && await cache.match('./index.html'));
    return hit || Response.error();
  }
}
self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method === 'GET' && request.url.startsWith(self.registration.scope)) e.respondWith(respond(request));
});
