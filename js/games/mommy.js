import { avatar, backdrop, box, COLORS, disc, layer, rand, shadow, text, winnerOf } from '../engine.js';

const ROOM = { away: '#1f3b33', tell: '#5a4a1f', look: '#5a1f2c' };

/** Kitchen tiles and each kid's table, in the colour that tells what Mom is doing. */
function kitchen(c, w, h, color) {
  backdrop(c, w, h, color, color, () => {
    c.fillStyle = '#ffffff0b';
    for (let y = 0; y < h; y += 36) for (let x = (y / 36) % 2 ? 36 : 0; x < w; x += 72) c.fillRect(x, y, 36, 36);
    for (const p of [0, 1]) {
      c.save();
      c.translate(w / 2, h / 2);
      if (p) c.rotate(Math.PI);
      const y = (h / 2) * 0.74;
      box(c, -156, y + 30, 312, 14, '#0004', 6);
      box(c, -156, y + 26, 312, 10, '#8a5f38', 5);
      c.restore();
    }
  });
}

export default {
  id: 'mommy',
  name: 'Mommy Attack',
  icon: '🍪',
  opaque: true,
  rule: 'Steal cookies while Mom looks away. First to 100, or most after 45s.',
  control: 'HOLD to grab. Let go before she turns. "!" may be a bluff.',
  help: [
    'HOLD your button to grab cookies. They add up while you hold.',
    'If you are holding while Mom looks, you lose 15 cookies and freeze for a moment.',
    '"!" warns that she may turn. Sometimes it is a bluff.',
    'First to 100 cookies, or the most after 45 seconds. Equal is a draw.',
  ],
  controls: [{ id: 'grab', label: '🍪 HOLD', aria: 'hold to steal cookies' }],
  create(api) {
    const { W, H } = api;
    const kids = [0, 1].map(() => ({ score: 0, stun: 0, grabbing: false }));
    let state = 'away';
    let left = rand(2, 3.5);
    let time = 45;
    return {
      update(dt) {
        time -= dt;
        left -= dt;
        if (left <= 0) {
          if (state === 'away') {
            state = 'tell';
            left = rand(0.5, 0.75);
            api.sfx('tap');
          } else if (state === 'tell' && Math.random() < 0.7) {
            state = 'look';
            left = rand(1, 2);
            api.sfx('go');
          } else {
            state = 'away'; // end of a look, or a fake-out
            left = rand(1.2, 3.5);
          }
        }
        kids.forEach((k, p) => {
          k.stun -= dt;
          k.grabbing = k.stun <= 0 && api.held(p, 'grab');
          if (!k.grabbing) return;
          if (state === 'look') {
            k.score = Math.max(0, k.score - 15);
            k.stun = 1.5;
            api.sfx('bad');
            api.shake(6);
            api.burst(W / 2, p ? H * 0.12 : H * 0.88, COLORS[p], 18);
          } else k.score += 9 * dt;
        });
        const [a, b] = kids.map((k) => Math.floor(k.score));
        if (a >= 100 || b >= 100 || time <= 0) api.end(winnerOf(a, b), `${a} to ${b} cookies`);
        kids.forEach((k, p) => api.status(p, `🍪 ${Math.floor(k.score)} · ${Math.max(0, Math.ceil(time))}s${k.stun > 0 ? ' · CAUGHT!' : ''}`));
      },
      draw(g) {
        layer(g, `mommy|${state}`, H, (c) => kitchen(c, W, H, ROOM[state]), true);
        kids.forEach((k, p) => {
          g.save();
          g.translate(W / 2, H / 2);
          if (p) g.rotate(Math.PI);
          const h = H / 2;
          // Mom, drawn once per side so each kid sees her upright.
          const my = h * 0.36;
          const wob = state === 'tell' ? Math.sin(left * 50) * 5 : 0;
          box(g, -38, my + 22, 76, 30, '#b5549c', 14);
          disc(g, -44, my + 38, 9, '#efc09a'); // hands
          disc(g, 44, my + 38, 9, '#efc09a');
          disc(g, wob, my - 14, 34, '#5b3322'); // hair and bun
          disc(g, wob, my - 46, 14, '#5b3322');
          if (state === 'look') {
            disc(g, 0, my - 8, 27, '#efc09a');
            for (const s of [-1, 1]) {
              disc(g, s * 10, my - 12, 6, '#fff');
              disc(g, s * 10, my - 11, 3, '#111');
              box(g, s * 10 - 8, my - 22 - s, 16, 4, '#3a1d10', 2);
            }
            box(g, -9, my + 4, 18, 5, '#7a2030', 3);
          } else {
            box(g, -20 + wob, my + 8, 40, 10, '#efc09a', 4); // neck: back turned
            box(g, -20, my + 34, 40, 5, '#fff', 2); // apron strings
            disc(g, -7, my + 37, 6, '#fff');
            disc(g, 7, my + 37, 6, '#fff');
          }
          if (state === 'tell') text(g, '!', 58, my - 30, 44, '#ffe36b');
          text(g, state === 'look' ? 'SHE SEES YOU' : state === 'tell' ? 'UH OH...' : 'MOM IS BUSY', 0, 12, 14, '#ffffffbb');
          // Cookie jar and progress.
          const jy = h * 0.74;
          g.save();
          g.translate(0, jy + 26);
          g.scale(1, 0.25); // lies flat on the table
          shadow(g, 0, 0, 32, 0.55);
          g.restore();
          box(g, -28, jy - 20, 56, 46, '#bfe6ff44', 12);
          box(g, -23, jy - 15, 5, 34, '#ffffff55', 2);
          box(g, -22, jy - 28, 44, 10, '#d94f5c', 4);
          text(g, '🍪', 0, jy + 3, 26);
          if (k.grabbing) text(g, '✋', 30 + Math.sin(time * 25) * 4, jy + 8, 30);
          if (k.stun > 0) text(g, 'CAUGHT! -15', 0, jy - 38, 20, '#ff9aa5');
          box(g, -150, h - 20, 300, 12, '#0006', 6);
          box(g, -150, h - 20, 3 * Math.min(100, k.score), 12, COLORS[p], 6);
          avatar(g, -90, jy, 20, p);
          text(g, String(Math.floor(k.score)), 90, jy, 32);
          g.restore();
        });
      },
    };
  },
};
