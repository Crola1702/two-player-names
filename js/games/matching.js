import { box, COLORS, NAMES, stamp, text, winnerOf } from '../engine.js';

export const COUNTRIES = [
  ['CO', 'Colombia'], ['MX', 'México'], ['AR', 'Argentina'], ['CL', 'Chile'], ['PE', 'Perú'], ['ES', 'España'],
  ['FR', 'Francia'], ['IT', 'Italia'], ['JP', 'Japón'], ['BR', 'Brasil'], ['CA', 'Canadá'], ['DE', 'Alemania'],
  ['CU', 'Cuba'], ['EC', 'Ecuador'], ['UY', 'Uruguay'], ['CH', 'Suiza'], ['SE', 'Suecia'], ['GR', 'Grecia'],
  ['IN', 'India'], ['CN', 'China'], ['EG', 'Egipto'], ['KE', 'Kenia'], ['PT', 'Portugal'], ['BO', 'Bolivia'],
  ['PA', 'Panamá'], ['VE', 'Venezuela'], ['PY', 'Paraguay'], ['TR', 'Turquía'],
];
export const flag = (code) => String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0)));

export function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** Without flag glyphs (Windows) the two letters render side by side, about twice one letter wide. */
function hasFlags(g) {
  g.font = '32px system-ui, sans-serif';
  return g.measureText(flag('CO')).width < g.measureText('\u{1F1E8}').width * 1.5;
}

const FLIP = 0.15; // seconds

const FELT = '#173a2f';
/** One cell of the table with its card. Opaque, so twenty of them paint the screen without blending. */
const cell = (w, h, up, owner, turn) => (k) => {
  k.fillStyle = FELT;
  k.fillRect(0, 0, w, h);
  k.fillStyle = '#ffffff0c';
  for (let y = 3; y < h; y += 7) for (let x = 2 + (y % 2) * 3; x < w; x += 7) k.fillRect(x, y, 1.5, 1.5);
  box(k, 4, 8, w - 8, h - 9, '#0007', 11);
  const face = !up ? '#4a5096' : owner === undefined ? '#f5f2e8' : COLORS[owner];
  box(k, 3, 3, w - 6, h - 6, face, 10);
  box(k, 3, h - 13, w - 6, 10, '#0004', [0, 0, 10, 10]);
  if (up) {
    if (owner === undefined) return;
    k.strokeStyle = '#ffffffb0';
    k.lineWidth = 1.5;
    k.beginPath();
    k.roundRect(7, 7, w - 14, h - 20, 7);
    return k.stroke();
  }
  box(k, 8, 8, w - 16, h - 22, '#2c3065', 6);
  k.save();
  k.beginPath();
  k.roundRect(8, 8, w - 16, h - 22, 6);
  k.clip();
  k.strokeStyle = '#ffffff14';
  k.lineWidth = 1;
  k.beginPath();
  for (let d = -h; d < w + h; d += 11) {
    k.moveTo(d, 0);
    k.lineTo(d + h, h);
    k.moveTo(d, 0);
    k.lineTo(d - h, h);
  }
  k.stroke();
  k.restore();
  // A globe in the colour of whoever plays now.
  const x = w / 2;
  const y = h / 2 - 3;
  const r = Math.min(20, h * 0.25);
  k.fillStyle = '#1d2050';
  k.beginPath();
  k.arc(x, y, r + 4, 0, 7);
  k.fill();
  k.strokeStyle = COLORS[turn];
  k.lineWidth = 2.5;
  k.beginPath();
  k.arc(x, y, r, 0, 7);
  k.moveTo(x + r * 0.45, y);
  k.ellipse(x, y, r * 0.45, r, 0, 0, 7);
  k.moveTo(x - r, y);
  k.lineTo(x + r, y);
  k.stroke();
};

