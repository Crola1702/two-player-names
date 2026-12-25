// Menu entry only: the game itself (and three.js) loads when it is opened.
export default {
  id: 'sniper',
  name: 'Balcony Watch',
  icon: '🔭',
  rule: 'One hides among toy robots and does four jobs. The other watches from a balcony with three paint shots. Then swap.',
  control: 'Two phones on the same wifi or hotspot, paired by QR code. Or practise alone against a bot.',
  help: [
    'Two phones: one taps "Create match", the other "Join match", then scan each other\'s codes. Play in landscape.',
    'Infiltrator: move with your left thumb. Stand on a ringed spot and press USE to do its job. Do all four, then walk into the arch.',
    'Behave like the other robots: they walk, stop, look around and use the same things.',
    'Watcher: drag to look, ZOOM to see closer, FIRE to shoot paint. You have three shots and a miss jams the scope for a while.',
    'A lamp lights beside a spot a few seconds after the infiltrator finishes its job there. Who was just at it?',
    'Two halves with the roles swapped. Jobs done count, plus one for getting out. Level: the faster way out wins.',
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
