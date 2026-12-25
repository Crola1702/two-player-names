// The module faces, drawn on a 512 by 512 canvas, and what a tap on one of them means.
import { COLOURS, DOWN, OK, PADS, SYMBOLS, TITLES, UP } from './sim.js';

export const SIZE = 512;
const INK = '#14152c';

function rect(c, x, y, w, h, fill, r = 16) {
  c.fillStyle = fill;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}
function disc(c, x, y, r, fill) {
  c.fillStyle = fill;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}
function label(c, str, x, y, size, fill = '#fff') {
  c.fillStyle = fill;
  c.font = `900 ${size}px system-ui, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(str, x, y);
}
/** A colour is never alone: this badge carries its letter. */
function badge(c, x, y, colour, r = 30) {
  disc(c, x, y, r + 5, INK);
  disc(c, x, y, r, COLOURS[colour].hex);
  label(c, COLOURS[colour].letter, x, y + 2, r * 1.3, INK);
}
export function rune(c, s, x, y, size, color = INK) {
  c.save();
  c.translate(x - size / 2, y - size / 2);
  c.scale(size / 100, size / 100);
  c.strokeStyle = color;
  c.lineWidth = 9;
  c.lineCap = c.lineJoin = 'round';
  c.stroke(new Path2D(SYMBOLS[s].d));
  c.restore();
}

const PAINT = {
  wires(c, m) {
    const h = 420 / m.w.length;
    m.w.forEach((colour, i) => {
      const y = 82 + h * (i + 0.5);
      label(c, i + 1, 34, y, 30, '#aab0e0');
      for (const x of [62, 450]) rect(c, x, y - 20, 34, 40, '#8b90b8', 8);
      for (const [width, style] of [[30, INK], [20, COLOURS[colour].hex]]) {
        c.strokeStyle = style;
        c.lineWidth = width;
        c.lineCap = 'butt';
        c.beginPath();
        const bend = i % 2 ? 14 : -14;
        if (m.cut === i) {
          c.moveTo(90, y);
          c.quadraticCurveTo(160, y + bend, 215, y + 22);
          c.moveTo(454, y);
          c.quadraticCurveTo(380, y - bend, 297, y - 22);
        } else {
          c.moveTo(90, y);
          c.bezierCurveTo(200, y + bend, 320, y - bend, 454, y);
        }
        c.stroke();
      }
      if (m.cut !== i) badge(c, 256, y, colour, Math.min(27, h / 2 - 7));
    });
  },
  keys(c, m) {
    const order = m.done;
    for (let i = 0; i < 4; i++) {
      const x = 24 + (i % 2) * 236;
      const y = 76 + Math.floor(i / 2) * 218;
      const down = order.includes(i);
      rect(c, x, y + 10, 228, 200, INK, 28);
      rect(c, x, y + (down ? 8 : 0), 228, 198, COLOURS[m.col[i]].hex, 28);
      rune(c, m.sym[i], x + 114, y + 100 + (down ? 8 : 0), 130);
      badge(c, x + 34, y + 36, m.col[i], 20);
      if (down) {
        disc(c, x + 190, y + 40, 30, INK);
        label(c, order.indexOf(i) + 1, x + 190, y + 42, 36);
      }
    }
  },
  dial(c, m) {
    disc(c, 256, 240, 160, INK);
    disc(c, 256, 240, 150, '#c9cde6');
    for (let n = 0; n < 10; n++) {
      const a = (n / 10) * Math.PI * 2 - Math.PI / 2;
      const [x, y] = [256 + Math.cos(a) * 120, 240 + Math.sin(a) * 120];
      if (n === m.pos) disc(c, x, y, 30, '#ffd23f');
      label(c, n, x, y + 2, 40, INK);
    }
    const a = (m.pos / 10) * Math.PI * 2 - Math.PI / 2;
    c.strokeStyle = INK;
    c.lineWidth = 18;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(256, 240);
    c.lineTo(256 + Math.cos(a) * 76, 240 + Math.sin(a) * 76);
    c.stroke();
    disc(c, 256, 240, 24, INK);
    label(c, 'LAMP', 56, 92, 22, '#aab0e0');
    badge(c, 56, 138, m.lamp, 34);
    for (const [x, w, text, fill] of [[24, 136, '−', '#6c74b8'], [180, 152, 'OK', '#2fbf71'], [352, 136, '+', '#6c74b8']]) {
      rect(c, x, 418, w, 82, fill, 20);
      label(c, text, x + w / 2, 461, 52);
    }
  },
  switches(c, m) {
    for (let i = 0; i < 4; i++) {
      const x = 76 + i * 120;
      const lit = (m.lamps >> i) & 1;
      const up = (m.up >> i) & 1;
      if (lit) disc(c, x, 118, 46, '#ffd23f55');
      disc(c, x, 118, 32, lit ? '#ffe36b' : '#3a3e68');
      label(c, lit ? 'ON' : 'OFF', x, 120, 24, lit ? INK : '#aab0e0');
      rect(c, x - 44, 170, 88, 232, INK, 40);
      rect(c, x - 14, up ? 215 : 282, 28, 76, '#8b90b8', 10);
      disc(c, x, up ? 218 : 354, 40, '#e8eaff');
      label(c, up ? 'UP' : 'DOWN', x, up ? 370 : 202, 26, '#fff');
      label(c, i + 1, x, up ? 219 : 355, 34, INK);
    }
    rect(c, 90, 418, 332, 82, '#2fbf71', 20);
    label(c, 'OK', 256, 461, 52);
  },
  beacon(c, m, { flash }) {
    const order = m.done;
    const on = flash >= 0 ? PADS[m.seq[flash]] : -1;
    disc(c, 256, 210, 134, INK);
    if (on >= 0) disc(c, 256, 210, 126, `${COLOURS[on].hex}66`);
    disc(c, 256, 210, 100, on >= 0 ? COLOURS[on].hex : '#2b2f57');
    if (on >= 0) label(c, COLOURS[on].letter, 256, 216, 120, INK);
    PADS.forEach((colour, i) => {
      const x = 20 + i * 160;
      const down = order.includes(i);
      rect(c, x, 370, 152, 132, INK, 24);
      rect(c, x, down ? 368 : 360, 152, 128, COLOURS[colour].hex, 24);
      label(c, COLOURS[colour].letter, x + 76, down ? 436 : 428, 74, INK);
      if (down) label(c, order.indexOf(i) + 1, x + 128, 396, 34, INK);
    });
  },
};

/** `flash` is the beacon's lit index or -1. */
export function paintModule(c, m, { solved = false, flash = -1 } = {}) {
  c.clearRect(0, 0, SIZE, SIZE);
  rect(c, 0, 0, SIZE, SIZE, '#454b86', 34);
  rect(c, 8, 8, SIZE - 16, SIZE - 16, '#232750', 28);
  label(c, TITLES[m.k].toUpperCase(), 256, 40, 34, '#e8eaff');
  PAINT[m.k](c, m, { flash });
  disc(c, 470, 40, 22, INK);
  disc(c, 470, 40, 16, solved ? '#4be36b' : '#5a2430');
  if (solved) label(c, '✓', 470, 41, 30, INK);
}

/** The part under a tap at x, y on the face, or null. */
export function partAt(m, x, y) {
  if (x < 0 || y < 0 || x > SIZE || y > SIZE) return null;
  if (m.k === 'wires') {
    const i = Math.floor((y - 82) / (420 / m.w.length));
    return i >= 0 && i < m.w.length ? i : null;
  }
  if (m.k === 'keys') return y < 70 ? null : (x >= 256 ? 1 : 0) + (y >= 292 ? 2 : 0);
  if (m.k === 'dial') {
    if (y < 405) return null;
    return x < 170 ? DOWN : x > 342 ? UP : OK;
  }
  if (m.k === 'switches') {
    if (y >= 410) return OK;
    return y < 80 ? null : Math.min(3, Math.max(0, Math.floor((x - 16) / 120)));
  }
  return y < 345 ? null : Math.min(2, Math.floor(x / (SIZE / 3)));
}
