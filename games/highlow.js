'use strict';
const { shuffle } = require('../lib/room');
function round(room) { const g = room.g; g.r++; g.picks = {}; g.stage = 'pick'; room.timerSet(12000, () => resolve(room)); room.sync(); }
function resolve(room) {
  const g = room.g; if (g.stage !== 'pick') return;
  const nxt = g.deck.pop(), prev = g.card; let out = [], mercy = false;
  if (nxt.v !== prev.v) {
    const right = nxt.v > prev.v ? 'h' : 'l';
    out = g.alive.filter((id) => g.picks[id] !== right);
    if (out.length === g.alive.length) { out = []; mercy = true; }
  }
  g.alive = g.alive.filter((id) => out.indexOf(id) < 0);
  g.alive.forEach((id) => { const p = room.P(id); if (p) p.score++; });
  g.last = { prev, next: nxt, picks: g.picks, out, mercy, same: nxt.v === prev.v }; g.card = nxt; g.stage = 'rev';
  room.timerSet(5000, () => { if (g.alive.length <= 1 || g.r >= 15 || g.deck.length < 2) room.finish(g.alive); else round(room); });
  room.sync();
}
module.exports = {
  name: 'High Low', tag: 'Last one standing', min: 2, max: 10,
  how: 'A card is face up. Will the next one be higher or lower? Everyone picks at the same time. Guess wrong, or do not guess, and you are out. If everybody left gets it wrong, nobody goes out. Last player standing wins. Aces are high.',
  start(room) {
    const g = room.g, deck = [];
    ['S', 'H', 'D', 'C'].forEach((s) => { for (let v = 2; v <= 14; v++) deck.push({ v, s }); });
    g.deck = shuffle(deck); g.alive = room.active().map((p) => p.id); g.card = g.deck.pop(); g.r = 0; g.last = null; round(room);
  },
  act(room, p, a) { const g = room.g; if (a.type !== 'pick' || g.stage !== 'pick' || g.alive.indexOf(p.id) < 0) return; g.picks[p.id] = a.h ? 'h' : 'l'; if (g.alive.every((id) => g.picks[id] || !(room.P(id) || {}).connected)) resolve(room); else room.sync(); },
  view(room, id) { const g = room.g; return { stage: g.stage, r: g.r, card: g.card, alive: g.alive, my: g.picks[id] || null, picked: Object.keys(g.picks), last: g.stage === 'rev' ? g.last : null }; }
};
