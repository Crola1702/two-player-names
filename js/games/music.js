import { audio, backdrop, box, COLORS, disc, glow, isMuted, layer, text, tone, winnerOf } from '../engine.js';

// Beethoven, "Ode to Joy" (public domain). [midi note, beats]
const A = [[64, 1], [64, 1], [65, 1], [67, 1], [67, 1], [65, 1], [64, 1], [62, 1], [60, 1], [60, 1], [62, 1], [64, 1]];
const TUNE = [
  ...A, [64, 1.5], [62, 0.5], [62, 2],
  ...A, [62, 1.5], [60, 0.5], [60, 2],
  [62, 1], [62, 1], [64, 1], [60, 1], [62, 1], [64, 0.5], [65, 0.5], [64, 1], [60, 1],
  [62, 1], [64, 0.5], [65, 0.5], [64, 1], [62, 1], [60, 1], [62, 1], [55, 2],
  ...A, [62, 1.5], [60, 0.5], [60, 2],
];
const BEAT = 0.5;
const LEAD = 2.2;
const FALL = 1.8;
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

export const chart = () => {
  let t = LEAD;
  return TUNE.map(([midi, beats]) => {
    const note = { t, midi, lane: midi < 64 ? 0 : midi < 65 ? 1 : 2 };
    t += beats * BEAT;
    return note;
  });
};

function voice(p, midi) {
  const f = hz(midi);
  if (p) { // piano: soft attack-less triangle plus octave
    tone(f, 0.55, 'triangle', 0.16);
    tone(f * 2, 0.3, 'sine', 0.06);
  } else { // guitar: bright pluck
    tone(f / 2, 0.4, 'sawtooth', 0.06);
    tone(f, 0.18, 'square', 0.035);
  }
}

/** Both halves of the stage: three lanes each, lit from the middle, and their hit pads. */
function stage(c, w, h) {
  const half = h / 2;
  const lane = w / 3;
  backdrop(c, w, h, '#12132a', '#12132a', () => {
    for (const p of [0, 1]) {
      c.save();
      c.translate(w / 2, half);
      if (p) c.rotate(Math.PI);
      c.translate(-w / 2, 0);
      for (let i = 0; i < 3; i++) {
        box(c, i * lane + 2, 2, lane - 4, half - 4, i % 2 ? '#1d2046' : '#22254f', 8);
        box(c, i * lane + lane / 2 - 1, 8, 2, half - 16, '#ffffff0c', 0);
        box(c, i * lane + 10, half - 54, lane - 20, 28, `${COLORS[p]}55`, 14);
        c.strokeStyle = `${COLORS[p]}aa`;
        c.lineWidth = 1.5;
        c.stroke();
      }
      glow(c, w / 2, 0, w * 0.55, '#ffd58a18');
      c.restore();
    }
  });
}

