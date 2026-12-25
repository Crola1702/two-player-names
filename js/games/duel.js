import { backdrop, box, COLORS, disc, glow, layer, NAMES, rand, shadow, stamp, text, winnerOf } from '../engine.js';

/** Frontier street seen by both players: each half has its horizon at the middle of the screen. */
function street(c, w, h, fire) {
  backdrop(c, w, h, '#000', '#000', () => {
    for (const p of [0, 1]) {
      c.save();
      c.translate(w / 2, h / 2);
      if (p) c.rotate(Math.PI);
      const half = h / 2;
      const sky = c.createLinearGradient(0, 0, 0, half);
      sky.addColorStop(0, fire ? '#2bb865' : '#9a5f36');
      sky.addColorStop(1, fire ? '#188a47' : '#6b3f26');
      c.fillStyle = sky;
      c.fillRect(-w / 2, 0, w, half);
      // Saloon and shop fronts at the sides, leaving the middle clear for the words.
      const wall = fire ? '#0f6b36' : '#55301e';
      for (const side of [-1, 1]) {
        const x = side < 0 ? -w / 2 : w / 2 - 78;
        box(c, x, 0, 78, 58, wall, 0);
        box(c, x + 10, 58, 58, 12, wall, 0);
        box(c, x - 4, 36, 86, 6, '#0004', 0);
        for (const dx of [12, 48]) box(c, x + dx, 10, 18, 18, '#0005', 2);
      }
      const ground = half * 0.62 + 36;
      box(c, -w / 2, ground, w, half - ground, fire ? '#12703a' : '#4f2e1c', 0);
      c.fillStyle = '#ffffff1c';
      c.fillRect(-w / 2, ground, w, 2);
      for (let i = 0; i < 14; i++) c.fillRect(-w / 2 + ((i * 97) % w), ground + 8 + ((i * 37) % Math.max(1, half - ground - 12)), 10, 2);
      c.restore();
    }
    glow(c, w / 2, h / 2, 82, '#ffe9a055'); // round the signal disc
  });
}

function tumbleweed(c) {
  c.strokeStyle = '#c9a26a';
  c.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) {
    c.beginPath();
    c.ellipse(16, 16, 13 - (i % 3), 7 + (i % 3) * 2, (i * Math.PI) / 6, 0, 7);
    c.stroke();
  }
}

const DECOYS = ['FIG!', 'FIVE!', 'FISH!', 'FIRM!', '🌵', '🦅', 'WAIT'];

/** Lower event timestamp wins; an exact tie is nobody's. */
export const quickest = (taps) => winnerOf(taps[1] ?? Infinity, taps[0] ?? Infinity);

