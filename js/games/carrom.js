import { box, clamp, COLORS, disc, NAMES, rand, text, winnerOf } from '../engine.js';

export const S = 360; // board side
const EDGE = 14; // wooden frame
const PR = 19; // pocket radius
export const POCKETS = [[EDGE + 15, EDGE + 15], [S - EDGE - 15, EDGE + 15], [EDGE + 15, S - EDGE - 15], [S - EDGE - 15, S - EDGE - 15]];
const BASE = 62; // baseline distance from the edge
const SUB = 8;

export const makeDisc = (x, y, type) => ({ x, y, vx: 0, vy: 0, type, r: type === 's' ? 13 : 9.5, m: type === 's' ? 1.7 : 1 });

/** Advances the board by dt with substeps. Returns the discs pocketed during the step. */
export function step(discs, dt) {
  const pocketed = [];
  const h = dt / SUB;
  for (let n = 0; n < SUB; n++) {
    for (const d of discs) {
      if (d.out) continue;
      const v = Math.hypot(d.vx, d.vy);
      if (v > 0) {
        const nv = v - (70 + v * 0.55) * h;
        const k = nv < 5 ? 0 : nv / v;
        d.vx *= k;
        d.vy *= k;
      }
      d.x += d.vx * h;
      d.y += d.vy * h;
      if (POCKETS.some(([px, py]) => Math.hypot(d.x - px, d.y - py) < PR - 2)) {
        d.out = true;
        d.vx = d.vy = 0;
        pocketed.push(d);
        continue;
      }
      const lo = EDGE + d.r;
      const hi = S - EDGE - d.r;
      if (d.x < lo) { d.x = lo; d.vx = Math.abs(d.vx) * 0.75; }
      if (d.x > hi) { d.x = hi; d.vx = -Math.abs(d.vx) * 0.75; }
      if (d.y < lo) { d.y = lo; d.vy = Math.abs(d.vy) * 0.75; }
      if (d.y > hi) { d.y = hi; d.vy = -Math.abs(d.vy) * 0.75; }
    }
    for (let i = 0; i < discs.length; i++) {
      const a = discs[i];
      if (a.out) continue;
      for (let j = i + 1; j < discs.length; j++) {
        const b = discs[j];
        if (b.out) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = a.r + b.r;
        if (d >= min || d === 0) continue;
        const nx = dx / d;
        const ny = dy / d;
        const push = (min - d) / (a.m + b.m);
        a.x -= nx * push * b.m;
        a.y -= ny * push * b.m;
        b.x += nx * push * a.m;
        b.y += ny * push * a.m;
        const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (rel <= 0) continue;
        const impulse = (1.92 * rel) / (1 / a.m + 1 / b.m);
        a.vx -= (impulse / a.m) * nx;
        a.vy -= (impulse / a.m) * ny;
        b.vx += (impulse / b.m) * nx;
        b.vy += (impulse / b.m) * ny;
      }
    }
  }
  return pocketed;
}

/**
 * Turn rules (simplified from tournament carrom: no due debts, no thumbing lines).
 * queen: null (on board) | 'p0'/'p1' pending cover | 0/1 covered.
 * left: coins of each colour still on the board after the shot.
 * shot: { p, coins: [n0, n1], queen: bool, striker: bool }
 */
export function judge(queen, left, shot) {
  const { p, coins } = shot;
  const own = coins[p];
  const res = { queen, again: false, back: [0, 0], queenBack: false, winner: null };
  const pending = `p${p}`;
  if (shot.striker) {
    // Foul: this shot's own coins and one more come back.
    res.back[p] = Math.min(9 - left[p], own + 1);
    if (shot.queen || queen === pending) { res.queen = null; res.queenBack = true; }
  } else {
    if (shot.queen) {
      res.queen = own ? p : pending;
      res.again = true;
    } else if (queen === pending) {
      if (own) res.queen = p;
      else { res.queen = null; res.queenBack = true; }
    }
    if (own) res.again = true;
  }
  const covered = typeof res.queen === 'number';
  for (const c of [p, 1 - p]) {
    if (left[c] + res.back[c] > 0 || res.winner !== null) continue;
    if (covered) res.winner = c;
    else {
      // The last coin cannot leave before the queen is covered.
      res.back[c] = 1;
      if (c === p) res.again = false;
      if (res.queen === pending) { res.queen = null; res.queenBack = true; }
    }
  }
  return res;
}

