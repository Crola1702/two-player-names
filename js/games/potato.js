import { avatar, box, COLORS, disc, NAMES, rand, text, W } from '../engine.js';

export const FUSE_MIN = 8;
export const FUSE_MAX = 18;
export const GRACE = 2;
const WINS = 3;
const FLIGHT = 0.6;
export const TASKS = ['tap', 'chase', 'swipe', 'order'];
const LABEL = { tap: 'TAP THE POTATO', chase: 'CATCH IT 3 TIMES', swipe: 'SWIPE THE ARROW', order: 'TAP 1, 2, 3' };
const ARROWS = [['⬆', 0, -1], ['➡', 1, 0], ['⬇', 0, 1], ['⬅', -1, 0]];

export const newFuse = (r = Math.random()) => FUSE_MIN + r * (FUSE_MAX - FUSE_MIN);
/**
 * A catch never leaves less than the grace time. Each rescue shrinks the next one,
 * so all rescues add at most GRACE / 0.15 seconds and a round always ends.
 */
export function catchFuse(left, rescues) {
  const min = GRACE * 0.85 ** rescues;
  return left >= min ? [left, rescues] : [min, rescues + 1];
}
/** The k-th task of a round, the same for both players: every kind once per shuffled block. */
export function taskAt(order, k, random = Math.random) {
  while (order.length <= k) order.push(...[...TASKS].map((t) => [random(), t]).sort((a, b) => a[0] - b[0]).map((v) => v[1]));
  return order[k];
}

