import { box, COLORS, disc, rand, text, W, winnerOf } from '../engine.js';

export const LANE = 400; // simulation length of a lane, independent of the screen
export const GATE_HP = 30;
export const SUDDEN = 90;
const MAX_UNITS = 8;

export const UNITS = {
  runner: { icon: '🏃', cost: 2, hp: 34, speed: 46, dps: 11, range: 14, gate: 3 },
  shield: { icon: '🛡️', cost: 3, hp: 80, speed: 30, dps: 10, range: 14, gate: 3 },
  archer: { icon: '🏹', cost: 4, hp: 30, speed: 26, dps: 11, range: 90, gate: 3 },
  ram: { icon: '🐏', cost: 5, hp: 130, speed: 24, dps: 8, range: 14, gate: 12 },
};
export const TYPES = Object.keys(UNITS);
/** Each unit beats exactly one other: damage is multiplied against it and divided the other way. */
export const BEATS = { archer: 'runner', runner: 'ram', ram: 'shield', shield: 'archer' };
const power = (a, b) => (BEATS[a] === b ? 2.5 : BEATS[b] === a ? 0.4 : 1);

export const newSiege = () => ({ t: 0, hp: [GATE_HP, GATE_HP], energy: [4, 4], units: [], winner: null });

export function deploy(s, p, type, lane) {
  const u = UNITS[type];
  if (s.winner !== null || s.energy[p] < u.cost || s.units.filter((o) => o.p === p).length >= MAX_UNITS) return false;
  s.energy[p] -= u.cost;
  s.units.push({ p, type, lane, d: 0, hp: u.hp, fight: null });
  return true;
}

/** Advances the battle. `d` is the distance walked from the owner's gate. All damage lands at once. */
export function siegeStep(s, dt) {
  if (s.winner !== null) return [];
  s.t += dt;
  const rate = Math.min(2, 0.8 + s.t / 60);
  for (const p of [0, 1]) s.energy[p] = Math.min(10, s.energy[p] + rate * dt);
  const sudden = s.t > SUDDEN;
  const hurt = new Map();
  const gate = [0, 0];
  const events = [];
  for (const u of s.units) {
    const stat = UNITS[u.type];
    let foe = null;
    for (const o of s.units) {
      if (o.p !== u.p && o.lane === u.lane && LANE - u.d - o.d <= stat.range && (!foe || o.d > foe.d)) foe = o;
    }
    u.fight = foe;
    if (foe) hurt.set(foe, (hurt.get(foe) || 0) + stat.dps * power(u.type, foe.type) * dt);
    else u.d += stat.speed * (sudden ? 1.5 : 1) * dt;
  }
  for (const u of s.units) {
    u.hp -= hurt.get(u) || 0;
    if (u.hp <= 0) events.push({ kind: 'die', u });
    else if (u.d >= LANE) {
      gate[1 - u.p] += UNITS[u.type].gate * (sudden ? 2 : 1);
      events.push({ kind: 'gate', u });
      u.hp = 0;
    }
  }
  s.units = s.units.filter((u) => u.hp > 0);
  // Sudden death: both gates crumble at the same speed.
  for (const p of [0, 1]) s.hp[p] -= gate[p] + (sudden ? 0.8 * dt : 0);
  const [a, b] = s.hp;
  if (a <= 0 || b <= 0) s.winner = winnerOf(Math.max(0, a), Math.max(0, b));
  return events;
}

const CARD_H = 58;
const CASTLE_H = 34;

