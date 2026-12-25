import { avatar, box, COLORS, disc, rand, text, winnerOf } from '../engine.js';

const GOAL = 3;

export default {
  id: 'crossy',
  name: 'Crossy Road',
  icon: '🐔',
  rule: `Cross the road ${GOAL} times first. A car sends you back. 90s limit.`,
  control: '▲ hops forward, ◀ ▶ step sideways.',
  help: [
    '▲ hops forward, ◀ and ▶ step sideways, from your own point of view.',
    'A car sends you back to your start.',
    'Reaching the far side is one crossing, then you start again. First to 3 wins.',
    'After 90 seconds whoever got further wins. Dead even is a draw.',
  ],
  controls: [{ id: 'left', label: '◀', aria: 'left' }, { id: 'up', label: '▲', aria: 'forward' }, { id: 'right', label: '▶', aria: 'right' }],
  create(api) {
    const { W, H } = api;
    const rows = Math.floor(H / 40);
    const rh = H / rows;
    const step = 40;
    const lanes = Array(rows).fill(null);
    // Top half is generated and mirrored (opposite direction), so both players cross the same road.
    for (let r = 1; r < Math.ceil(rows / 2); r++) {
      if (rows >= 11 && r === Math.floor(rows / 2)) continue; // median strip
      const len = rand(36, 62);
      const gap = rand(125, 190); // always wide enough for a hop between cars
      const count = Math.ceil((W + len) / (len + gap)) + 1;
      const speed = rand(45, 90) * (r % 2 ? 1 : -1);
      const offset = rand(0, 200);
      const color = ['#ffb020', '#2fbf71', '#c36bff', '#ff7a45'][r % 4];
      lanes[r] = { len, gap, count, speed, offset, color };
      lanes[rows - 1 - r] = { len, gap, count, speed: -speed, offset, color, mirror: true };
    }
    const home = (p) => (p ? 0 : rows - 1);
    const players = [0, 1].map((p) => ({ x: W / 2 + (p ? -step : step), row: home(p), wins: 0, stun: 0 }));
    let time = 0;
    const cars = (lane) => {
      const period = lane.len + lane.gap;
      const span = period * lane.count;
      const speed = lane.mirror ? -lane.speed : lane.speed;
      return Array.from({ length: lane.count }, (_, i) => {
        const x = ((((lane.offset + i * period + time * speed) % span) + span) % span) - lane.len;
        // The mirrored lane is the point reflection of its twin.
        return lane.mirror ? W - x - lane.len : x;
      });
    };
    return {
      press(p, id) {
        const pl = players[p];
        if (pl.stun > 0) return;
        const side = p ? -1 : 1; // player 2 sees the board upside down
        if (id === 'up') pl.row += p ? 1 : -1;
        else if (id === 'left' || id === 'right') pl.x = Math.max(20, Math.min(W - 20, pl.x + (id === 'left' ? -step : step) * side));
        else return;
        api.sfx('tap');
      },
      update(dt) {
        time += dt;
        const done = [false, false];
        players.forEach((pl, p) => {
          pl.stun -= dt;
          const lane = lanes[pl.row];
          if (lane && cars(lane).some((x) => pl.x + 10 > x && pl.x - 10 < x + lane.len)) {
            api.burst(pl.x, (pl.row + 0.5) * rh, COLORS[p], 18);
            api.shake(5);
            api.sfx('boom');
            pl.row = home(p);
            pl.stun = 0.6;
          }
          if (pl.row === home(1 - p)) {
            done[p] = true;
            pl.wins++;
            pl.row = home(p);
            api.sfx('good');
            api.burst(pl.x, (home(1 - p) + 0.5) * rh, '#ffe36b', 24);
          }
        });
        const [a, b] = players;
        const progress = (pl, p) => pl.wins * rows + Math.abs(pl.row - home(p));
        if ((done[0] || done[1]) && Math.max(a.wins, b.wins) >= GOAL) api.end(winnerOf(a.wins, b.wins), `Crossings ${a.wins} to ${b.wins}`);
        else if (time >= 90) api.end(winnerOf(progress(a, 0), progress(b, 1)), `Time! Crossings ${a.wins} to ${b.wins}`);
        players.forEach((pl, p) => api.status(p, `${pl.wins}/${GOAL} crossings · ${Math.max(0, Math.ceil(90 - time))}s`));
      },
      draw(g) {
        for (let r = 0; r < rows; r++) {
          const lane = lanes[r];
          box(g, 0, r * rh, W, rh, lane ? '#2b2d3d' : '#2f7a4a', 0);
          if (!lane) continue;
          for (let x = 8; x < W; x += 44) box(g, x, r * rh, 20, 1.5, '#ffffff30', 0);
          for (const x of cars(lane)) {
            box(g, x, r * rh + 6, lane.len, rh - 12, lane.color, 8);
            box(g, x + (lane.speed > 0 ? lane.len - 17 : 7), r * rh + 9, 10, rh - 18, '#cfefff', 3);
            disc(g, x + (lane.speed > 0 ? lane.len - 2 : 2), r * rh + rh / 2, 3, '#fff6a8');
          }
        }
        text(g, '🏁 RED GOAL', W - 62, H - rh / 2, 13, '#ffd0d5', Math.PI);
        text(g, '🏁 BLUE GOAL', 66, rh / 2, 13, '#cfe6ff');
        players.forEach((pl, p) => {
          if (pl.stun > 0 && Math.floor(pl.stun * 12) % 2) return;
          avatar(g, pl.x, (pl.row + 0.5) * rh, 13, p);
        });
      },
    };
  },
};