export default {
  id: 'matching',
  opaque: true,
  name: 'Matching País',
  icon: '🌎',
  rule: 'Match each flag with its country. A match plays again. Most pairs wins.',
  control: 'Take turns tapping two cards. The cards face whoever is playing.',
  help: [
    'Take turns flipping two cards. Pair each flag with its country name.',
    'A match is your pair and you play again. A miss passes the turn.',
    'Cards face whoever is playing. After 15 seconds idle a random card flips.',
    'When all 10 pairs are found, most pairs wins. 5 each is a draw.',
  ],
  create(api) {
    const { W, H } = api;
    const cols = 4;
    const rows = 5;
    const cw = W / cols;
    const ch = H / rows;
    const cards = shuffle(shuffle([...COUNTRIES]).slice(0, 10)
      .flatMap(([code, name]) => [{ code, name, isFlag: true }, { code, name }]));
    const score = [0, 0];
    let turn = Math.random() < 0.5 ? 0 : 1;
    let open = [];
    let wait = 0;
    let clock = 15;
    let flags;
    const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let now = 0; // for drawing only
    const seen = cards.map(() => ({ up: false, at: -1 }));
    function flip(card) {
      if (wait > 0 || !card || card.owner !== undefined || open.includes(card)) return;
      open.push(card);
      api.sfx('tap');
      clock = 15;
      if (open.length === 2) wait = 1.1;
    }
    return {
      down({ x, y }) { flip(cards[Math.floor(y / ch) * cols + Math.floor(x / cw)]); },
      update(dt) {
        now += dt;
        if (wait > 0) {
          wait -= dt;
          if (wait <= 0) {
            const [a, b] = open;
            if (a.code === b.code) {
              a.owner = b.owner = turn;
              score[turn]++;
              api.sfx('good');
              for (const c of open) {
                const at = [(cards.indexOf(c) % cols + 0.5) * cw, (Math.floor(cards.indexOf(c) / cols) + 0.5) * ch];
                api.burst(...at, COLORS[turn]);
                api.burst(...at, '#fff', 1, 'ring');
              }
              if (score[0] + score[1] === 10) api.end(winnerOf(...score), `${score[0]} pairs to ${score[1]}`);
            } else {
              turn = 1 - turn;
              api.sfx('bad');
            }
            open = [];
            clock = 15;
          }
        } else {
          clock -= dt;
          // Idle turns flip a random card so the game always ends.
          if (clock <= 0) {
            const free = cards.filter((c) => c.owner === undefined && !open.includes(c));
            flip(free[Math.floor(Math.random() * free.length)]);
          }
        }
        for (const p of [0, 1]) {
          api.status(p, `${score[p]} pairs · ${turn === p ? `YOUR TURN ${Math.max(0, Math.ceil(clock))}s` : `${NAMES[turn]} plays`}`);
        }
      },
      draw(g) {
        flags ??= hasFlags(g);
        cards.forEach((c, i) => {
          const x = (i % cols) * cw;
          const y = Math.floor(i / cols) * ch;
          const mx = x + cw / 2;
          const my = y + ch / 2 - 1.5;
          const rot = turn ? Math.PI : 0;
          let up = c.owner !== undefined || open.includes(c);
          const last = seen[i];
          if (last.up !== up) {
            last.up = up;
            last.at = now;
          }
          // Turning over: the old side narrows to nothing, then the new one widens.
          const t = still || last.at < 0 ? 1 : Math.min(1, (now - last.at) / FLIP);
          if (t < 0.5) up = !up;
          if (t < 1) {
            g.fillStyle = FELT;
            g.fillRect(x, y, cw, ch);
            g.save();
            g.translate(mx, 0);
            g.scale(Math.max(0.05, Math.abs(1 - t * 2)), 1);
            g.translate(-mx, 0);
          }
          // The art maps 1:1 onto the screen, where filtering shows nothing and costs a lot.
          g.imageSmoothingEnabled = false;
          stamp(g, up ? `matching-face|${c.owner}` : `matching-back|${turn}`, mx, y + ch / 2, cw, ch,
            cell(cw, ch, up, c.owner, turn), 0, true);
          g.imageSmoothingEnabled = true;
          if (up) {
            if (c.isFlag) {
              if (flags) text(g, flag(c.code), mx, my, Math.min(46, ch * 0.6), '#000', rot);
              else {
                box(g, mx - 30, my - 20, 60, 40, '#2c3065', 3);
                text(g, c.code, mx, my, 24, '#ffe36b', rot);
              }
            } else {
              const size = Math.min(17, (cw - 12) / (c.name.length * 0.6));
              text(g, c.name, mx, my, size, c.owner !== undefined ? '#fff' : '#14152b', rot);
            }
          }
          if (c.owner !== undefined) text(g, c.owner ? '■' : '●', x + 15, y + 15, 12);
          if (t < 1) g.restore();
        });
      },
    };
  },
};
