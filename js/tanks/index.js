// Menu entry only: the game itself (and three.js) loads when it is opened.
export default {
  id: 'tanks',
  name: 'Iron Yard',
  icon: '💥',
  rule: 'A tank duel in a walled yard. First to 3 kills wins, or most kills when time runs out.',
  control: 'Two phones on the same wifi or hotspot, paired by QR code. Or practise alone against a bot.',
  help: [
    'Two phones: one taps "Create match", the other "Join match", then scan each other\'s codes. Same wifi or hotspot.',
    'Left thumb drives: push where you want to go. Pull back to reverse with your front still facing forward.',
    'Drag on the right to turn the turret and camera. FIRE shoots, and you can keep dragging from the button to aim.',
    'Armour: a hit on the front does 17, on the side 25, on the back 40. Shells bounce once off stone and break crates.',
    'MINE drops a mine behind you. Green cross repairs, yellow bolt reloads faster. On a computer use WASD, Space and E, and drag to aim.',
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
