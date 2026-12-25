// Menu entry only: the game itself (and three.js) loads when it is opened.
export default {
  id: 'planes',
  name: 'Island Aces',
  icon: '🛩️',
  rule: 'Toy plane dogfight over little islands. First to 3 shoot-downs wins.',
  control: 'Two phones on the same wifi or hotspot, paired by QR code. Or practise alone against a bot.',
  help: [
    'Two phones: one taps "Create match", the other "Join match", then scan each other\'s codes. Same wifi or hotspot.',
    'Your left thumb flies: left and right turn, up climbs, down dives. Let go and the plane levels out. Play in landscape.',
    'Hold FIRE near your rival: the guns aim a little for you. The yellow ring shows where to point. The arrow finds them.',
    'ROLL dodges all shots for a moment. BOOST is faster; fly through gold rings to refill it. Green crates repair you.',
    'Water and islands only bounce you. 3 shoot-downs win, or the most after 3 minutes. Keys: arrows, Space, Shift, E.',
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
