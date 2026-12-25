// Menu entry only: the game itself (and three.js) loads when it is opened.
export default {
  id: 'bunker',
  name: 'Bunker 1v1',
  icon: '🔫',
  rule: 'A first person duel in a small bunker. First to 10 tags, or most after 5 minutes.',
  control: 'Two phones on the same wifi or hotspot, paired by QR code. Or practise alone against a bot.',
  help: [
    'Two phones: one taps "Create match", the other "Join match", then scan each other\'s codes. Same wifi or hotspot.',
    'Left thumb moves. Drag on the right side to look around. Dragging from the fire button aims while you shoot.',
    'Buttons jump, reload and switch weapon. On a computer use WASD, the mouse, Space, R and 1 to 3.',
    'Pick up the scatter gun and the rifle, plus health, armour and ammo. Taken items come back after a while.',
    'First to 10 wins, or the higher score after 5 minutes. You are protected for a moment after coming back.',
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
