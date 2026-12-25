// Menu entry only: the game itself (and three.js) loads when it is opened.
export default {
  id: 'hedge',
  name: 'Hedge Hunt',
  icon: '🏮',
  rule: 'A lantern, a dark hedge maze and a beast. Take 4 relics and escape, then swap: now you are the beast.',
  control: 'Two phones on the same wifi or hotspot, paired by QR code. Or practise alone against a bot.',
  help: [
    'Two phones: one taps "Create match", the other "Join match", then scan each other\'s codes. Same wifi or hotspot.',
    'One match is two halves of up to 100 seconds. One of you explores, the other is the beast, then you swap. Play in landscape.',
    'Both: your left thumb moves, drag on the right to look around. The map shows you, the relics and the gate, never the other player.',
    'Explorer: stand by each of the 4 relics for a moment, then leave by the gate at the top. RUN while you have breath. 2 FLARES daze the beast if it is near and in sight.',
    'Your heart beats faster as the beast gets closer. Running and taking relics makes noise it can hear.',
    'Beast: faster in straight lines, slower to turn. Follow the glowing footprints and the noises. ROOTS block the passage ahead for a few seconds.',
    'Each relic is a point, escaping one more. A tie goes to whoever got theirs sooner. Keys: arrows, Shift (run), Space (flare or roots).',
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
