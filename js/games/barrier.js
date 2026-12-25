import { avatar, box, COLORS, NAMES, stamp, text, W, winnerOf } from '../engine.js';

export const N = 7;
export const WALLS = 6;
export const CAP = 60; // turns in total, so 30 each
const TURN = 30;
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const goal = (p) => (p ? N - 1 : 0);

export const newState = (turn = 0) => ({ pawns: [[3, N - 1], [3, 0]], walls: [], left: [WALLS, WALLS], turn, plies: 0 });

/** A wall {x, y, o} sits on the inner crossing x, y and covers two cells: 'h' blocks up/down, 'v' blocks left/right. */
function open(walls, ax, ay, bx, by) {
  if (bx < 0 || by < 0 || bx >= N || by >= N) return false;
  return !walls.some((w) => (ax === bx
    ? w.o === 'h' && w.y === Math.min(ay, by) && (ax === w.x || ax === w.x + 1)
    : w.o === 'v' && w.x === Math.min(ax, bx) && (ay === w.y || ay === w.y + 1)));
}

/** Steps to the goal row ignoring pawns, or Infinity if walled off. */
export function pathLength(walls, [x, y], p) {
  const seen = new Set([y * N + x]);
  let front = [[x, y]];
  for (let n = 0; front.length; n++) {
    if (front.some((c) => c[1] === goal(p))) return n;
    const next = [];
    for (const [cx, cy] of front) {
      for (const [dx, dy] of DIRS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!open(walls, cx, cy, nx, ny) || seen.has(ny * N + nx)) continue;
        seen.add(ny * N + nx);
        next.push([nx, ny]);
      }
    }
    front = next;
  }
  return Infinity;
}

/** Pawn destinations of the player to move, including straight and diagonal jumps. */
export function pawnMoves({ walls, pawns, turn }) {
  const [x, y] = pawns[turn];
  const [ox, oy] = pawns[1 - turn];
  const out = [];
  for (const [dx, dy] of DIRS) {
    const nx = x + dx;
    const ny = y + dy;
    if (!open(walls, x, y, nx, ny)) continue;
    if (nx !== ox || ny !== oy) out.push([nx, ny]);
    else if (open(walls, ox, oy, ox + dx, oy + dy)) out.push([ox + dx, oy + dy]);
    else {
      for (const [sx, sy] of [[dy, dx], [-dy, -dx]]) if (open(walls, ox, oy, ox + sx, oy + sy)) out.push([ox + sx, oy + sy]);
    }
  }
  return out;
}

/** Why the wall cannot be placed by the player to move, or '' if it can. */
export function wallError(s, { x, y, o }) {
  if (!s.left[s.turn]) return 'NO WALLS LEFT';
  if (x < 0 || y < 0 || x > N - 2 || y > N - 2) return 'OFF THE BOARD';
  const clash = s.walls.some((w) => (w.x === x && w.y === y)
    || (w.o === o && (o === 'h' ? w.y === y && Math.abs(w.x - x) === 1 : w.x === x && Math.abs(w.y - y) === 1)));
  if (clash) return 'OVERLAPS A WALL';
  const walls = [...s.walls, { x, y, o }];
  return [0, 1].every((p) => Number.isFinite(pathLength(walls, s.pawns[p], p))) ? '' : 'BLOCKS A PATH';
}

/** Applies a legal action: {to: [x, y]}, {wall} or {} for a pass. */
export function play(s, { to, wall }) {
  if (to) s.pawns[s.turn] = to;
  else if (wall) {
    s.walls.push({ ...wall, p: s.turn });
    s.left[s.turn]--;
  }
  s.turn = 1 - s.turn;
  s.plies++;
}

/** null while running, else the winner (-1 for a draw). */
export function result(s) {
  for (const p of [0, 1]) if (s.pawns[p][1] === goal(p)) return p;
  if (s.plies < CAP) return null;
  return winnerOf(pathLength(s.walls, s.pawns[1], 1), pathLength(s.walls, s.pawns[0], 0));
}

/** The move played on timeout: the step that leaves the shortest way home, or a pass. */
export function autoAction(s) {
  const d = (c) => pathLength(s.walls, c, s.turn);
  const to = pawnMoves(s).sort((a, b) => d(a) - d(b))[0];
  return to ? { to } : {};
}

