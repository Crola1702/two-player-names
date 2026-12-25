// All content as data: abilities, hero classes, enemies, bosses, rewards, themes and twists.

export const W = 8;
export const H = 10;

/**
 * slot: 'a' action, 'b' bonus. aim: 'foe' (unit or breakable object), 'ally', 'self', 'tile'.
 * shape: 'one' (the aimed tile), 'blast' (the tile and its four neighbours), 'around' (the eight tiles
 * around the user), 'near' (everything within 2 of the user). roll: needs a d20 attack roll.
 */
export const ABILITIES = {
  hack: { name: 'Hack', icon: '⚔️', slot: 'a', aim: 'foe', range: 1, roll: true, dmg: [1, 8, 3], text: 'A solid melee swing.' },
  shove: { name: 'Shove', icon: '✋', slot: 'b', aim: 'foe', range: 1, roll: true, push: 2, cd: 1, text: 'Push an adjacent foe back 2 tiles: into pits, fire, walls or off ledges.' },
  sweep: { name: 'Reaping Arc', icon: '🌀', slot: 'a', aim: 'self', range: 0, shape: 'around', roll: true, foes: true, dmg: [1, 8, 3], cd: 2, text: 'Strike every foe around you.' },
  rally: { name: 'Grit', icon: '❤️', slot: 'b', aim: 'self', range: 0, heal: [1, 8, 4], uses: 2, text: 'Catch your breath and heal yourself.' },

  stab: { name: 'Quickblade', icon: '🗡️', slot: 'a', aim: 'foe', range: 1, roll: true, dmg: [1, 6, 3], sneak: [2, 6], text: 'Melee. Extra 2d6 with advantage or with an ally next to the target.' },
  knife: { name: 'Throw Knife', icon: '🔪', slot: 'a', aim: 'foe', range: 4, roll: true, dmg: [1, 4, 3], sneak: [1, 6], text: 'Ranged. Extra 1d6 with advantage or with an ally next to the target.' },
  vanish: { name: 'Fade', icon: '👻', slot: 'b', aim: 'self', range: 0, status: 'hidden', cd: 3, text: 'Become hidden: foes cannot target you, and your next attack has advantage.' },
  leap: { name: 'Vault', icon: '🪝', slot: 'b', aim: 'tile', range: 3, leap: true, cd: 2, text: 'Jump to a free tile within 3, over pits and up ledges, without provoking.' },

  bolt: { name: 'Ember Dart', icon: '🔥', slot: 'a', aim: 'foe', range: 6, roll: true, dmg: [1, 8, 2], element: 'fire', text: 'Ranged fire. Lights oil and sets off barrels.' },
  bloom: { name: 'Flame Bloom', icon: '💥', slot: 'a', aim: 'tile', range: 5, shape: 'blast', dmg: [2, 6, 0], element: 'fire', uses: 2, text: 'A burst of fire in a plus shape. Always hits, friends included.' },
  arc: { name: 'Storm Thread', icon: '⚡', slot: 'a', aim: 'foe', range: 5, roll: true, dmg: [1, 10, 1], element: 'shock', cd: 2, text: 'Lightning. It runs through connected water and stuns anyone standing in it.' },
  gust: { name: 'Gale Palm', icon: '🌬️', slot: 'b', aim: 'foe', range: 4, push: 2, cd: 2, text: 'Blow a target 2 tiles away. Always works.' },

  ray: { name: 'Lantern Ray', icon: '🔆', slot: 'a', aim: 'foe', range: 4, roll: true, dmg: [1, 8, 2], text: 'Ranged light.' },
  mend: { name: 'Mend', icon: '💚', slot: 'a', aim: 'ally', range: 4, heal: [2, 6, 3], uses: 3, revives: true, text: 'Heal an ally, even a downed one.' },
  bless: { name: 'Kindle Hope', icon: '✨', slot: 'b', aim: 'ally', range: 4, status: 'bless', cd: 2, text: 'An ally gets +2 to hit for 3 turns.' },
  dawn: { name: 'Dawn Ring', icon: '☀️', slot: 'a', aim: 'self', range: 0, shape: 'near', foes: true, dmg: [1, 6, 2], push: 1, uses: 2, text: 'Light bursts from you: foes within 2 are hurt and pushed away.' },

  aid: { name: 'Help Up', icon: '🤝', slot: 'a', aim: 'ally', range: 1, revives: true, downOnly: true, text: 'Get an adjacent downed ally back on their feet.' },
  quaff: { name: 'Tonic', icon: '🧪', slot: 'b', aim: 'self', range: 0, heal: [2, 4, 4], uses: 1, text: 'Drink a tonic to heal.' },

  // Enemies.
  bite: { name: 'Bite', icon: '🦷', slot: 'a', aim: 'foe', range: 1, roll: true, dmg: [1, 6, 1], text: 'Melee.' },
  sling: { name: 'Sling', icon: '🪨', slot: 'a', aim: 'foe', range: 5, roll: true, dmg: [1, 6, 1], text: 'Ranged.' },
  club: { name: 'Club', icon: '🏏', slot: 'a', aim: 'foe', range: 1, roll: true, dmg: [1, 8, 2], text: 'Heavy melee.' },
  bash: { name: 'Bash', icon: '✋', slot: 'b', aim: 'foe', range: 1, roll: true, push: 2, cd: 2, text: 'Push 2 tiles.' },
  spit: { name: 'Cinder Spit', icon: '🔥', slot: 'a', aim: 'foe', range: 4, roll: true, dmg: [1, 6, 1], element: 'fire', text: 'Ranged fire.' },
  jinx: { name: 'Jinx', icon: '🌑', slot: 'a', aim: 'foe', range: 4, roll: true, dmg: [1, 4, 1], status: 'slow', text: 'Ranged. Slows the target.' },
  patch: { name: 'Stitch', icon: '💚', slot: 'b', aim: 'ally', range: 3, heal: [1, 8, 2], cd: 2, text: 'Heals a friend.' },
  claw: { name: 'Rake', icon: '🐾', slot: 'a', aim: 'foe', range: 1, roll: true, dmg: [1, 6, 2], sneak: [1, 6], text: 'Melee. Extra damage when flanking.' },

  scythe: { name: 'Grave Sweep', icon: '🌀', slot: 'a', aim: 'self', range: 0, shape: 'around', roll: true, foes: true, dmg: [1, 8, 2], text: 'Strikes everyone around.' },
  raise: { name: 'Rouse the Fallen', icon: '🪦', slot: 'b', aim: 'self', range: 0, summon: 'gnasher', count: 2, cd: 3, text: 'Calls two Gnashers.' },
  slam: { name: 'Anvil Slam', icon: '🔨', slot: 'a', aim: 'self', range: 0, shape: 'around', foes: true, roll: true, dmg: [1, 8, 3], push: 1, text: 'Hits and pushes everyone around.' },
  hurl: { name: 'Slag Hurl', icon: '☄️', slot: 'a', aim: 'tile', range: 4, shape: 'blast', dmg: [2, 4, 1], element: 'fire', cd: 2, text: 'A burst of molten slag. Always hits.' },
  lash: { name: 'Riptide Lash', icon: '🪢', slot: 'b', aim: 'foe', range: 4, roll: true, push: -2, dmg: [1, 4, 1], text: 'Drags the target 2 tiles closer.' },
  surge: { name: 'Black Surge', icon: '⚡', slot: 'a', aim: 'foe', range: 5, roll: true, dmg: [2, 6, 1], element: 'shock', cd: 2, text: 'Lightning that runs through water.' },
};