function setup() {
  const c = S / 2;
  const discs = [makeDisc(c, c, 'q')];
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    discs.push(makeDisc(c + Math.cos(a) * 19.5, c + Math.sin(a) * 19.5, i % 2));
  }
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const r = i % 2 ? 34 : 39;
    discs.push(makeDisc(c + Math.cos(a) * r, c + Math.sin(a) * r, Math.floor((i + 1) / 2) % 2));
  }
  return discs;
}

export default {
  id: 'carrom',
  name: 'Carrom',
  icon: '🎯',
  rule: 'Pocket all 9 of your coins first. The queen needs a cover coin.',
  control: 'Slide anywhere to move the striker. Pull back FROM it and release.',
  help: [
    'Pocket your 9 coins first (blue has dots, red has squares). Pocket one and you shoot again. Pocketing a rival coin counts for them.',
    'Slide to place the striker on your line. To shoot, drag back from the striker and release.',
    'Foul: pocket the striker and that shot’s coins plus one more come back.',
    'Queen: cover her by pocketing your own coin in the same or the next shot, or she returns.',
    'No last coin can leave while the queen is uncovered: it comes back.',
    'After 20 seconds the game shoots for you. After 60 turns, fewest coins left wins, or it is a draw.',
  ],
  create(api) {
    const { W, H } = api;
    const top = (H - S) / 2;
    const discs = setup();
    const striker = makeDisc(S / 2, S - BASE, 's');
    discs.push(striker);
    let turn = Math.random() < 0.5 ? 0 : 1;
    let queen = null;
    let rolling = false;
    let drag = null;
    let clock = 20;
    let turns = 0;
    let shot;
    let shotTime = 0;
    let message = '';
    let messageTime = 0;

    const coinsLeft = () => [0, 1].map((c) => discs.filter((d) => d.type === c && !d.out).length);
    const free = (x, y, r, self) => discs.every((d) => d === self || d.out || Math.hypot(d.x - x, d.y - y) >= d.r + r);
    const baseY = () => (turn ? BASE : S - BASE);
    function place(x) {
      striker.x = clamp(x, 70, S - 70);
      striker.y = baseY();
    }
    function ready() {
      striker.out = false;
      striker.vx = striker.vy = 0;
      place(S / 2);
      for (let i = 1; i < 30 && !free(striker.x, striker.y, striker.r, striker); i++) place(S / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 8);
      clock = 20;
      drag = null;
    }
    ready();
    function shoot(vx, vy) {
      if (rolling || !free(striker.x, striker.y, striker.r - 1, striker)) return false;
      striker.vx = vx;
      striker.vy = vy;
      rolling = true;
      shotTime = 0;
      shot = { p: turn, coins: [0, 0], queen: false, striker: false };
      api.sfx('shot');
      return true;
    }
    function toCentre(d) {
      d.out = false;
      d.vx = d.vy = 0;
      for (let i = 0; i < 200; i++) {
        const a = i * 0.7;
        const x = S / 2 + Math.cos(a) * i * 0.6;
        const y = S / 2 + Math.sin(a) * i * 0.6;
        if (free(x, y, d.r, d)) { d.x = x; d.y = y; return; }
      }
    }
    function settle() {
      rolling = false;
      turns++;
      const res = judge(queen, coinsLeft(), shot);
      queen = res.queen;
      for (const c of [0, 1]) discs.filter((d) => d.type === c && d.out).slice(0, res.back[c]).forEach(toCentre);
      if (res.queenBack) toCentre(discs[0]);
      message = shot.striker ? 'FOUL' : res.back[0] + res.back[1] ? 'COVER THE QUEEN FIRST' : typeof queen === 'string' ? 'NOW COVER THE QUEEN' : res.again ? 'SHOOT AGAIN' : '';
      messageTime = 1.6;
      const left = coinsLeft();
      if (res.winner !== null) api.end(res.winner, `${NAMES[res.winner]} cleared the board`);
      else if (turns >= 60) api.end(winnerOf(left[1], left[0]), 'Turn limit: fewest coins left wins');
      if (!res.again) turn = 1 - turn;
      ready();
    }
    const local = (e) => ({ x: e.x, y: e.y - top });
    const pull = () => {
      const dx = striker.x - drag.x;
      const dy = striker.y - drag.y;
      const len = Math.hypot(dx, dy);
      return { dx: dx / (len || 1), dy: dy / (len || 1), power: clamp((len - 12) / 80, 0, 1) };
    };
    return {
      down(e) {
        if (rolling || drag) return;
        const p = local(e);
        const aim = Math.hypot(p.x - striker.x, p.y - striker.y) < 30;
        drag = { id: e.id, aim, ...p };
        if (!aim) place(p.x);
      },
      move(e) {
        if (!drag || e.id !== drag.id) return;
        Object.assign(drag, local(e));
        if (!drag.aim) place(drag.x);
      },
      up(e) {
        if (!drag || e.id !== drag.id) return;
        if (drag.aim && !e.cancelled) {
          const { dx, dy, power } = pull();
          if (power > 0 && !shoot(dx * (120 + power * 600), dy * (120 + power * 600))) {
            message = 'MOVE THE STRIKER';
            messageTime = 1;
          }
        }
        drag = null;
      },
      update(dt) {
        messageTime -= dt;
        if (rolling) {
          shotTime += dt;
          for (const d of step(discs, dt)) {
            if (d.type === 's') shot.striker = true;
            else if (d.type === 'q') shot.queen = true;
            else shot.coins[d.type]++;
            api.burst(d.x, d.y + top, d.type === 'q' || d.type === 's' ? '#ffd34d' : COLORS[d.type], 14);
            api.sfx('good');
          }
          // Hard cap so a shot can never hang.
          if (shotTime > 8 || discs.every((d) => d.out || (!d.vx && !d.vy))) settle();
        } else {
          clock -= dt;
          if (clock <= 0) { // idle player: the game shoots for them
            for (let i = 0; i < 40 && !free(striker.x, striker.y, striker.r, striker); i++) place(rand(70, S - 70));
            drag = null;
            if (!shoot(rand(-200, 200), (turn ? 1 : -1) * rand(250, 600))) clock = 1;
          }
        }
        const left = coinsLeft();
        for (const p of [0, 1]) api.status(p, `${left[p]} left · ${turn === p ? (rolling ? 'rolling' : `YOUR SHOT ${Math.ceil(clock)}s`) : `${NAMES[turn]} plays`}${queen === p ? ' · 👑' : ''}`);
      },
      draw(g) {
        g.save();
        g.translate(0, top);
        box(g, 0, 0, S, S, '#5b3320', 14);
        box(g, EDGE, EDGE, S - EDGE * 2, S - EDGE * 2, '#e8c690', 2);
        for (const [x, y] of POCKETS) { disc(g, x, y, PR, '#1a0d08'); }
        g.strokeStyle = '#8a4b2a';
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(S / 2, S / 2, 48, 0, 7);
        g.stroke();
        for (let side = 0; side < 4; side++) {
          g.save();
          g.translate(S / 2, S / 2);
          g.rotate((side * Math.PI) / 2);
          g.strokeRect(-S / 2 + 70, S / 2 - BASE - 9, S - 140, 18);
          g.restore();
        }
        // Current baseline highlight.
        box(g, 70, baseY() - 9, S - 140, 18, `${COLORS[turn]}55`, 9);
        for (const d of discs) {
          if (d.out) continue;
          disc(g, d.x + 1.5, d.y + 1.5, d.r, '#0004');
          if (d.type === 's') {
            disc(g, d.x, d.y, d.r, '#fff');
            disc(g, d.x, d.y, d.r - 4, COLORS[turn]);
          } else if (d.type === 'q') {
            disc(g, d.x, d.y, d.r, '#ffd34d');
            text(g, '♛', d.x, d.y + 1, 13, '#6b3b00');
          } else {
            disc(g, d.x, d.y, d.r, COLORS[d.type]);
            if (d.type) box(g, d.x - 3.5, d.y - 3.5, 7, 7, '#fff', 1);
            else disc(g, d.x, d.y, 3.5, '#fff');
          }
        }
        if (drag?.aim) {
          const { dx, dy, power } = pull();
          if (power > 0) {
            g.setLineDash([6, 6]);
            g.strokeStyle = '#1a0d08';
            g.lineWidth = 2.5;
            g.beginPath();
            g.moveTo(striker.x, striker.y);
            g.lineTo(striker.x + dx * (50 + power * 150), striker.y + dy * (50 + power * 150));
            g.stroke();
            g.setLineDash([]);
            g.strokeStyle = power > 0.75 ? '#c0232f' : '#2a7a3f';
            g.lineWidth = 4;
            g.beginPath();
            g.arc(striker.x, striker.y, striker.r + 6, -Math.PI / 2, -Math.PI / 2 + power * Math.PI * 2);
            g.stroke();
          }
        }
        if (messageTime > 0 && message) {
          box(g, 70, S / 2 - 16, S - 140, 32, '#000c', 8);
          text(g, message, S / 2, S / 2, 15, '#fff', turn ? Math.PI : 0);
        }
        g.restore();
      },
    };
  },
};
