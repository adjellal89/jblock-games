'use strict';
const { shuffle } = require('../lib/room');
const Q = [
  'rage quit and blamed the internet', 'pretended my mic was broken to avoid talking', 'fallen asleep in a voice call', 'spent money on a skin I never used', 'been banned from a server',
  'lied about my rank', 'stayed up all night gaming and gone straight to work or school', 'broken a controller, mouse or keyboard out of anger', 'blamed a teammate for my own mistake', 'said "one more game" and played five more',
  'accidentally sent a message to the wrong person', 'laughed so hard a drink came out of my nose', 'forgotten someone\'s name right after they told me', 'walked into a glass door', 'pretended to know a song everyone else knew',
  'eaten food off the floor', 'googled myself', 'cried at a video game', 'cried at a kids movie', 'called a teacher mum or dad',
  'waved back at someone who was not waving at me', 'had a full argument in the shower with nobody', 'been locked out of my own house', 'faked being sick to stay home and play', 'fallen for an obvious scam',
  'ghosted a group chat for a month', 'eaten an entire pizza alone', 'worn the same hoodie for a week', 'tripped in public and acted like I meant to', 'replied "you too" when the waiter said enjoy your meal',
  'bought something at 3am I did not need', 'talked trash and then lost badly', 'team killed on purpose', 'abused admin powers, even a little', 'made a second account to dodge a ban',
  'watched a whole series in one weekend', 'forgotten my own password five times in a row', 'practised an argument in my head and still lost it'
];
function next(room) {
  const g = room.g;
  if (g.i + 1 >= g.qs.length) return room.finish();
  g.i++; g.votes = {}; g.stage = 'vote'; room.timerSet(25000, () => reveal(room)); room.sync();
}
function reveal(room) {
  const g = room.g; if (g.stage !== 'vote') return;
  Object.keys(g.votes).forEach((id) => { if (g.votes[id] === 1) { const p = room.P(id); if (p) p.score++; } });
  g.stage = 'reveal'; room.timerSet(8000, () => next(room)); room.sync();
}
module.exports = {
  name: 'Never Have I Ever', tag: 'Confessions', min: 2, max: 10,
  how: 'A "never have I ever" line comes up. Everyone secretly answers "I have" or "I have not", then the room sees who admitted to what. Every "I have" is a guilt point. The most guilty player wins, if you can call that winning. Twelve rounds.',
  start(room) { room.g.qs = shuffle(Q).slice(0, 12); room.g.i = -1; next(room); },
  act(room, p, a) { const g = room.g; if (a.type !== 'vote' || g.stage !== 'vote' || (a.k !== 0 && a.k !== 1)) return; g.votes[p.id] = a.k; if (room.live().every((x) => g.votes[x.id] !== undefined)) reveal(room); else room.sync(); },
  view(room, id) { const g = room.g, rev = g.stage === 'reveal'; return { stage: g.stage, i: g.i, n: g.qs.length, q: g.qs[g.i], voted: Object.keys(g.votes), my: g.votes[id] === undefined ? null : g.votes[id], votes: rev ? g.votes : null }; }
};
