// Menu entry only: the game itself (and three.js) loads when it is opened.
// The id is not "bomb": the one-phone game Bomb Man already has that one.
export default {
  id: 'ticktalk',
  name: 'Tick Talk',
  icon: '⏲️',
  rule: 'Team game. One phone holds a ticking gadget, the other holds its manual. Talk to defuse it in time.',
  control: 'Two phones on the same wifi or hotspot, paired by QR code. Or practise alone on one phone.',
  help: [
    'Two phones: one taps "Create match", the other "Join match", then scan each other\'s codes. Same wifi or hotspot.',
    'Sit so you can talk but not see the other screen. One has the DEVICE, the other the MANUAL. You swap on every rematch.',
    'Device: drag to turn it and look at the sides. Tap a module to open it, then tap its parts. Tap Back to leave.',
    'Manual: ask what the device shows, find the rule and say what to do.',
    'Three mistakes, or time out, and it goes puff. Each mistake makes the clock faster. Win and the next one is harder.',
    'Practise alone: one phone shows both, with a button to switch between Device and Manual.',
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
