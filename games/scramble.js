'use strict';
const { shuffle } = require('../lib/room');
const WORDS = ('warden,prison,armory,escape,guards,inmate,tunnel,riot,lockdown,contraband,handcuffs,searchlight,keyboard,monitor,headset,discord,grenade,defuse,sniper,pistol,' +
  'respawn,scoreboard,teammate,clutch,rampage,ladder,pizza,burger,pancake,popcorn,chicken,noodles,penguin,giraffe,octopus,dolphin,hamster,rocket,planet,galaxy,' +
  'volcano,thunder,tornado,blizzard,rainbow,castle,dragon,wizard,pirate,treasure,football,hockey,bowling,surfing,airport,hospital,library,elevator,backpack,umbrella').split(',');
function mix(w) { for (let k = 0; k < 20; k++) { const s = shuffle(w.split('')).join(''); if (s !== w) return s; } return w.split('').reverse().join(''); }
module.exports = require('../lib/race')({
  name: 'Scramble', tag: 'Unscramble first', kind: 'word', rounds: 12, ms: 25000,
  how: 'The letters of a word are shuffled. First to type the real word and hit enter takes the point. A wrong guess locks you out for a second. Twelve words.',
  norm: (s) => String(s).toLowerCase().replace(/[^a-z]/g, ''),
  init(g) { g.pool = shuffle(WORDS); },
  make(g) { const w = g.pool[g.i - 1]; return { show: mix(w).toUpperCase().split('').join(' '), answer: w }; }
});
module.exports.words = WORDS;