export default {
  id: 'duel',
  name: 'Duel',
  icon: '🤠',
  opaque: true,
  rule: 'Wait for FIRE! and tap first. Tap early and you lose the round. First to 3.',
  control: 'Tap your half of the screen or your button. Ignore the fakes.',
  help: [
    'Wait for FIRE! on green, then tap your half or 🔫. The faster tap scores.',
    'Tap early and your rival gets the point.',
    'Ignore the fake words and pictures.',
    'If nobody taps within 3 seconds, no point.',
    'First to 3, at most 9 rounds. Then most points wins, or it is a draw.',
  ],
  controls: [{ id: 'draw', label: '🔫', aria: 'draw' }],
  create(api) {
    const { W, H } = api;
    const score = [0, 0];
    let round = 0;
    let state;
    let timer;
    let decoyIn;
    let decoy = '';
    let signal = 0;
    let taps = [];
    let result = ['', ''];
    let shooter = -1;
    let clock = 0; // visual only: blinking and the tumbleweed
    let still = null;
    const reset = () => {
      state = 'wait';
      timer = rand(2, 5.5);
      decoyIn = rand(0.6, 1.4);
      decoy = '';
      taps = [];
      result = ['', ''];
      shooter = -1;
    };
    reset();
    function finish(winner, texts) {
      if (winner >= 0) score[winner]++;
      shooter = winner;
      result = texts;
      state = 'done';
      timer = 1.8;
      round++;
      api.sfx(winner < 0 ? 'bad' : 'boom');
      api.shake(8);
      // On the fallen cowboy, clear of the words.
      if (winner >= 0) api.burst(W / 2 + (winner ? -70 : 70), H / 2 + (winner ? 1 : -1) * H * 0.31, COLORS[winner], 24);
    }
    function tap(p, t) {
      // An event stamped before the signal is early even if it is handled after it.
      if (state === 'wait' || (state === 'fire' && t < signal)) {
        const texts = ['', ''];
        texts[p] = 'TOO EARLY!';
        texts[1 - p] = 'FOUL: YOUR POINT';
        finish(1 - p, texts);
      } else if (state === 'fire') taps[p] ??= t;
    }
    return {
      press: (p, id, t) => tap(p, t),
      down({ y, t }) { tap(y < H / 2 ? 1 : 0, t); },
      update(dt) {
        timer -= dt;
        clock += dt;
        if (state === 'wait') {
          decoyIn -= dt;
          if (decoyIn <= 0) {
            decoy = decoy ? '' : DECOYS[Math.floor(Math.random() * DECOYS.length)];
            decoyIn = decoy ? 0.5 : rand(0.5, 1.5);
            if (decoy) api.sfx('tap');
          }
          if (timer <= 0) {
            state = 'fire';
            timer = 3;
            signal = performance.now();
            api.sfx('go');
          }
        } else if (state === 'fire') {
          if (taps[0] !== undefined || taps[1] !== undefined) {
            const w = quickest(taps);
            const ms = (p) => (taps[p] === undefined ? 'too slow' : `${Math.max(0, Math.round(taps[p] - signal))} ms`);
            finish(w, [ms(0), ms(1)]);
          } else if (timer <= 0) finish(-1, ['asleep?', 'asleep?']);
        } else if (timer <= 0) {
          if (Math.max(...score) >= 3 || round >= 9) api.end(winnerOf(...score), `Rounds ${score[0]} to ${score[1]}`);
          else reset();
        }
        for (const p of [0, 1]) api.status(p, `${score[p]} of 3 · round ${Math.min(9, round + (state === 'done' ? 0 : 1))}`);
      },
      draw(g) {
        still ??= matchMedia('(prefers-reduced-motion: reduce)');
        const fire = state === 'fire';
        layer(g, `duel|${fire ? 'fire' : 'wait'}`, H, (c) => street(c, W, H, fire), true);
        disc(g, W / 2, H / 2, 52, fire ? '#2fbf71' : '#f0a14a');
        [0, 1].forEach((p) => {
          g.save();
          g.translate(W / 2, H / 2);
          if (p) g.rotate(Math.PI);
          const h = H / 2;
          const word = fire ? 'FIRE!' : state === 'wait' ? decoy || '...' : shooter < 0 ? 'NO POINT' : `${NAMES[shooter]} +1`;
          text(g, word, 0, h * 0.24, fire ? 54 : 34, fire ? '#fff' : '#ffe9c7');
          const y = h * 0.62;
          if (state === 'wait' && !still.matches) {
            const roll = ((clock * 45 + p * 260) % (W + 200)) - W / 2 - 100;
            stamp(g, 'duel|weed', roll, y + 26 - Math.abs(Math.sin(clock * 5 + p)) * 8, 32, 32, tumbleweed, clock * 3);
          }
          // Cowboy
          const down = state === 'done' && shooter === 1 - p;
          const shoots = state === 'done' && shooter === p;
          g.save();
          g.translate(down ? -92 : -70, y + 40);
          g.scale(1, 0.3); // lies flat on the street
          shadow(g, 0, 0, 24, 0.55);
          g.restore();
          g.translate(-70, y);
          if (down) g.rotate(-1.3);
          box(g, -16, -2, 32, 40, '#3a2417', 6);
          g.strokeStyle = '#ffd9a055';
          g.lineWidth = 1.5;
          g.stroke();
          box(g, -16, -2, 32, 10, COLORS[p], 3);
          box(g, -16, 25, 32, 4, '#c28d4b', 0);
          disc(g, 0, -16, 14, '#e8b48c');
          box(g, -24, -30, 48, 7, '#2a170c', 3);
          box(g, -13, -44, 26, 16, '#2a170c', 6);
          box(g, -13, -34, 26, 4, COLORS[p], 0);
          const blink = !still.matches && (clock + p * 1.3) % 2.8 < 0.12;
          for (const x of [-5, 5]) {
            if (down || blink) box(g, x - 3, -18, 6, 1.5, '#111', 0);
            else disc(g, x, -17, 2, '#111');
          }
          box(g, 14, shoots ? 2 : 24, shoots ? 30 : 7, shoots ? 7 : 18, '#b9bcc8', 2);
          if (shoots) {
            const t = 1.8 - timer;
            if (t < 0.15) {
              glow(g, 50, 5, 20, '#ffd23a');
              disc(g, 49, 5, 6, '#fff6c0');
            }
            const before = g.globalAlpha;
            g.globalAlpha = Math.max(0, 0.6 - t * 0.5);
            for (let i = 0; i < 3; i++) disc(g, 50 + i * 7 + t * 14, 3 - i * 4 - t * 18, 4 + i + t * 6, '#e8e4da');
            g.globalAlpha = before;
          }
          g.restore();
          g.save();
          g.translate(W / 2, H / 2);
          if (p) g.rotate(Math.PI);
          text(g, p ? '■ RED' : '● BLUE', 50, h * 0.55, 20, '#fff');
          // Below the boots, so it covers neither the cowboy nor the burst.
          if (result[p]) {
            box(g, -112, h - 36, 224, 30, '#000c', 10);
            text(g, result[p], 0, h - 20, 20, '#fff');
          }
          g.restore();
        });
      },
    };
  },
};
