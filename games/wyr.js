'use strict';
const { shuffle } = require('../lib/room');
const Q = [
  ['Always have 300 ping', 'Always have 20 fps'], ['Only use a knife forever', 'Only use the starter pistol forever'], ['Be warden every round', 'Never be warden again'],
  ['Have your mic stuck on forever', 'Never be able to use voice again'], ['Lose every 1v1 but win every match', 'Win every 1v1 but lose every match'], ['Fight one horse sized duck', 'Fight a hundred duck sized horses'],
  ['Know when you will die', 'Know how you will die'], ['Be able to fly at walking speed', 'Run at 100 mph but only backwards'], ['Never eat pizza again', 'Never eat burgers again'],
  ['Give up gaming for a year', 'Give up your phone for a year'], ['Always say what you think', 'Never speak again'], ['Live without music', 'Live without movies and shows'],
  ['Have a rewind button for your life', 'Have a pause button for your life'], ['Be the funniest person in the room', 'Be the smartest person in the room'], ['Sweat every match', 'Never be allowed to try hard again'],
  ['Have free skins forever', 'Have free food forever'], ['Only play one game for the rest of your life', 'Never play the same game twice'], ['Get stream sniped every game', 'Have a teammate who never stops backseat gaming'],
  ['Be stuck in an elevator with your worst teammate', 'Be stuck in a lobby with a kid screaming into the mic'], ['Sleep four hours and feel fine', 'Sleep twelve hours and still feel tired'], ['Have hands for feet', 'Have feet for hands'],
  ['Be famous but broke', 'Be rich but nobody knows you'], ['Win the lottery once', 'Live twice as long'], ['Be able to talk to animals', 'Speak every human language'],
  ['Have everything you draw become real', 'Have everything you write come true'], ['Always be ten minutes late', 'Always be two hours early'], ['Get banned for something you did not do', 'Get away with something you did do and feel guilty forever'],
  ['Play on a tiny laptop trackpad', 'Play on a giant TV with one second of delay'], ['Have a personal chef', 'Have a personal driver'], ['Relive the same day forever', 'Skip ahead ten years right now']
];
function next(room) {
  const g = room.g; g.i++;
  if (g.i >= g.qs.length) return room.finish();
  g.votes = {}; g.res = null; g.stage = 'vote'; room.timerSet(25000, () => reveal(room)); room.sync();
}
function reveal(room) {
  const g = room.g; if (g.stage !== 'vote') return;
  const a = Object.keys(g.votes).filter((k) => g.votes[k] === 0), b = Object.keys(g.votes).filter((k) => g.votes[k] === 1);
  const win = a.length === b.length ? [0, 1] : (a.length > b.length ? [0] : [1]);
  Object.keys(g.votes).forEach((id) => { if (win.indexOf(g.votes[id]) >= 0) { const p = room.P(id); if (p) p.score++; } });
  g.res = { a, b, win }; g.stage = 'reveal'; room.timerSet(8000, () => next(room)); room.sync();
}
module.exports = {
  name: 'Split Decision', tag: 'Would you rather', min: 2, max: 10,
  how: 'Two options, no good answer. Everyone secretly picks one, then you see how the room split and argue about it on Discord. You score a point for landing on the popular side. Ten rounds.',
  start(room) { room.g.qs = shuffle(Q).slice(0, 10); room.g.i = -1; next(room); },
  act(room, p, a) { const g = room.g; if (a.type !== 'vote' || g.stage !== 'vote' || (a.k !== 0 && a.k !== 1)) return; g.votes[p.id] = a.k; if (room.live().every((x) => g.votes[x.id] !== undefined)) reveal(room); else room.sync(); },
  view(room, id) { const g = room.g; return { stage: g.stage, i: g.i, n: g.qs.length, q: g.qs[g.i], voted: Object.keys(g.votes), my: g.votes[id] === undefined ? null : g.votes[id], res: g.stage === 'reveal' ? g.res : null }; }
};