export default {
  id: 'music',
  opaque: true,
  name: 'Musician vs Pianist',
  icon: '🎸',
  rule: 'Same song for both. Tap each note as it hits your line. Most points wins.',
  control: 'Blue plays guitar, red plays piano. Tap your own three lanes.',
  help: [
    'Same song and same notes for both. Blue plays guitar, red plays piano.',
    'Tap your lane when a note reaches your line. You have three lanes on your half.',
    'Perfect is 100 points, good is 50, plus a combo bonus.',
    'A missed note or an empty tap resets your combo.',
    'Most points when the song ends wins. Equal points is a draw.',
  ],
  create(api) {
    const { W, H } = api;
    const half = H / 2;
    const lane = W / 3;
    const line = half - 40; // distance from the centre to the hit line
    const sides = [0, 1].map(() => ({ notes: chart(), score: 0, combo: 0, label: '', flash: 0, lit: [0, 0, 0] }));
    const end = sides[0].notes.at(-1).t + 1.2;
    let time = 0;
    let lastAudio = null;
    let beat = 0;

    // Song time follows the audio clock when it runs, and frame time when it does not.
    function advance(dt) {
      const ctx = audio();
      const now = ctx?.state === 'running' ? ctx.currentTime : null;
      const step = now !== null && lastAudio !== null ? now - lastAudio : dt;
      time += step >= 0 && step < 0.2 ? step : dt;
      lastAudio = now;
    }
    function judge(p, i) {
      const s = sides[p];
      s.lit[i] = 0.12;
      const note = s.notes.find((n) => !n.done && n.lane === i && Math.abs(n.t - time) < 0.18);
      s.flash = 0.5;
      if (!note) {
        s.combo = 0;
        s.label = 'MISS';
        return;
      }
      note.done = true;
      const perfect = Math.abs(note.t - time) < 0.08;
      s.combo++;
      s.score += (perfect ? 100 : 50) + Math.min(s.combo, 20) * 2;
      s.label = perfect ? 'PERFECT' : 'GOOD';
      voice(p, note.midi);
      api.burst(p ? W - (i + 0.5) * lane : (i + 0.5) * lane, p ? half - line : half + line, COLORS[p], perfect ? 14 : 6);
    }
    return {
      down({ x, y }) {
        const p = y < half ? 1 : 0;
        const lx = p ? W - x : x;
        judge(p, Math.min(2, Math.max(0, Math.floor(lx / lane))));
      },
      update(dt) {
        advance(dt);
        const ctx = audio();
        // Soft bass pulse, scheduled a little ahead on the audio clock.
        while (beat * BEAT + LEAD < time + 0.1 && beat * BEAT + LEAD < end - 1) {
          if (ctx && !isMuted()) tone(hz(beat % 4 < 2 ? 48 : 43), 0.18, 'sine', 0.12, ctx.currentTime + Math.max(0, beat * BEAT + LEAD - time));
          beat++;
        }
        sides.forEach((s, p) => {
          s.flash -= dt;
          s.lit = s.lit.map((v) => v - dt);
          for (const n of s.notes) {
            if (!n.done && time - n.t > 0.18) {
              n.done = n.missed = true;
              s.combo = 0;
              s.label = 'MISS';
              s.flash = 0.4;
            }
          }
          api.status(p, `${p ? '🎹 Pianist' : '🎸 Musician'} · ${s.score} pts · x${s.combo}`);
        });
        if (time > end) api.end(winnerOf(sides[0].score, sides[1].score), `${sides[0].score} to ${sides[1].score} points`);
      },
      draw(g) {
        layer(g, 'music|stage', H, (c) => stage(c, W, H), true);
        sides.forEach((s, p) => {
          g.save();
          // Both halves are drawn identically; player 2's is rotated around the centre.
          g.translate(W / 2, half);
          if (p) g.rotate(Math.PI);
          g.translate(-W / 2, 0);
          for (let i = 0; i < 3; i++) {
            if (s.lit[i] > 0) {
              box(g, i * lane + 2, 2, lane - 4, half - 4, '#7f8cff44', 8);
              box(g, i * lane + 10, line - 14, lane - 20, 28, `${COLORS[p]}aa`, 14);
            }
            text(g, p ? '♪' : '♫', (i + 0.5) * lane, line, 18, '#ffffffaa');
          }
          for (const n of s.notes) {
            const y = line - ((n.t - time) / FALL) * line;
            if (n.done || y < 0 || y > half) continue;
            box(g, n.lane * lane + 14, y - 11, lane - 28, 22, COLORS[p], p ? 4 : 11);
            disc(g, (n.lane + 0.5) * lane, y, 5, '#fff');
          }
          if (s.flash > 0) text(g, s.label, W / 2, half * 0.3, 26, s.label === 'MISS' ? '#888' : '#ffe36b');
          // Past the hit line, where no note travels.
          text(g, String(s.score), W / 2, half - 13, 18, '#ffffffbb');
          g.restore();
        });
        box(g, 0, half - 2, W * Math.min(1, time / end), 4, '#ffe36b', 0);
      },
    };
  },
};
