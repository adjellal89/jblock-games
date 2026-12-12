'use strict';
const { shuffle } = require('../lib/room');
const TURN = 45000;
const alive = (g) => g.order.filter((id) => g.dice[id] > 0);
function next(g, id) { const a = g.order; let i = a.indexOf(id); for (let k = 0; k < a.length; k++) { i = (i + 1) % a.length; if (g.dice[a[i]] > 0) return a[i]; } return id; }
function newRound(room) {
  const g = room.g; g.hands = {}; g.total = 0;
  alive(g).forEach((id) => { g.hands[id] = Array.from({ length: g.dice[id] }, () => 1 + Math.floor(Math.random() * 6)).sort(); g.total += g.dice[id]; });
  g.bid = null; g.reveal = null; g.stage = 'bid'; g.round++;
  g.cur = g.dice[g.starter] > 0 ? g.starter : next(g, g.starter);
  room.timerSet(TURN, () => auto(room)); room.sync();
}
function auto(room) { const g = room.g; if (g.stage !== 'bid') return; if (g.bid) call(room, g.cur); else bid(room, g.cur, 1, 2); }
function bid(room, id, q, f) {
  const g = room.g;
  q = Math.floor(q); f = Math.floor(f);
  if (!(q >= 1 && q <= g.total && f >= 1 && f <= 6)) return;
  if (g.bid && !(q > g.bid.q || (q === g.bid.q && f > g.bid.f))) return;
  g.bid = { q, f, by: id }; g.cur = next(g, id);
  room.timerSet(TURN, () => auto(room)); room.sync();
}
function call(room, id) {
  const g = room.g, b = g.bid; if (!b) return;
  let count = 0;
  Object.keys(g.hands).forEach((k) => g.hands[k].forEach((d) => { if (d === b.f || (d === 1 && b.f !== 1)) count++; }));
  const loser = count >= b.q ? id : b.by;
  g.dice[loser]--;
  g.reveal = { hands: g.hands, bid: b, caller: id, count, loser, out: g.dice[loser] === 0 };
  g.stage = 'reveal'; g.starter = g.dice[loser] > 0 ? loser : next(g, loser);
  room.players.forEach((p) => { if (g.dice[p.id] !== undefined) p.score = g.dice[p.id]; });
  room.timerSet(8000, () => { const a = alive(g); if (a.length <= 1) room.finish(a); else newRound(room); });
  room.sync();
}
module.exports = {
  name: "Liar's Dice", tag: 'Bluffing', min: 2, max: 8,
  how: 'Everyone rolls five hidden dice. Take turns bidding how many of a face are on the whole table, like "four 5s". Each bid must be higher. Think the last bid is a lie? Call it. Whoever is wrong loses a die. 1s are wild. Last player with dice wins.',
  start(room) { const g = room.g; g.order = shuffle(room.active().map((p) => p.id)); g.dice = {}; g.order.forEach((id) => { g.dice[id] = 5; }); g.starter = g.order[0]; g.round = 0; room.active().forEach((p) => { p.score = 5; }); newRound(room); },
  act(room, p, a) {
    const g = room.g;
    if (g.stage !== 'bid' || p.id !== g.cur) return;
    if (a.type === 'bid') bid(room, p.id, +a.q, +a.f);
    else if (a.type === 'liar') call(room, p.id);
  },
  view(room, id) { const g = room.g; return { stage: g.stage, round: g.round, cur: g.cur, bid: g.bid, counts: g.dice, order: g.order, hand: g.hands[id] || [], total: g.total, reveal: g.stage === 'reveal' ? g.reveal : null }; }
};
