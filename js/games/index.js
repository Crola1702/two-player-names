import survival from './survival.js';
import bomb from './bomb.js';
import matching from './matching.js';
import tictactoe from './tictactoe.js';
import assault from './assault.js';
import music from './music.js';
import mafia from './mafia.js';
import maze from './maze.js';
import crossy from './crossy.js';
import hammer from './hammer.js';
import whirlwind from './whirlwind.js';
import mommy from './mommy.js';
import meteor from './meteor.js';
import duel from './duel.js';
import ship from './ship.js';
import carrom from './carrom.js';
import hockey from './hockey.js';
import snakes from './snakes.js';
import paint from './paint.js';
import connect from './connect.js';
import golf from './golf.js';
import thief from './thief.js';
import knifefight from './knifefight.js';
import siege from './siege.js';
import spikes from './spikes.js';
import barrier from './barrier.js';
import checkers from './checkers.js';
import dots from './dots.js';
import potato from './potato.js';
import knives from './knives.js';
import longgolf from './longgolf.js';
import throwGame from './throw.js';
import cannon from './cannon.js';
import birds from './birds.js';
import sumo from './sumo.js';
import bowling from './bowling.js';
import tower from './tower.js';
import seabattle from './seabattle.js';
import liarsdice from './liarsdice.js';
import drawguess from './drawguess.js';
import blockrush from './blockrush.js';
import lantern from '../dungeon/index.js';
import karts from '../karts/index.js';
import planes from '../planes/index.js';
import tanks from '../tanks/index.js';
import zombies from '../zombies/index.js';
import sniper from '../sniper/index.js';
import ticktalk from '../bomb/index.js';
import wizards from '../wizards/index.js';
import props from '../props/index.js';
import hedge from '../maze/index.js';
import bunker from '../shooter/index.js';

export const GAMES = [survival, bomb, matching, tictactoe, assault, music, mafia, maze, crossy, hammer, whirlwind, mommy, meteor, duel, ship, carrom,
  hockey, snakes, paint, connect, golf,
  thief, knifefight, siege, spikes, barrier, checkers, dots, potato, knives, longgolf, throwGame, cannon, birds, bunker, sumo, bowling, tower, drawguess, blockrush, seabattle, liarsdice, lantern, karts, planes, tanks, zombies, sniper, ticktalk, wizards, props, hedge];

/** Menu sections. To add a game: import it, add it to GAMES and put its id in one group. */
export const GROUPS = [
  { title: 'Two phones', note: 'One phone each, on the same wifi or hotspot', online: true, ids: ['bunker', 'zombies', 'ticktalk', 'karts', 'planes', 'tanks', 'wizards', 'sniper', 'props', 'hedge', 'seabattle', 'liarsdice', 'drawguess', 'blockrush'] },
  { title: 'One phone: 3D', ids: ['lantern', 'sumo', 'bowling', 'tower'] },
  { title: 'One phone: action', ids: ['survival', 'bomb', 'assault', 'mafia', 'meteor', 'ship', 'hockey', 'snakes', 'paint', 'whirlwind',
    'thief', 'knifefight', 'siege', 'spikes', 'cannon'] },
  { title: 'One phone: skill', ids: ['matching', 'music', 'maze', 'crossy', 'hammer', 'mommy', 'duel', 'potato', 'knives'] },
  { title: 'One phone: turn based', ids: ['tictactoe', 'carrom', 'connect', 'golf', 'barrier', 'checkers', 'dots', 'longgolf', 'throw', 'birds'] },
];
