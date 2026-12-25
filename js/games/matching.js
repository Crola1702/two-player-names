import { box, COLORS, NAMES, text, winnerOf } from '../engine.js';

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

export default {
  id: 'matching',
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
        if (wait > 0) {
          wait -= dt;
          if (wait <= 0) {
            const [a, b] = open;
            if (a.code === b.code) {
              a.owner = b.owner = turn;
              score[turn]++;
              api.sfx('good');
              for (const c of open) api.burst((cards.indexOf(c) % cols + 0.5) * cw, (Math.floor(cards.indexOf(c) / cols) + 0.5) * ch, COLORS[turn]);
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
          const my = y + ch / 2;
          const rot = turn ? Math.PI : 0;
          const up = c.owner !== undefined || open.includes(c);
          box(g, x + 3, y + 3, cw - 6, ch - 6, up ? (c.owner !== undefined ? COLORS[c.owner] : '#f5f2e8') : '#3a3f78', 10);
          if (!up) {
            box(g, x + 9, y + 9, cw - 18, ch - 18, '#2c3065', 6);
            text(g, '?', mx, my, 28, COLORS[turn], rot);
          } else if (c.isFlag) {
            if (flags) text(g, flag(c.code), mx, my, Math.min(46, ch * 0.6), '#000', rot);
            else {
              box(g, mx - 30, my - 20, 60, 40, '#2c3065', 3);
              text(g, c.code, mx, my, 24, '#ffe36b', rot);
            }
          } else {
            const size = Math.min(17, (cw - 12) / (c.name.length * 0.6));
            text(g, c.name, mx, my, size, c.owner !== undefined ? '#fff' : '#14152b', rot);
          }
          if (c.owner !== undefined) text(g, c.owner ? '■' : '●', x + 13, y + 13, 12);
        });
      },
    };
  },
};
