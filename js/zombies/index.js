// Menu entry only: the game itself (and three.js) loads when it is opened.
export default {
  id: 'zombies',
  name: 'Night Shift',
  icon: '🧟',
  rule: 'Two of you against six waves of zombies in a lumber yard. Stick together: only your partner can get you back up.',
  control: 'Two phones on the same wifi or hotspot, paired by QR code. Or practise with a bot partner.',
  help: [
    'Two phones: one taps "Create match", the other "Join match", then scan each other\'s codes. Same wifi or hotspot.',
    'Left thumb walks. Drag on the right to look. Hold FIRE to shoot (you can drag from it to aim). Play in landscape.',
    'A red crosshair means you will hit. Walkers shamble, lean runners sprint, huge brutes soak up shots.',
    'If your partner goes down, stand next to them until the ring fills. Both down and the shift is over.',
    'Between waves spend points: a rifle, more rifle ammo, or new boards on the four gates. Both tap READY to go on.',
    'On a computer: WASD or arrows to walk, drag to look, Space to shoot, R to reload.',
  ],
  launch(root, options) {
    let app = null;
    let dead = false;
    import('./app.js').then((m) => { if (!dead) app = m.launch(root, options); })
      .catch(() => { if (!dead) root.textContent = 'Could not load the game. Go back and try again.'; });
    return {
      destroy() { dead = true; app?.destroy(); },
      back: () => !!app?.back(),
    };
  },
};
