'use strict';
const { shuffle } = require('../lib/room');
const Q = [
  ['How many keys are on a standard piano?', 88], ['How tall is the Eiffel Tower in metres, to the tip?', 330], ['How many bones are in the adult human body?', 206], ['How many member states are in the United Nations?', 193],
  ['In what year did the first iPhone go on sale?', 2007], ['How many minutes are in a day?', 1440], ['How many squares are on a chessboard?', 64], ['How many elements are in the periodic table?', 118],
  ['In what year did the first Counter-Strike beta come out?', 1999], ['In what year was Counter-Strike: Source released?', 2004], ['How many teeth are in a full adult set?', 32], ['How far is the Moon from Earth on average, in kilometres?', 384400],
  ['How tall is Mount Everest in metres?', 8849], ['In what year did the Titanic sink?', 1912], ['How many dots are on a pair of dice in total?', 42], ['How many seconds are in an hour?', 3600],
  ['How many floors does the Empire State Building have?', 102], ['In what year did World War 2 end?', 1945], ['How fast does sound travel in air, in metres per second?', 343], ['How many hours are in a week?', 168],
  ['In what year did Steam launch?', 2003], ['In what year was YouTube founded?', 2005], ['How many time zones does Russia have?', 11], ['How long is the Great Wall of China in kilometres?', 21196],
  ['In what year did the Berlin Wall come down?', 1989], ['In what year did Discord launch?', 2015], ['How many days does the Moon take to orbit Earth, to the nearest day?', 27]
];
function next(room) {
  const g = room.g;
  if (g.i + 1 >= g.qs.length) return room.finish();
  g.i++; g.ans = {}; g.res = null; g.stage = 'q'; room.timerSet(35000, () => reveal(room)); room.sync();
}
function reveal(room) {
  const g = room.g; if (g.stage !== 'q') return;
  const truth = g.qs[g.i][1], rank = Object.keys(g.ans).sort((a, b) => Math.abs(g.ans[a] - truth) - Math.abs(g.ans[b] - truth)), gain = {};
  let place = 0;
  rank.forEach((id, i) => {
    if (i > 0 && Math.abs(g.ans[id] - truth) !== Math.abs(g.ans[rank[i - 1]] - truth)) place = i;
    const pts = (place < 3 ? 3 - place : 0) + (g.ans[id] === truth ? 2 : 0);
    if (pts) { gain[id] = pts; const p = room.P(id); if (p) p.score += pts; }
  });
  g.res = { truth, rank, ans: g.ans, gain }; g.stage = 'rev'; room.timerSet(9000, () => next(room)); room.sync();
}
module.exports = {
  name: 'Ballpark', tag: 'Closest guess wins', min: 2, max: 10,
  how: 'Every answer is a number. Nobody is expected to know it exactly, so just get close. The three closest guesses score 3, 2 and 1, and a dead on answer earns 2 more. Eight questions.',
  start(room) { room.g.qs = shuffle(Q).slice(0, 8); room.g.i = -1; next(room); },
  act(room, p, a) {
    const g = room.g; if (a.type !== 'answer' || g.stage !== 'q' || g.ans[p.id] !== undefined) return;
    const n = Number(String(a.text || '').replace(/[,\s]/g, ''));
    if (!isFinite(n) || String(a.text).trim() === '' || Math.abs(n) > 1e12) return room.to(p.id, { k: 'toast', m: 'Type a number.' });
    g.ans[p.id] = n; if (room.live().every((x) => g.ans[x.id] !== undefined)) reveal(room); else room.sync();
  },
  view(room, id) { const g = room.g; return { stage: g.stage, i: g.i, n: g.qs.length, q: g.qs[g.i][0], mine: g.ans[id] === undefined ? null : g.ans[id], answered: Object.keys(g.ans), res: g.res }; }
};