export default {
  id: 'potato',
  name: 'Hot Potato',
  icon: '🥔',
  rule: `Finish the task to throw the potato back. Do not be holding it when it blows. First to ${WINS}.`,
  control: 'Do the task on your half of the screen.',
  help: [
    'Whoever holds the potato does the task on their half to throw it back.',
    'Tasks: tap it as it hops, catch the moving one, swipe the arrow, or tap 1, 2, 3 in order.',
    'A wrong swipe, a wrong number or a missed catch freezes you for a moment.',
    'The fuse is hidden and random. Ticks get faster with time, but not when it will blow.',
    'Just after a catch you always get a little time. It shrinks each time it saves someone.',
    `Holding it when it blows loses the round. First to ${WINS} wins. Who starts alternates.`,
  ],
  create(api) {
    const { H } = api;
    const half = H / 2;
    const score = [0, 0];
    let starter = Math.random() < 0.5 ? 0 : 1;
    let holder = starter;
    let fuse, rescues, passes, order, task, flight, boom, age, tick, lock, swipe;
    // Everything a player sees and touches is laid out in their own view: y runs from the centre line to their edge.
    const local = (p, x, y) => (p ? [W - x, half - y] : [x, y - half]);
    const spot = () => [rand(60, W - 60), rand(half * 0.38, half - 80)];
    function deal() {
      const kind = taskAt(order, Math.floor(passes / 2));
      task = { kind, done: 0, need: 3, at: spot(), phase: rand(0, 7) };
      if (kind === 'tap') task.need = 5;
      if (kind === 'swipe') task.dirs = [0, 1, 2].map(() => Math.floor(Math.random() * 4));
      if (kind === 'order') {
        // Three separate columns so the numbers never overlap.
        const cols = [70, W / 2, W - 70].sort(() => Math.random() - 0.5);
        task.points = cols.map((x) => [x, rand(half * 0.4, half - 75)]);
      }
      swipe = null;
      lock = 0;
    }
    function reset() {
      holder = starter;
      fuse = newFuse();
      rescues = passes = 0;
      order = [];
      flight = 0;
      boom = 0;
      age = tick = 0;
      deal();
    }
    reset();
    const chaseAt = () => {
      const t = age * 2.1 + task.phase;
      return [W / 2 + Math.sin(t) * 115, half * 0.6 + Math.sin(t * 1.7) * (half * 0.2)];
    };
    function advance(at) {
      task.done++;
      api.sfx('tap');
      api.burst(...(holder ? [W - at[0], half - at[1]] : [at[0], half + at[1]]), '#ffe36b', 6);
      if (task.kind === 'tap') task.at = spot(); // it hops, so mashing one spot fails
      if (task.done < task.need) return;
      holder = 1 - holder;
      passes++;
      flight = FLIGHT;
      swipe = null;
      api.sfx('shot');
    }
    const fail = () => {
      lock = 0.5;
      api.sfx('bad');
    };
    const near = ([x, y], [tx, ty], r) => Math.hypot(x - tx, y - ty) < r;
    return {
      down({ x, y, id }) {
        if (boom || flight || lock > 0) return;
        const at = local(holder, x, y);
        if (at[1] < 0 || at[1] > half) return;
        if (task.kind === 'swipe') swipe = { id, at };
        else if (task.kind === 'tap') { if (near(at, task.at, 56)) advance(at); }
        else if (task.kind === 'chase') { if (near(at, chaseAt(), 46)) advance(at); else fail(); }
        else {
          const i = task.points.findIndex((pt) => near(at, pt, 40));
          if (i === task.done) advance(at);
          else if (i > task.done) fail();
        }
      },
      move({ x, y, id }) {
        if (boom || flight || lock > 0 || swipe?.id !== id) return;
        const at = local(holder, x, y);
        const dx = at[0] - swipe.at[0];
        const dy = at[1] - swipe.at[1];
        if (Math.hypot(dx, dy) < 45) return;
        const [, ax, ay] = ARROWS[task.dirs[task.done]];
        swipe = null;
        if (dx * ax + dy * ay > Math.hypot(dx, dy) * 0.7) advance(at);
        else fail();
      },
      up({ id }) { if (swipe?.id === id) swipe = null; },
      update(dt) {
        for (const p of [0, 1]) api.status(p, `${score[p]} of ${WINS} · ${boom ? (holder === p ? 'BOOM!' : 'round won') : holder === p ? 'THROW IT!' : 'wait'}`);
        if (boom) {
          boom -= dt;
          if (boom > 0) return;
          if (score[1 - holder] >= WINS) return api.end(1 - holder, `Rounds ${score[0]} to ${score[1]}`);
          starter = 1 - starter;
          return reset();
        }
        age += dt;
        tick -= dt;
        if (tick <= 0) {
          // Driven by the age of the round only, so it cannot give the fuse away.
          tick = Math.max(0.22, 0.9 - age * 0.04) * rand(0.85, 1.15);
          api.sfx('tap');
        }
        if (flight) {
          flight -= dt;
          if (flight > 0) return;
          flight = 0;
          [fuse, rescues] = catchFuse(fuse, rescues);
          return deal();
        }
        lock -= dt;
        fuse -= dt;
        if (fuse <= 0) {
          boom = 1.8;
          score[1 - holder]++;
          api.sfx('boom');
          api.shake(14);
          api.burst(W / 2, holder ? half * 0.4 : half * 1.6, '#ffb347', 60);
        }
      },
      draw(g) {
        box(g, 0, 0, W, half, holder === 1 ? '#3b1d33' : '#151631', 0);
        box(g, 0, half, W, half, holder === 0 ? '#172f52' : '#151631', 0);
        box(g, 0, half - 2, W, 4, '#ffffff30', 2);
        const hurry = Math.min(1, age / 15);
        const potato = (x, y, size) => text(g, '🥔', x + rand(-3, 3) * hurry, y + rand(-3, 3) * hurry, size);
        for (const p of [0, 1]) {
          g.save();
          if (p) {
            g.translate(W, half);
            g.rotate(Math.PI);
          } else g.translate(0, half);
          avatar(g, 26, half - 22, 14, p);
          for (let i = 0; i < WINS; i++) disc(g, 56 + i * 20, half - 22, 7, i < score[p] ? '#ffe36b' : '#ffffff25');
          if (boom) text(g, holder === p ? '💥 BOOM!' : 'ROUND TO YOU!', W / 2, half / 2, 34, holder === p ? '#ffb347' : '#ffe36b');
          else if (p !== holder) text(g, flight ? 'INCOMING...' : `${NAMES[holder]} has it`, W / 2, half / 2, 22, '#8890c0');
          else if (flight) text(g, 'THROWN!', W / 2, half / 2, 30, '#ffe36b');
          else {
            text(g, LABEL[task.kind], W / 2, 26, 21, '#fff');
            text(g, lock > 0 ? 'OOPS...' : `${task.done} / ${task.need}`, W / 2, 52, 15, lock > 0 ? '#ff9aa5' : '#ffe36b');
            if (task.kind === 'tap') {
              disc(g, ...task.at, 46, '#ffffff22');
              potato(...task.at, 56);
            }
            if (task.kind === 'chase') {
              disc(g, ...chaseAt(), 34, '#ffffff22');
              potato(...chaseAt(), 40);
            }
            if (task.kind === 'swipe') {
              potato(W / 2, half * 0.34, 34);
              text(g, ARROWS[task.dirs[task.done]][0], W / 2, half * 0.65, 84, '#ffe36b');
            }
            if (task.kind === 'order') {
              task.points.forEach(([x, y], i) => {
                disc(g, x, y, 32, i < task.done ? '#2fbf71' : '#4a50a8');
                text(g, String(i + 1), x, y + 1, 28);
              });
            }
          }
          g.restore();
        }
        if (flight) {
          const k = 1 - flight / FLIGHT;
          potato(W / 2, half + (holder ? 1 : -1) * (0.5 - k) * half, 44 + Math.sin(k * Math.PI) * 30);
        } else if (!boom) potato(holder ? 26 : W - 26, holder ? 22 : H - 22, 30);
      },
    };
  },
};