let opener = Math.random() < 0.5 ? 0 : 1;

const HOP = 0.18; // seconds
/** Stone tiles with the two goal rows. Opaque: it is blitted without blending. */
const stones = (c) => (k) => {
  k.fillStyle = '#0d0e22';
  k.fillRect(0, 0, N * c + 10, N * c + 10);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const [light, face] = y === 0 ? ['#3a6a9e', '#1d4573'] : y === N - 1 ? ['#96475a', '#6d2a3c'] : ['#454b85', '#2a2f5e'];
      const px = 5 + x * c + 3;
      const py = 5 + y * c + 3;
      box(k, px, py, c - 6, c - 6, light, 7);
      box(k, px, py + 2, c - 6, c - 8, face, 6);
      k.fillStyle = '#ffffff12';
      for (let i = 0; i < 3; i++) k.fillRect(px + 5 + ((x * 13 + y * 7 + i * 17) % (c - 18)), py + 7 + ((x * 5 + y * 11 + i * 9) % (c - 18)), 3, 2);
    }
  }
};

export default {
  id: 'barrier',
  name: 'Barrier',
  icon: '🧱',
  rule: 'Race to the far side. Move your pawn or drop a wall in the way.',
  control: 'Tap a marked square to move, or WALL to build.',
  help: [
    'Reach the far row first. On your turn either move your pawn one square or place one wall.',
    'Tap a marked square to move. Next to your rival you can jump over, or go diagonally if the far side is walled.',
    `You have ${WALLS} walls, two squares long. Tap WALL, tap or drag on the board, ROTATE, then PLACE.`,
    'A wall may never cut off the last way to either goal.',
    `After ${TURN} seconds your pawn steps along its shortest way by itself.`,
    `After ${CAP / 2} turns each, the shorter way to the goal wins, or it is a draw. The starter alternates.`,
  ],
  create(api) {
    const { H } = api;
    const c = Math.min(48, Math.floor((H - 150) / N));
    const x0 = (W - N * c) / 2;
    const y0 = (H - N * c) / 2;
    const s = newState(opener);
    opener = 1 - opener;
    let ghost = null; // wall preview while building
    let drag = null;
    let clock = TURN;
    const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let now = 0; // for drawing only
    let hop = null; // the last step, to draw the pawn on its way
    const by = y0 + N * c + 8; // button row, in the mover's own view
    const buttons = () => (ghost
      ? [['rotate', W / 2 - 164, 104, '⟳ ROTATE'], ['place', W / 2 - 52, 104, 'PLACE'], ['back', W / 2 + 60, 104, 'BACK']]
      : [['wall', W / 2 - 80, 160, `🧱 WALL (${s.left[s.turn]})`]]);
    function act(a) {
      if (a.to) hop = { p: s.turn, from: [...s.pawns[s.turn]], start: now };
      play(s, a);
      ghost = null;
      drag = null;
      clock = TURN;
      const w = result(s);
      api.sfx(a.wall ? 'hit' : 'tap');
      if (w === null) return;
      api.end(w, s.plies >= CAP ? `Turn limit. Steps left ${pathLength(s.walls, s.pawns[0], 0)} to ${pathLength(s.walls, s.pawns[1], 1)}` : 'Reached the far side');
    }
    const aim = (x, y) => {
      const snap = (v) => Math.max(0, Math.min(N - 2, Math.round(v / c) - 1));
      ghost = { ...ghost, x: snap(x - x0), y: snap(y - y0) };
    };
    return {
      down({ x, y, id }) {
        const lx = s.turn ? W - x : x;
        const ly = s.turn ? H - y : y;
        if (ly >= by && ly <= by + 56) {
          const hit = buttons().find(([, bx, w]) => lx >= bx && lx <= bx + w)?.[0];
          if (hit === 'wall' && s.left[s.turn]) ghost = { x: 2, y: 2, o: 'h' };
          if (hit === 'back') ghost = null;
          if (hit === 'rotate') ghost.o = ghost.o === 'h' ? 'v' : 'h';
          if (hit === 'place') {
            if (wallError(s, ghost)) api.sfx('bad');
            else return act({ wall: ghost });
          }
          if (hit) api.sfx('tap');
          return;
        }
        if (x < x0 || x > x0 + N * c || y < y0 || y > y0 + N * c) return;
        if (ghost) {
          drag = id;
          return aim(x, y);
        }
        const cx = Math.floor((x - x0) / c);
        const cy = Math.floor((y - y0) / c);
        const to = pawnMoves(s).find((m) => m[0] === cx && m[1] === cy);
        if (to) act({ to });
      },
      move({ x, y, id }) { if (ghost && id === drag) aim(x, y); },
      up({ id }) { if (id === drag) drag = null; },
      update(dt) {
        now += dt;
        clock -= dt;
        if (clock <= 0) act(autoAction(s));
        const left = Math.ceil((CAP - s.plies) / 2);
        for (const p of [0, 1]) api.status(p, `walls ${s.left[p]} · ${s.turn === p ? `YOUR TURN ${Math.ceil(clock)}s` : 'wait'}${left <= 8 ? ` · last ${left} turns` : ''}`);
      },
      draw(g) {
        // The art maps 1:1 onto the screen, where filtering shows nothing and costs a lot.
        g.imageSmoothingEnabled = false;
        stamp(g, 'barrier-board', W / 2, y0 + (N * c) / 2, N * c + 10, N * c + 10, stones(c), 0, true);
        g.imageSmoothingEnabled = true;
        if (!ghost) {
          for (const [x, y] of pawnMoves(s)) {
            g.strokeStyle = COLORS[s.turn];
            g.lineWidth = 3;
            g.setLineDash([6, 4]);
            g.strokeRect(x0 + x * c + 7, y0 + y * c + 7, c - 14, c - 14);
            g.setLineDash([]);
          }
        }
        const wall = (w, color) => {
          const x = x0 + (w.x + 1) * c;
          const y = y0 + (w.y + 1) * c;
          const flat = w.o === 'h';
          const rect = flat ? [x - c + 3, y - 4, c * 2 - 6, 8] : [x - 4, y - c + 3, 8, c * 2 - 6];
          if (w.p !== undefined) box(g, rect[0], rect[1] + 3, rect[2], rect[3], '#000a', 4);
          box(g, ...rect, color, 4);
          // A lit upper edge, so the wall stands above the floor.
          if (w.p !== undefined) box(g, rect[0] + 2, rect[1] + 1, rect[2] - 4, 2, '#ffffff55', 1);
          // Owner mark: a dot for blue, a square for red.
          if (w.p !== undefined) box(g, x - 3, y - 3, 6, 6, '#fff', w.p ? 0 : 3);
        };
        for (const w of s.walls) wall(w, COLORS[w.p]);
        const error = ghost && wallError(s, ghost);
        if (ghost) wall(ghost, error ? '#888c' : '#ffe36b');
        for (const p of [0, 1]) {
          let [x, y] = s.pawns[p];
          let lift = 0;
          const t = hop?.p === p && !still ? (now - hop.start) / HOP : 1;
          if (t < 1) {
            x += (hop.from[0] - x) * (1 - t);
            y += (hop.from[1] - y) * (1 - t);
            lift = Math.sin(t * Math.PI) * 8;
          }
          avatar(g, x0 + (x + 0.5) * c, y0 + (y + 0.5) * c - (p ? -lift : lift), c * 0.33, p, { lift });
        }
        for (const p of [0, 1]) {
          g.save();
          if (p) {
            g.translate(W, H);
            g.rotate(Math.PI);
          }
          text(g, p === s.turn ? error || (ghost ? 'Aim on the board, then PLACE' : 'YOUR TURN') : `${NAMES[s.turn]} is thinking`,
            W / 2, by + 68, 14, error ? '#ffe36b' : p === s.turn ? COLORS[p] : '#8890c0');
          if (p === s.turn) {
            for (const [name, bx, w, label] of buttons()) {
              const off = (name === 'place' && error) || (name === 'wall' && !s.left[p]);
              box(g, bx, by, w, 52, off ? '#3a3d5c' : name === 'place' ? '#2fbf71' : '#4a50a8', 12);
              text(g, label, bx + w / 2, by + 27, 16, off ? '#999' : '#fff');
            }
          }
          g.restore();
        }
      },
    };
  },
};