export default {
  id: 'siege',
  name: 'Fatal Siege',
  icon: '🏰',
  rule: 'Send troops down 3 lanes and break the rival gate.',
  control: 'Tap a troop card, then tap a lane on your side.',
  help: [
    'Tap one of your troop cards, then tap a lane on your half to send it. The card stays selected.',
    'Energy fills by itself, faster as time goes by. Each card shows its cost.',
    'Archer beats Runner, Runner beats Ram, Ram beats Shield, Shield beats Archer.',
    'Troops fight on their own. A troop that reaches the rival gate damages it. A Ram hits four times harder.',
    'After 90 seconds both gates crumble and troops hit twice as hard.',
    'Break the rival gate to win. Gates falling together is a draw.',
  ],
  controls: [],
  create(api) {
    const { H } = api;
    const s = newSiege();
    const pick = ['runner', 'runner'];
    const flash = [[0, 0, 0], [0, 0, 0]];
    const top = CARD_H + CASTLE_H;
    const laneW = W / 3;
    const span = H - top * 2;
    const yOf = (u) => (u.p ? top + (u.d / LANE) * span : H - top - (u.d / LANE) * span);
    return {
      down({ x, y }) {
        const p = y > H / 2 ? 0 : 1;
        // Player 2 sees the board rotated: cards and lanes are mirrored for them.
        const lx = p ? W - x : x;
        const ly = p ? H - y : y;
        if (ly > H - CARD_H) {
          pick[p] = TYPES[Math.max(0, Math.min(3, Math.floor(lx / (W / 4))))];
          api.sfx('tap');
          return;
        }
        const lane = Math.max(0, Math.min(2, Math.floor(x / laneW)));
        if (deploy(s, p, pick[p], lane)) {
          flash[p][lane] = 0.2;
          api.sfx('shot');
        } else api.sfx('bad');
      },
      update(dt) {
        for (const e of siegeStep(s, dt)) {
          const x = (e.u.lane + 0.5) * laneW;
          if (e.kind === 'gate') {
            api.burst(x, e.u.p ? H - top : top, '#ffb347', 18);
            api.shake(e.u.type === 'ram' ? 9 : 4);
            api.sfx('boom');
          } else api.burst(x, yOf(e.u), COLORS[e.u.p], 8);
        }
        for (const f of flash) f.forEach((v, i) => { f[i] = Math.max(0, v - dt); });
        const gates = s.hp.map((v) => Math.max(0, Math.ceil(v)));
        for (const p of [0, 1]) api.status(p, `Gate ${gates[p]} · Rival ${gates[1 - p]}${s.t > SUDDEN ? ' · SUDDEN DEATH' : ''}`);
        if (s.winner !== null) api.end(s.winner, `Gates ${gates[0]} to ${gates[1]}`);
      },
      draw(g) {
        box(g, 0, 0, W, H, s.t > SUDDEN ? '#3a2430' : '#2f5a3a', 0);
        for (let i = 0; i < 3; i++) box(g, i * laneW + 14, top, laneW - 28, span, '#a98a5c', 0);
        for (const p of [0, 1]) {
          g.save();
          if (p) {
            g.translate(W, H);
            g.rotate(Math.PI);
          }
          const y = H - top;
          // Castle: wall, battlements and three gates.
          box(g, 0, y + 6, W, CASTLE_H - 6, '#8b8fa8', 0);
          for (let x = 2; x < W; x += 30) box(g, x, y, 18, 10, '#8b8fa8', 2);
          for (let i = 0; i < 3; i++) box(g, ((p ? 2 - i : i) + 0.5) * laneW - 16, y + 10, 32, 24, flash[p][p ? 2 - i : i] ? '#fff' : '#5a3a22', 12);
          box(g, 6, y + 14, 52, 14, '#0009', 5);
          box(g, 8, y + 16, Math.max(0, 48 * (s.hp[p] / GATE_HP)), 10, COLORS[p], 4);
          box(g, 0, H - CARD_H, W, CARD_H, '#151730', 0);
          TYPES.forEach((type, i) => {
            const u = UNITS[type];
            const x = i * (W / 4) + 3;
            const ready = s.energy[p] >= u.cost;
            box(g, x, H - CARD_H + 7, W / 4 - 6, CARD_H - 10, pick[p] === type ? COLORS[p] : '#2c2f55', 8);
            g.globalAlpha = ready ? 1 : 0.4;
            text(g, u.icon, x + 24, H - CARD_H + 25, 24);
            text(g, String(u.cost), x + 66, H - CARD_H + 25, 20, '#ffe36b');
            // The counter is on the card: what this troop beats.
            text(g, `beats ${UNITS[BEATS[type]].icon}`, x + 42, H - 14, 13);
            g.globalAlpha = 1;
          });
          // Energy: ten pips on the card edge.
          for (let i = 0; i < 10; i++) {
            box(g, i * 36 + 2, H - CARD_H, 32, 5, '#000a', 2);
            box(g, i * 36 + 2, H - CARD_H, 32 * Math.max(0, Math.min(1, s.energy[p] - i)), 5, '#ffe36b', 2);
          }
          g.restore();
        }
        for (const u of s.units) {
          const stat = UNITS[u.type];
          // Spread units sharing a lane so stacks stay readable.
          const x = (u.lane + 0.5) * laneW + (u.p ? -16 : 16) * (u.type === 'archer' ? 1.5 : 0.6);
          const y = yOf(u);
          const rot = u.p ? Math.PI : 0;
          if (u.fight && u.type === 'archer') {
            g.strokeStyle = '#fff9';
            g.lineWidth = 2;
            g.setLineDash([6, 8]);
            g.beginPath();
            g.moveTo(x, y);
            g.lineTo((u.lane + 0.5) * laneW, yOf(u.fight));
            g.stroke();
            g.setLineDash([]);
          }
          const r = u.type === 'ram' ? 23 : u.type === 'shield' ? 20 : 17;
          // Blue troops are round, red troops are square.
          if (u.p) box(g, x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8, COLORS[1], 4);
          else disc(g, x, y, r, COLORS[0]);
          text(g, stat.icon, x, y + (u.fight ? rand(-1.5, 1.5) : 0), r * 1.15, '#fff', rot);
          box(g, x - 14, y + (u.p ? r + 1 : -r - 5), 28, 4, '#0009', 2);
          box(g, x - 14, y + (u.p ? r + 1 : -r - 5), 28 * (u.hp / stat.hp), 4, '#7dff8a', 2);
        }
      },
    };
  },
};
