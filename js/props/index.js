// Menu entry only: the game itself (and three.js) loads when it is opened.
export default {
  id: 'props',
  name: 'Toybox Hideout',
  icon: '🧸',
  rule: 'Hide and seek in a toy shop. One turns into a toy, the other searches. Then swap. Last longest to win.',
  control: 'Two phones on the same wifi or hotspot, paired by QR code. Or practise alone against a bot.',
  help: [
    'Two phones: one taps "Create match", the other "Join match", then scan each other\'s codes. Play in landscape.',
    'Both: left thumb moves, drag on the right to look around.',
    'Hider: stand next to a toy and press COPY to become one. TURN to line up, LOCK to freeze. Your screen shows when you will whistle.',
    'You whistle every few seconds. DECOY leaves a copy of you in front of you, and your next two whistles come from it.',
    'Seeker: aim at a toy and press TAG. A wrong toy stuns you, a decoy stuns you longer. The arrow shows roughly where the whistle came from.',
    'Two halves with the roles swapped. Score is the time you stayed hidden, out of 90 seconds. Equal times are a draw.',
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
