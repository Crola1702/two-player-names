import { box, COLORS, disc, NAMES, rand, text, winnerOf } from '../engine.js';

const DECOYS = ['FIG!', 'FIVE!', 'FISH!', 'FIRM!', '🌵', '🦅', 'WAIT'];

/** Lower event timestamp wins; an exact tie is nobody's. */
export const quickest = (taps) => winnerOf(taps[1] ?? Infinity, taps[0] ?? Infinity);

export default {
  id: 'duel',
  name: 'Duel',
  icon: '🤠',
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
      if (winner >= 0) api.burst(W / 2, winner ? H * 0.8 : H * 0.2, COLORS[winner], 24);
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
        box(g, 0, 0, W, H, state === 'fire' ? '#1e9e52' : '#7a4a2b', 0);
        disc(g, W / 2, H / 2, 52, state === 'fire' ? '#2fbf71' : '#f0a14a');
        [0, 1].forEach((p) => {
          g.save();
          g.translate(W / 2, H / 2);
          if (p) g.rotate(Math.PI);
          const h = H / 2;
          const word = state === 'fire' ? 'FIRE!' : state === 'wait' ? decoy || '...' : shooter < 0 ? 'NO POINT' : `${NAMES[shooter]} +1`;
          text(g, word, 0, h * 0.24, state === 'fire' ? 54 : 34, state === 'fire' ? '#fff' : '#ffe9c7');
          // Cowboy
          const y = h * 0.66;
          const down = state === 'done' && shooter === 1 - p;
          g.translate(-70, y);
          if (down) g.rotate(-1.3);
          box(g, -16, -2, 32, 40, '#3a2417', 6);
          box(g, -16, -2, 32, 10, COLORS[p], 3);
          disc(g, 0, -16, 14, '#e8b48c');
          box(g, -24, -30, 48, 7, '#2a170c', 3);
          box(g, -13, -44, 26, 16, '#2a170c', 6);
          disc(g, -5, -17, 2, '#111');
          disc(g, 5, -17, 2, '#111');
          box(g, 14, state === 'done' && shooter === p ? 2 : 24, state === 'done' && shooter === p ? 30 : 7, state === 'done' && shooter === p ? 7 : 18, '#999', 2);
          g.restore();
          g.save();
          g.translate(W / 2, H / 2);
          if (p) g.rotate(Math.PI);
          text(g, p ? '■ RED' : '● BLUE', 50, h * 0.55, 20, '#fff');
          text(g, result[p], 50, h * 0.72, 22, '#fff');
          g.restore();
        });
      },
    };
  },
};
