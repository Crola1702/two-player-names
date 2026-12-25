// Menu entry only: the game itself (and three.js) loads when it is opened.
export default {
  id: 'wizards',
  name: 'Glyph Duel',
  icon: '🔮',
  rule: 'A wizard duel: draw a shape to cast a spell. First to 3 rounds wins.',
  control: 'Two phones on the same wifi or hotspot, paired by QR code. Or practise alone against a bot.',
  help: [
    'Two phones: one taps "Create match", the other "Join match", then scan each other\'s codes. Same wifi or hotspot.',
    'Left thumb moves and strafes. You always face your rival, so there is nothing to aim.',
    'Draw on the right and lift to cast. Swipe up: fire bolt. V: ice shard. Circle: shield. Zigzag: storm. Flat line: shockwave.',
    'A shield throws fire back and stops ice, but a shockwave breaks it. Jump or step aside from a shockwave, walk out of the storm ring, and fire melts ice.',
    'Every spell costs mana, which fills back up. On a computer use WASD, Space to jump and 1 to 5 to cast.',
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