export const CLASSES = {
  bulwark: { name: 'Bulwark', role: 'Tough front line', icon: '🛡️', hp: 32, def: 15, atk: 5, speed: 4, init: 0, abil: ['hack', 'shove', 'sweep', 'rally'], names: ['Bram', 'Odette', 'Gorm', 'Tilda'] },
  prowler: { name: 'Prowler', role: 'Flank and vanish', icon: '🗡️', hp: 24, def: 14, atk: 6, speed: 5, init: 3, abil: ['stab', 'knife', 'vanish', 'leap'], names: ['Sefa', 'Nix', 'Corin', 'Wren'] },
  sparkwright: { name: 'Sparkwright', role: 'Fire, storm and wind', icon: '🔮', hp: 19, def: 12, atk: 5, speed: 4, init: 1, abil: ['bolt', 'bloom', 'arc', 'gust'], names: ['Ilvan', 'Mirae', 'Ozz', 'Pell'] },
  lampkeeper: { name: 'Lampkeeper', role: 'Heals and protects', icon: '🏮', hp: 26, def: 14, atk: 5, speed: 4, init: 0, abil: ['ray', 'mend', 'bless', 'dawn'], names: ['Aldo', 'Benne', 'Hesta', 'Yorun'] },
};

/** cost feeds the difficulty budget. ai: see ai.js. */
export const ENEMIES = {
  gnasher: { name: 'Gnasher', icon: '🦷', hp: 9, def: 12, atk: 4, speed: 5, init: 2, abil: ['bite'], cost: 2, ai: { range: 1, weak: 2 }, text: 'Small and fast. Rushes the weakest hero.' },
  slinger: { name: 'Slinger', icon: '🪨', hp: 8, def: 12, atk: 4, speed: 4, init: 1, abil: ['sling'], cost: 3, ai: { range: 4, high: 3 }, text: 'Keeps its distance and likes high ground.' },
  brute: { name: 'Brute', icon: '🏏', hp: 22, def: 12, atk: 5, speed: 3, init: -1, abil: ['club', 'bash'], cost: 5, ai: { range: 1 }, text: 'Big and slow. Loves to shove you into trouble.' },
  imp: { name: 'Cinder Imp', icon: '😈', hp: 11, def: 13, atk: 4, speed: 4, init: 1, abil: ['spit'], cost: 3, fireproof: true, ai: { range: 3 }, text: 'Spits fire at oil and barrels. Cannot burn.' },
  hexer: { name: 'Hexer', icon: '🌑', hp: 13, def: 12, atk: 4, speed: 4, init: 0, abil: ['jinx', 'patch'], cost: 4, ai: { range: 4, support: 2 }, text: 'Slows heroes and stitches up its friends.' },
  stalker: { name: 'Stalker', icon: '🐾', hp: 14, def: 13, atk: 5, speed: 5, init: 3, abil: ['claw'], cost: 4, ai: { range: 1, flank: 3 }, text: 'Circles round to flank.' },

  warden: { name: 'The Bone Warden', icon: '💀', boss: true, hp: 80, def: 14, atk: 6, speed: 3, init: 1, abil: ['scythe', 'raise'], cost: 14, ai: { range: 1 }, text: 'Boss. Keeps calling Gnashers. Cannot fall into pits.' },
  kiln: { name: 'Old Kiln', icon: '🌋', boss: true, hp: 84, def: 13, atk: 6, speed: 3, init: 0, abil: ['slam', 'hurl'], cost: 14, fireproof: true, trail: true, weakTo: 'shock', ai: { range: 1 }, text: 'Boss. Leaves fire where it walks. Cannot burn, but lightning hurts it twice as much.' },
  tide: { name: 'The Tide Mother', icon: '🌊', boss: true, hp: 74, def: 13, atk: 6, speed: 3, init: 1, abil: ['surge', 'lash'], cost: 14, shockproof: true, ai: { range: 3 }, text: 'Boss. Drags heroes into the water and electrifies it. Immune to lightning.' },
};

