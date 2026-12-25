// Menu entry only: the game itself (and three.js) loads when it is opened.
export default {
  id: 'karts',
  name: 'Kart Sprint',
  icon: '🏎️',
  rule: 'Three laps in a kart, with drift boosts and items. First over the line wins.',
  control: 'Two phones on the same wifi or hotspot, paired by QR code. Or practise alone against a bot.',
  help: [
    'Two phones: one taps "Create match", the other "Join match", then scan each other\'s codes. Same wifi or hotspot.',
    'The kart speeds up by itself. Steer with your left thumb. Play in landscape.',
    'Hold DRIFT while turning. Let go once the sparks turn blue, or later when orange, for a boost.',
    'Gold gems give items: Turbo, Shield, Slick and Puck. Whoever is behind gets the stronger ones.',
    'Grass and mud slow you down, orange arrows speed you up. On a computer use the arrows, Space and E.',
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
