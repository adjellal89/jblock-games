'use strict';
const { shuffle } = require('../lib/room');
const GOAL = 50, TURN = 25000;
function turn(room) { const g = room.g; g.turn = 0; room.timerSet(TURN, () => auto(room)); room.sync(); }
function advance(room) {
  const g = room.g;
  for (let k = 0; k < g.order.length; k++) { g.ci = (g.ci + 1) % g.order.length; const p = room.P(g.order[g.ci]); if (p && p.connected) break; }
  turn(room);
}
function roll(room, p) {
  const g = room.g, d = 1 + Math.floor(Math.random() * 6); g.rolls++;
  if (d === 1) { g.last = { id: p.id, roll: 1, bust: g.turn }; return advance(room); }
  g.turn += d; g.last = { id: p.id, roll: d }; room.timerSet(TURN, () => auto(room)); room.sync();
}
function hold(room, p) {
  const g = room.g; if (g.turn <= 0) return;
  p.score += g.turn; g.last = { id: p.id, hold: g.turn };
  if (p.score >= GOAL) return room.finish([p.id]);
  advance(room);
}
function auto(room) { const g = room.g, p = room.P(g.order[g.ci]); if (!p) return advance(room); if (g.turn > 0) hold(room, p); else { g.last = { id: p.id, skip: true }; advance(room); } }
module.exports = {
  name: 'Greedy Dice', tag: 'Push your luck', min: 2, max: 8,
  how: 'On your turn, roll as many times as you like and add it up. Bank it whenever you want. But roll a 1 and you lose everything from that turn. First player to bank 50 wins. Your friends will tell you to roll again. Do not listen.',
  start(room) { const g = room.g; g.order = shuffle(room.active().map((p) => p.id)); g.ci = 0; g.last = null; g.rolls = 0; g.goal = GOAL; turn(room); },
  act(room, p, a) { const g = room.g; if (p.id !== g.order[g.ci]) return; if (a.type === 'roll') roll(room, p); else if (a.type === 'hold') hold(room, p); },
  view(room) { const g = room.g; return { order: g.order, cur: g.order[g.ci], turn: g.turn, last: g.last, goal: g.goal, rolls: g.rolls }; }
};
