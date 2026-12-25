import { box, COLORS, NAMES, text, winnerOf } from '../engine.js';

export const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
/** Returns the winning line or null. */
export const winLine = (b) => LINES.find(([a, c, d]) => b[a] !== null && b[a] === b[c] && b[a] === b[d]) || null;

export default {
  id: 'tictactoe',
  name: 'Tic Tac Toe',
  icon: '❌',
  rule: 'Three in a row wins the round. First to 3, at most 5 rounds.',
  control: 'Blue draws O, red draws X. Tap a square on your turn.',
  help: [
    'Blue is O, red is X. Tap a square on your turn.',
    'Three in a row wins the round. A full board is a drawn round.',
    'The starter alternates. After 10 seconds idle a random square is played.',
    'First to 3 rounds, at most 5. Then most rounds wins, or it is a draw.',
  ],
  create(api) {
    const { W, H } = api;
    const S = 312;
    const x0 = (W - S) / 2;
    const y0 = (H - S) / 2;
    const c = S / 3;
    const score = [0, 0];
    let round = 0;
    let starter = Math.random() < 0.5 ? 0 : 1;
    let turn = starter;
    let board = Array(9).fill(null);
    let line = null;
    let wait = 0;
    let clock = 10;
    let message = '';
    function place(i) {
      if (wait > 0 || board[i] !== null) return;
      board[i] = turn;
      api.sfx('tap');
      api.burst(x0 + ((i % 3) + 0.5) * c, y0 + (Math.floor(i / 3) + 0.5) * c, COLORS[turn], 8);
      line = winLine(board);
      if (line) {
        score[turn]++;
        message = `${NAMES[turn]} takes it`;
        wait = 1.3;
        api.sfx('good');
      } else if (board.every((v) => v !== null)) {
        message = 'Round drawn';
        wait = 1.3;
      } else turn = 1 - turn;
      clock = 10;
    }
    return {
      down({ x, y }) {
        const cx = Math.floor((x - x0) / c);
        const cy = Math.floor((y - y0) / c);
        if (cx >= 0 && cx < 3 && cy >= 0 && cy < 3) place(cy * 3 + cx);
      },
      update(dt) {
        if (wait > 0) {
          wait -= dt;
          if (wait <= 0) {
            round++;
            if (Math.max(...score) >= 3 || round >= 5) return api.end(winnerOf(...score), `Rounds ${score[0]} to ${score[1]}`);
            starter = 1 - starter;
            turn = starter;
            board = Array(9).fill(null);
            line = null;
            message = '';
            clock = 10;
          }
        } else {
          clock -= dt;
          // Idle turns play a random square so the match always ends.
          if (clock <= 0) {
            const free = board.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
            place(free[Math.floor(Math.random() * free.length)]);
          }
        }
        for (const p of [0, 1]) api.status(p, `${p ? 'X' : 'O'} · ${score[p]} won · ${message || (turn === p ? `YOUR TURN ${Math.ceil(clock)}s` : 'wait')}`);
      },
      draw(g) {
        for (let i = 0; i < 9; i++) {
          const x = x0 + (i % 3) * c;
          const y = y0 + Math.floor(i / 3) * c;
          box(g, x + 4, y + 4, c - 8, c - 8, line?.includes(i) ? '#59601f' : '#2a2f5e', 14);
          if (board[i] === null) continue;
          g.lineWidth = 12;
          g.lineCap = 'round';
          g.strokeStyle = COLORS[board[i]];
          g.beginPath();
          if (board[i]) {
            g.moveTo(x + 24, y + 24);
            g.lineTo(x + c - 24, y + c - 24);
            g.moveTo(x + c - 24, y + 24);
            g.lineTo(x + 24, y + c - 24);
          } else g.arc(x + c / 2, y + c / 2, c / 2 - 25, 0, 7);
          g.stroke();
        }
        // Turn marker on the side of the player who moves.
        const edge = (H - S) / 2;
        const msg = message || 'YOUR TURN';
        if (edge > 16) text(g, msg, W / 2, turn ? edge / 2 : H - edge / 2, Math.min(20, edge - 4), COLORS[turn], turn ? Math.PI : 0);
      },
    };
  },
};
