'use strict';
const { shuffle } = require('../lib/room');
const TEXTS = [
  'The warden said no free days this week, so naturally the whole block started planning a rebellion before breakfast.',
  'Last request is a knife fight in the big cage, and nobody is allowed to complain about the ping.',
  'Somebody opened the armory during a first reaction, first action game and the round was over in nine seconds.',
  'I was not baiting, I was holding a very important angle a long way behind everyone else.',
  'Stack on the red line, face the wall, do not jump, do not crouch, and absolutely do not ask why.',
  'He swore the grenade slipped, which would be easier to believe if it had not happened four rounds in a row.',
  'The plan was simple until the guy holding the stash decided to tell literally everyone where it was.',
  'Nothing brings a team together like blaming the one player who is not in the voice channel.',
  'One more game turned into six more games and now the birds are singing outside the window.',
  'Check your corners, trust your teammates, and never believe a player who says the coast is clear.',
  'The scoreboard does not show how many times I almost got the kill, which is honestly a design flaw.',
  'Every server has that one admin who joins, says nothing, slays one person and leaves again.'
];
function next(room) {
  const g = room.g; g.r++;
  if (g.r > g.n) return room.finish();
  g.text = g.pool[g.r - 1]; g.stage = 'ready'; g.prog = {}; g.done = {}; g.res = null;
  room.timerSet(4000, () => { g.stage = 'race'; g.t0 = Date.now(); room.timerSet(90000, () => results(room)); room.sync(); });
  room.sync();
}
function results(room) {
  const g = room.g; if (g.stage !== 'race') return;
  const ids = room.active().map((p) => p.id);
  const rank = ids.slice().sort((a, b) => (g.done[a] || 1e9) - (g.done[b] || 1e9) || (g.prog[b] || 0) - (g.prog[a] || 0));
  const wpm = {}; ids.forEach((id) => { const ms = g.done[id] || (Date.now() - g.t0); wpm[id] = Math.round(((g.prog[id] || 0) / 5) / (ms / 60000)); });
  [5, 3, 2, 1].forEach((pts, i) => { const p = room.P(rank[i]); if (p && (g.prog[rank[i]] || 0) > 0) p.score += pts; });
  g.res = { rank, wpm }; g.stage = 'res';
  room.timerSet(7000, () => next(room)); room.sync();
}
module.exports = {
  name: 'Keyboard Warrior', tag: 'Typing race', min: 1, max: 10,
  how: 'Everyone gets the same sentence. Type it exactly, as fast as you can. Watch the progress bars to see who is ahead. Top four score 5, 3, 2 and 1. Three races.',
  start(room) { const g = room.g; g.r = 0; g.n = 3; g.pool = shuffle(TEXTS); next(room); },
  act(room, p, a) {
    const g = room.g; if (a.type !== 'prog' || g.stage !== 'race' || g.done[p.id]) return;
    const n = Math.floor(+a.n); if (!(n >= 0 && n <= g.text.length)) return;
    g.prog[p.id] = Math.max(g.prog[p.id] || 0, n);
    if (n >= g.text.length) g.done[p.id] = Date.now() - g.t0;
    if (room.live().every((x) => g.done[x.id])) results(room); else room.sync();
  },
  view(room, id) { const g = room.g; return { stage: g.stage, r: g.r, n: g.n, text: g.stage === 'ready' ? null : g.text, len: g.text.length, prog: g.prog, done: g.done, res: g.res }; }
};
