'use strict';
const { shuffle, pick } = require('../lib/room');
const WORDS = {
  'CS weapons': ['AK-47', 'AWP', 'Desert Eagle', 'Knife', 'Flashbang', 'M4A1', 'Shotgun', 'Smoke grenade'],
  'Around the jail': ['Cell block', 'Armory', 'Cafeteria', 'Showers', 'Guard tower', 'Solitary', 'Yard', 'Laundry room'],
  'Food': ['Pizza', 'Sushi', 'Tacos', 'Pancakes', 'Burger', 'Ramen', 'Ice cream', 'Popcorn'],
  'Animals': ['Penguin', 'Giraffe', 'Octopus', 'Kangaroo', 'Owl', 'Shark', 'Raccoon', 'Camel'],
  'Places': ['Airport', 'Casino', 'Hospital', 'Beach', 'Library', 'Gym', 'Cinema', 'Supermarket'],
  'Jobs': ['Firefighter', 'Dentist', 'Pilot', 'Chef', 'Lifeguard', 'Plumber', 'Magician', 'Detective'],
  'Sports': ['Boxing', 'Golf', 'Surfing', 'Bowling', 'Hockey', 'Tennis', 'Darts', 'Skiing'],
  'Around the house': ['Microwave', 'Toothbrush', 'Sofa', 'Vacuum cleaner', 'Doorbell', 'Pillow', 'Fridge', 'Mirror'],
  'Video games': ['Minecraft', 'Fortnite', 'Tetris', 'Mario Kart', 'Among Us', 'Rocket League', 'The Sims', 'Pac-Man'],
  'Movies': ['Titanic', 'Jaws', 'The Matrix', 'Shrek', 'Jurassic Park', 'Rocky', 'Frozen', 'Gladiator'],
  'Transport': ['Submarine', 'Helicopter', 'Skateboard', 'Tractor', 'Ambulance', 'Canoe', 'Scooter', 'Hot air balloon'],
  'Tech': ['Headset', 'Keyboard', 'Router', 'Webcam', 'Drone', 'Smartwatch', 'USB stick', 'Graphics card']
};
const CATS = Object.keys(WORDS);
function next(room) {
  const g = room.g; g.round++;
  if (g.round > g.rounds) return room.finish();
  const ids = room.active().map((p) => p.id);
  g.cat = g.cats[(g.round - 1) % g.cats.length]; g.word = pick(WORDS[g.cat]);
  g.imp = pick(ids); g.turns = shuffle(ids); g.ti = 0; g.clues = []; g.ready = {}; g.votes = {}; g.res = null; g.options = null;
  g.stage = 'clue'; room.timerSet(45000, () => clue(room, g.turns[g.ti], '...')); room.sync();
}
function clue(room, id, text) {
  const g = room.g; if (g.stage !== 'clue' || g.turns[g.ti] !== id) return;
  g.clues.push({ id, text }); g.ti++;
  if (g.ti >= g.turns.length) { g.stage = 'talk'; room.timerSet(120000, () => toVote(room)); }
  else room.timerSet(45000, () => clue(room, g.turns[g.ti], '...'));
  room.sync();
}
function toVote(room) { const g = room.g; if (g.stage !== 'talk') return; g.stage = 'vote'; room.timerSet(40000, () => tally(room)); room.sync(); }
function tally(room) {
  const g = room.g; if (g.stage !== 'vote') return;
  const cnt = {}; Object.values(g.votes).forEach((t) => { cnt[t] = (cnt[t] || 0) + 1; });
  const max = Math.max.apply(null, Object.values(cnt).concat([0])), top = Object.keys(cnt).filter((k) => cnt[k] === max);
  g.caught = top.length === 1 && top[0] === g.imp;
  if (g.caught) {
    g.options = shuffle(shuffle(WORDS[g.cat].filter((w) => w !== g.word)).slice(0, 5).concat([g.word]));
    g.stage = 'guess'; room.timerSet(25000, () => finishRound(room, null)); room.sync();
  } else finishRound(room, null);
}
function finishRound(room, guess) {
  const g = room.g; if (g.stage === 'reveal') return;
  const imp = room.P(g.imp), stole = g.caught && guess === g.word;
  if (!g.caught) { if (imp) imp.score += 3; }
  else if (stole) { if (imp) imp.score += 2; }
  else room.active().forEach((p) => { if (p.id !== g.imp) p.score += 2; });
  room.active().forEach((p) => { if (p.id !== g.imp && g.votes[p.id] === g.imp) p.score += 1; });
  g.res = { caught: g.caught, guess, stole }; g.stage = 'reveal';
  room.timerSet(10000, () => next(room)); room.sync();
}
module.exports = {
  name: 'Imposter', tag: 'Find the faker', min: 3, max: 10,
  how: 'Everyone gets the same secret word, except one imposter who only sees the category. Take turns giving a one word clue. Talk it over on Discord, then vote for who you think is faking. If the imposter is caught they get one guess at the word to steal the round.',
  start(room) { const g = room.g; g.round = 0; g.rounds = Math.max(4, Math.min(room.active().length, 8)); g.cats = shuffle(CATS); next(room); },
  act(room, p, a) {
    const g = room.g;
    if (a.type === 'clue') { const t = String(a.text || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24); if (t) clue(room, p.id, t); }
    else if (a.type === 'ready' && g.stage === 'talk') { g.ready[p.id] = 1; if (room.live().every((x) => g.ready[x.id])) toVote(room); else room.sync(); }
    else if (a.type === 'vote' && g.stage === 'vote') { const t = room.P(a.id); if (!t || t.spec || t.id === p.id) return; g.votes[p.id] = t.id; if (room.live().every((x) => g.votes[x.id])) tally(room); else room.sync(); }
    else if (a.type === 'guess' && g.stage === 'guess' && p.id === g.imp && g.options.indexOf(a.w) >= 0) finishRound(room, a.w);
  },
  view(room, id, spec) {
    const g = room.g, rev = g.stage === 'reveal', isImp = id === g.imp;
    return { stage: g.stage, round: g.round, rounds: g.rounds, cat: g.cat, word: rev || (!isImp && !spec) ? g.word : null, youImp: isImp && !spec, clues: g.clues, turn: g.stage === 'clue' ? g.turns[g.ti] : null, turns: g.turns,
      ready: Object.keys(g.ready), voted: Object.keys(g.votes), my: g.votes[id] || null, votes: rev ? g.votes : null, imp: rev || g.stage === 'guess' ? g.imp : null, options: g.stage === 'guess' && isImp ? g.options : null, res: g.res };
  }
};
