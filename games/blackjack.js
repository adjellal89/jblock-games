'use strict';
const { shuffle } = require('../lib/room');
function total(h) { let t = 0, a = 0; h.forEach((c) => { if (c.v === 14) { a++; t += 11; } else t += Math.min(10, c.v); }); while (t > 21 && a) { t -= 10; a--; } return t; }
function deal(room) {
  const g = room.g;
  if (g.r >= g.n) return room.finish();
  g.r++; const deck = [];
  ['S', 'H', 'D', 'C'].forEach((s) => { for (let v = 2; v <= 14; v++) deck.push({ v, s }); });
  g.deck = shuffle(deck); g.hands = {}; g.done = {}; g.res = null;
  room.live().forEach((p) => { g.hands[p.id] = [g.deck.pop(), g.deck.pop()]; if (total(g.hands[p.id]) === 21) g.done[p.id] = 1; });
  g.dealer = [g.deck.pop(), g.deck.pop()]; g.stage = 'play';
  room.timerSet(35000, () => settle(room)); check(room);
}
function check(room) { const g = room.g; if (Object.keys(g.hands).every((id) => g.done[id] || !(room.P(id) || {}).connected)) settle(room); else room.sync(); }
function settle(room) {
  const g = room.g; if (g.stage !== 'play') return;
  while (total(g.dealer) < 17) g.dealer.push(g.deck.pop());
  const d = total(g.dealer), dbj = d === 21 && g.dealer.length === 2; g.res = {};
  Object.keys(g.hands).forEach((id) => {
    const h = g.hands[id], t = total(h), bj = t === 21 && h.length === 2; let r, pts;
    if (t > 21) { r = 'bust'; pts = 0; } else if (bj && !dbj) { r = 'blackjack'; pts = 3; } else if (d > 21 || t > d) { r = 'win'; pts = 2; } else if (t === d) { r = 'push'; pts = 1; } else { r = 'lose'; pts = 0; }
    g.res[id] = { r, pts }; const p = room.P(id); if (p) p.score += pts;
  });
  g.stage = 'rev'; room.timerSet(8000, () => deal(room)); room.sync();
}
module.exports = {
  name: 'Blackjack', tag: 'Beat the dealer', min: 1, max: 8,
  how: 'Everyone plays the same dealer at once. Get closer to 21 than the dealer without going over. Hit for another card, stand to stop. A win is 2 points, a tie is 1, and a blackjack on your first two cards is 3. Eight hands. No money involved, just points.',
  start(room) { room.g.r = 0; room.g.n = 8; deal(room); },
  act(room, p, a) {
    const g = room.g, h = g.hands && g.hands[p.id]; if (g.stage !== 'play' || !h || g.done[p.id]) return;
    if (a.type === 'hit') { h.push(g.deck.pop()); if (total(h) >= 21) g.done[p.id] = 1; check(room); }
    else if (a.type === 'stand') { g.done[p.id] = 1; check(room); }
  },
  view(room, id) {
    const g = room.g, rev = g.stage === 'rev', tot = {}; Object.keys(g.hands).forEach((k) => { tot[k] = total(g.hands[k]); });
    return { stage: g.stage, r: g.r, n: g.n, hands: g.hands, totals: tot, done: g.done, dealer: rev ? g.dealer : [g.dealer[0]], dealerTotal: rev ? total(g.dealer) : null, res: g.res, inHand: !!g.hands[id] };
  }
};
