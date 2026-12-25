import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInput } from '../js/duo3d-input.js';

test('look limits, look speed and a changing stick', () => {
  const handlers = {};
  const node = () => ({ append() {}, setAttribute() {}, classList: { toggle() {} }, style: {}, firstChild: { style: {} } });
  const el = {
    clientWidth: 800, append() {},
    addEventListener: (type, fn) => { handlers[type] = fn; },
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 800 }),
  };
  const old = { document: globalThis.document, add: globalThis.addEventListener };
  globalThis.document = { createElement: node };
  globalThis.addEventListener = () => {};
  const spec = { stick: true, look: true, sens: 0.01, yaw: 0.5, pitch: [-0.2, 0.2] };
  const input = createInput(el, spec, () => false);
  const drag = (id, from, to) => {
    const e = ([clientX, clientY]) => ({ pointerId: id, clientX, clientY, preventDefault() {}, target: { closest: () => null } });
    handlers.pointerdown(e(from));
    handlers.pointermove(e(to));
    handlers.pointerup(e(to));
  };
  drag(1, [600, 100], [300, 400]);
  assert.deepEqual([input.cmd(1).yaw, input.cmd(2).pitch], [0.5, -0.2]);
  drag(2, [600, 100], [610, 90]);
  assert.deepEqual([input.cmd(3).yaw, input.cmd(4).pitch], [0.4, -0.1], 'dragging back answers at once');
  spec.stick = false;
  drag(3, [100, 100], [110, 100]);
  const c = input.cmd(5);
  assert.deepEqual([c.x, c.yaw], [0, 0.3], 'with no stick the left side looks too');
  Object.assign(globalThis, { document: old.document, addEventListener: old.add });
});