export const BOSSES = ['warden', 'kiln', 'tide'];

export const TRAITS = {
  armored: { name: 'Armoured', def: 2, cost: 1 },
  swift: { name: 'Swift', speed: 1, cost: 1 },
  tough: { name: 'Tough', hpx: 1.35, cost: 1 },
  fierce: { name: 'Fierce', atk: 1, cost: 1 },
};

/** Floor colours per height, wall colour, sky, lantern glow and water. */
export const THEMES = [
  { id: 'crypt', name: 'Moonlit Crypt', floor: ['#6b6888', '#86829f', '#a29ebb'], wall: '#4a4668', sky: '#171533', glow: '#423a72', water: '#3f7fb5' },
  { id: 'grotto', name: 'Drowned Grotto', floor: ['#4d7a77', '#64938c', '#7eada2'], wall: '#2f5257', sky: '#0b1f2a', glow: '#1b5a62', water: '#38a6c9' },
  { id: 'forge', name: 'Ember Forge', floor: ['#8a6257', '#a37766', '#bd8f78'], wall: '#54393a', sky: '#220f14', glow: '#69301f', water: '#4a8fb0' },
  { id: 'garden', name: 'Overgrown Court', floor: ['#6f8a52', '#88a262', '#a3ba75'], wall: '#56604a', sky: '#102119', glow: '#365a30', water: '#46a0b0' },
];

export const TWISTS = {
  none: { name: 'Quiet room', text: 'Nothing strange here.' },
  dark: { name: 'Darkness', text: 'Attacks from more than 2 tiles away have disadvantage.' },
  embers: { name: 'Burning floor', text: 'Glowing tiles burst into flame at the start of the next round.' },
  reinforce: { name: 'Reinforcements', text: 'More foes arrive at the start of round 3.' },
  shrine: { name: 'Guard the shrine', text: 'If the shrine breaks, you lose the fight. Foes will try.' },
  springs: { name: 'Healing springs', text: 'Start your turn on a spring to heal 4.' },
};

/** Reward kinds offered between fights; `mod` is added to the chosen hero. */
export const ITEMS = {
  boots: { name: 'Swift Boots', icon: '🥾', mod: { speed: 1 }, text: '+1 movement' },
  charm: { name: 'Ward Charm', icon: '🧿', mod: { def: 1 }, text: '+1 defence' },
  whetstone: { name: 'Whetstone', icon: '🪨', mod: { dmg: 1 }, text: '+1 damage on every hit' },
  lens: { name: 'Keen Lens', icon: '🔍', mod: { atk: 1 }, text: '+1 to hit' },
  tonic: { name: 'Tonic Flask', icon: '🧪', mod: { tonic: 1 }, text: 'Drink as a bonus action to heal, once per fight' },
  vigor: { name: 'Hearty Meal', icon: '🍲', mod: { hp: 7 }, text: '+7 maximum health' },
};
