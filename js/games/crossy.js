import { avatar, backdrop, box, cached, COLORS, disc, layer, rand, text, winnerOf } from '../engine.js';

const GOAL = 3;

/** Asphalt lanes with kerbs, and grass where nobody drives. */
function paintRoad(c, W, H, lanes, rh) {
  // Looks scattered, but is the same on every repaint.
  const at = (n) => Math.abs((Math.sin(n * 127.1) * 43758.5453) % 1);
  backdrop(c, W, H, '#2b2d3d', '#2b2d3d', () => {
    lanes.forEach((lane, r) => {
      const y = r * rh;
      if (lane) {
        c.fillStyle = '#ffffff40';
        for (let x = 8; x < W; x += 44) c.fillRect(x, y, 20, 1.5);
        return;
      }
      c.fillStyle = '#2f7a4a';
      c.fillRect(0, y, W, rh);
      c.fillStyle = '#1f4a32';
      c.fillRect(0, y, W, 2);
      c.fillRect(0, y + rh - 2, W, 2);
      c.strokeStyle = '#7fd86b66';
      c.lineWidth = 1.5;
      for (let i = 0; i < 22; i++) {
        const x = at(r * 40 + i) * W;
        const ty = y + 8 + at(r * 40 + i + 500) * (rh - 14);
        c.beginPath();
        c.moveTo(x - 3, ty - 3);
        c.lineTo(x, ty + 2);
        c.lineTo(x + 3, ty - 3);
        c.stroke();
      }
    });
  });
}

/** Car of len by h seen from above, nose and headlights towards +x, in a sprite with 14 units of room at each end. */
function paintCar(c, len, h, color, forward) {
  c.translate(14, 4);
  if (!forward) {
    c.translate(len, 0);
    c.scale(-1, 1);
  }
  const beam = c.createRadialGradient(len, h / 2, 0, len, h / 2, 13);
  beam.addColorStop(0, '#fff6a877');
  beam.addColorStop(1, '#fff6a800');
  c.fillStyle = beam;
  c.fillRect(len - 13, h / 2 - 13, 26, 26);
  box(c, -2, 0, len + 4, h + 3, '#0006', 9); // shadow
  c.fillStyle = '#0b0c14';
  for (const x of [5, len - 14]) for (const y of [-2, h - 3]) c.fillRect(x, y, 9, 5);
  box(c, 0, 0, len, h, color, 8);
  c.fillStyle = '#ffffff40';
  c.fillRect(7, 2, len - 14, 2);
  c.fillStyle = '#0003';
  c.fillRect(7, h - 4, len - 14, 2);
  box(c, len - 17, 3, 10, h - 6, '#cfefff', 3);
  box(c, 6, 4, 5, h - 8, '#1d2440', 2);
  for (const y of [5, h - 5]) disc(c, len - 2.5, y, 2.5, '#fff6a8');
}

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
  opaque: true,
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
    const roadKey = `crossy|road|${lanes.map((l) => (l ? 1 : 0)).join('')}`;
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
        // The lanes are random, so the key names them.
        layer(g, roadKey, H, (c) => paintRoad(c, W, H, lanes, rh), true);
        const smooth = g.imageSmoothingEnabled;
        g.imageSmoothingEnabled = false; // cars map 1:1, as layers do
        lanes.forEach((lane, r) => {
          if (!lane) return;
          const len = Math.round(lane.len); // whole units keep the sprites few
          const h = rh - 12;
          const forward = (lane.mirror ? -lane.speed : lane.speed) > 0;
          lane.key ||= `crossy|car|${len}|${lane.color}|${forward}`;
          // One lookup per lane: nothing else is cached while these are drawn.
          const car = cached(g, lane.key, len + 28, h + 8, (c) => paintCar(c, len, h, lane.color, forward));
          for (const x of cars(lane)) g.drawImage(car, x + (lane.len - len) / 2 - 14, r * rh + 2, len + 28, h + 8);
        });
        g.imageSmoothingEnabled = smooth;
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
