// Menu entry only: the game itself (and three.js) loads when it is opened.
export default {
  id: 'lantern',
  name: 'Lantern Deep',
  icon: '🏮',
  rule: 'Turn based fantasy fights: raid a dungeon together, or duel team against team.',
  control: 'One phone or two. Tap to move and attack, drag to turn the board, pinch to zoom.',
  help: [
    'Each turn a hero moves, then uses one action and one bonus action. Tap a target to see the odds, then Confirm.',
    'A d20 plus your bonus must reach the defence. High ground and flanking roll twice and keep the best; darkness keeps the worst.',
    'Push foes into pits, off ledges or into fire. Barrels explode, oil burns and lightning runs through water.',
    'Stepping away from an adjacent foe gives it a free swing. Help up a downed friend before 3 of their turns pass.',
    'Dungeon: two heroes each through 4 fights and a boss. Duel: three each, and the edges give way after round 8.',
    'Two phones: same wifi or hotspot, one creates and one joins. Each picks and plays only their own heroes.',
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
