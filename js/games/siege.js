import { backdrop, box, cached, COLORS, disc, layer, shadow, text, W, winnerOf } from '../engine.js';

export const LANE = 400; // simulation length of a lane, independent of the screen
export const GATE_HP = 30;
export const SUDDEN = 90;
const MAX_UNITS = 8;

export const UNITS = {
  runner: { cost: 2, hp: 34, speed: 46, dps: 11, range: 14, gate: 3 },
  shield: { cost: 3, hp: 80, speed: 30, dps: 10, range: 14, gate: 3 },
  archer: { cost: 4, hp: 30, speed: 26, dps: 11, range: 90, gate: 3 },
  ram: { cost: 5, hp: 130, speed: 24, dps: 8, range: 14, gate: 12 },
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

/** Grass, three dirt lanes and both castles. `sudden` scorches the field. */
function field(c, w, h, sudden) {
  const top = CARD_H + CASTLE_H;
  const laneW = w / 3;
  backdrop(c, w, h, '#000', '#000', () => {
    c.fillStyle = sudden ? '#3a2430' : '#2c5a39';
    c.fillRect(0, 0, w, h);
    c.fillStyle = sudden ? '#ff5b2e26' : '#7fd86b30';
    for (let i = 0; i < 90; i++) c.fillRect((i * 97) % w, top + ((i * 61) % (h - top * 2)), 2, 5);
    for (let i = 0; i < 3; i++) {
      const x = i * laneW + 14;
      box(c, x - 3, top, laneW - 22, h - top * 2, '#0003', 0);
      box(c, x, top, laneW - 28, h - top * 2, '#8f7450', 0);
      c.fillStyle = '#0000001f';
      for (let y = top + 8; y < h - top; y += 22) c.fillRect(x + 6 + ((y * 7 + i * 31) % (laneW - 46)), y, 9, 4);
    }
    for (const p of [0, 1]) {
      c.save();
      if (p) {
        c.translate(w, h);
        c.rotate(Math.PI);
      }
      // Castle wall with battlements.
      const y = h - top;
      box(c, 0, y + 3, w, CASTLE_H - 3, '#5d607a', 0);
      box(c, 0, y + 6, w, CASTLE_H - 14, '#8b8fa8', 0);
      for (let x = 2; x < w; x += 30) {
        box(c, x, y, 18, 10, '#8b8fa8', 2);
        box(c, x + 2, y + 1, 14, 2, '#c3c7da', 0);
      }
      c.fillStyle = '#0003';
      for (let x = 0; x < w; x += 24) c.fillRect(x, y + 19, 1.5, 9);
      box(c, 0, h - CARD_H, w, CARD_H, '#151730', 0);
      c.restore();
    }
  });
}

/** The four troops as white silhouettes in a 40x40 box, told apart by outline alone. */
function troop(c, type) {
  c.fillStyle = c.strokeStyle = '#fff';
  c.lineCap = c.lineJoin = 'round';
  c.shadowColor = '#000a';
  c.shadowBlur = 3;
  const line = (width, ...pts) => {
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
    c.stroke();
  };
  if (type === 'runner') {
    disc(c, 25, 9, 4.5, '#fff');
    line(5, 23, 16, 18, 25);
    line(3.5, 22, 17, 29, 21, 33, 17);
    line(3.5, 22, 17, 15, 17, 13, 22);
    line(4, 18, 25, 25, 29, 23, 36);
    line(4, 18, 25, 13, 31, 6, 30);
    line(2, 4, 14, 11, 14);
    line(2, 3, 21, 9, 21);
  } else if (type === 'shield') {
    c.beginPath();
    c.moveTo(20, 4);
    c.lineTo(34, 9);
    c.quadraticCurveTo(33, 29, 20, 37);
    c.quadraticCurveTo(7, 29, 6, 9);
    c.closePath();
    c.fill();
    c.shadowBlur = 0;
    c.strokeStyle = '#20233f';
    line(4, 20, 10, 20, 30);
    line(4, 12, 17, 28, 17);
  } else if (type === 'archer') {
    c.lineWidth = 4;
    c.beginPath();
    c.arc(13, 20, 17, -1.15, 1.15);
    c.stroke();
    line(1.5, 20, 5, 20, 35);
    line(3, 5, 20, 33, 20);
    line(3, 28, 14, 36, 20, 28, 26);
    line(2.5, 5, 20, 2, 15);
    line(2.5, 5, 20, 2, 25);
  } else {
    // A ram's head with curled horns, seen from the front.
    for (const side of [-1, 1]) {
      c.lineWidth = 5;
      c.beginPath();
      c.arc(20 + side * 11, 15, 8, -Math.PI / 2, side > 0 ? Math.PI * 0.85 : -Math.PI * 1.85, side < 0);
      c.stroke();
    }
    c.beginPath();
    c.moveTo(11, 10);
    c.lineTo(29, 10);
    c.lineTo(24, 36);
    c.lineTo(16, 36);
    c.fill();
    c.shadowBlur = 0;
    disc(c, 16, 19, 2, '#20233f');
    disc(c, 24, 19, 2, '#20233f');
  }
}

export default {
  id: 'siege',
  name: 'Fatal Siege',
  icon: '🏰',
  opaque: true,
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
          } else api.burst(x, yOf(e.u), COLORS[e.u.p], 8, 'chip');
        }
        for (const f of flash) f.forEach((v, i) => { f[i] = Math.max(0, v - dt); });
        const gates = s.hp.map((v) => Math.max(0, Math.ceil(v)));
        for (const p of [0, 1]) api.status(p, `Gate ${gates[p]} · Rival ${gates[1 - p]}${s.t > SUDDEN ? ' · SUDDEN DEATH' : ''}`);
        if (s.winner !== null) api.end(s.winner, `Gates ${gates[0]} to ${gates[1]}`);
      },
      draw(g) {
        const sudden = s.t > SUDDEN;
        // One cache lookup per troop and frame, however many are on the field.
        const art = {};
        for (const type of TYPES) art[type] = cached(g, `siege|${type}`, 40, 40, (c) => troop(c, type));
        const soldier = (type, x, y, size) => g.drawImage(art[type], x - size / 2, y - size / 2, size, size);
        layer(g, `siege|field|${sudden}`, H, (c) => field(c, W, H, sudden), true);
        for (const p of [0, 1]) {
          g.save();
          if (p) {
            g.translate(W, H);
            g.rotate(Math.PI);
          }
          const y = H - top;
          for (let i = 0; i < 3; i++) {
            const hit = flash[p][p ? 2 - i : i];
            // A struck gate rattles.
            const x = ((p ? 2 - i : i) + 0.5) * laneW - 16 + (hit ? Math.sin(hit * 90) * 2 : 0);
            box(g, x, y + 10, 32, 24, '#3a2414', 12);
            box(g, x + 3, y + 13, 26, 21, hit ? '#fff' : '#7a5030', 10);
            g.fillStyle = '#0005';
            for (const dx of [10, 16, 22]) g.fillRect(x + dx - 0.5, y + 14, 1, 20);
          }
          box(g, 6, y + 14, 52, 14, '#000c', 5);
          box(g, 8, y + 16, Math.max(0, 48 * (s.hp[p] / GATE_HP)), 10, COLORS[p], 4);
          TYPES.forEach((type, i) => {
            const u = UNITS[type];
            const x = i * (W / 4) + 3;
            const ready = s.energy[p] >= u.cost;
            box(g, x, H - CARD_H + 7, W / 4 - 6, CARD_H - 10, pick[p] === type ? COLORS[p] : '#2c2f55', 8);
            g.globalAlpha = ready ? 1 : 0.4;
            soldier(type, x + 24, H - CARD_H + 24, 30);
            text(g, String(u.cost), x + 64, H - CARD_H + 24, 20, '#ffe36b');
            // The counter is on the card: what this troop beats.
            text(g, 'beats', x + 28, H - 14, 12);
            soldier(BEATS[type], x + 58, H - 15, 20);
            g.globalAlpha = 1;
          });
          // Energy bar with ten notches.
          g.fillStyle = '#000a';
          g.fillRect(0, H - CARD_H, W, 5);
          g.fillStyle = '#ffe36b';
          g.fillRect(0, H - CARD_H, W * Math.max(0, Math.min(1, s.energy[p] / 10)), 5);
          g.fillStyle = '#151730';
          for (let i = 1; i < 10; i++) g.fillRect(i * 36 - 1.5, H - CARD_H, 3, 5);
          g.restore();
        }
        for (const u of s.units) {
          const stat = UNITS[u.type];
          // Spread units sharing a lane so stacks stay readable.
          const x = (u.lane + 0.5) * laneW + (u.p ? -16 : 16) * (u.type === 'archer' ? 1.5 : 0.6);
          const y = yOf(u);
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
          shadow(g, x, y + (u.p ? -3 : 3), r, 0.5);
          if (u.p) box(g, x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8, COLORS[1], 4);
          else disc(g, x, y, r, COLORS[0]);
          g.strokeStyle = '#fff';
          g.lineWidth = 1.5;
          g.beginPath();
          if (u.p) g.roundRect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8, 4);
          else g.arc(x, y, r, 0, 7);
          g.stroke();
          // Bob while walking, shake while fighting.
          const step = u.fight ? Math.sin(s.t * 40 + u.d) * 1.5 : Math.abs(Math.sin(u.d / 6)) * 2;
          if (u.p) {
            g.save();
            g.translate(x, y + step);
            g.rotate(Math.PI);
            soldier(u.type, 0, 0, r * 1.7);
            g.restore();
          } else soldier(u.type, x, y - step, r * 1.7);
          box(g, x - 14, y + (u.p ? r + 1 : -r - 5), 28, 4, '#0009', 2);
          box(g, x - 14, y + (u.p ? r + 1 : -r - 5), 28 * (u.hp / stat.hp), 4, '#7dff8a', 2);
        }
      },
    };
  },
};
