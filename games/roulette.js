'use strict';
const crypto = require('crypto');
const RED = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
const CHIPS = [10, 50, 100, 500], START = 1000, REBUY = 200;
// Inside bets on more than one number use the key "s" + the numbers in order, like "s17-20".
// Every legal split, street, corner and six line on a single zero table is listed here.
const LEGAL = new Set();
(function () {
  const add = (a) => LEGAL.add('s' + a.slice().sort((x, y) => x - y).join('-'));
  for (let n = 1; n <= 36; n++) {
    if (n + 3 <= 36) add([n, n + 3]);                                   // split across columns
    if (n % 3 !== 0) add([n, n + 1]);                                   // split within a column
    if (n % 3 !== 0 && n + 4 <= 36) add([n, n + 1, n + 3, n + 4]);      // corner
    if (n % 3 === 1) add([n, n + 1, n + 2]);                            // street
    if (n % 3 === 1 && n + 5 <= 36) add([n, n + 1, n + 2, n + 3, n + 4, n + 5]); // six line
  }
  [[0, 1], [0, 2], [0, 3], [0, 1, 2], [0, 2, 3], [0, 1, 2, 3]].forEach(add); // the bets that touch zero
})();
// payout multiplier for a bet key on a result, or 0 if it loses
function mult(k, n) {
  if (k[0] === 'n') return +k.slice(1) === n ? 35 : 0;
  if (k[0] === 's') { const set = k.slice(1).split('-').map(Number); return set.indexOf(n) >= 0 ? 36 / set.length - 1 : 0; } // 2 pays 17, 3 pays 11, 4 pays 8, 6 pays 5
  if (n === 0) return 0;
  switch (k) {
    case 'red': return RED.indexOf(n) >= 0 ? 1 : 0;
    case 'black': return RED.indexOf(n) < 0 ? 1 : 0;
    case 'odd': return n % 2 ? 1 : 0;
    case 'even': return n % 2 ? 0 : 1;
    case 'low': return n <= 18 ? 1 : 0;
    case 'high': return n >= 19 ? 1 : 0;
    case 'd1': return n <= 12 ? 2 : 0;
    case 'd2': return n >= 13 && n <= 24 ? 2 : 0;
    case 'd3': return n >= 25 ? 2 : 0;
    case 'c1': return n % 3 === 1 ? 2 : 0;
    case 'c2': return n % 3 === 2 ? 2 : 0;
    case 'c3': return n % 3 === 0 ? 2 : 0;
  }
  return 0;
}
const validKey = (k) => typeof k === 'string' && (LEGAL.has(k) || /^n([0-9]|[12][0-9]|3[0-6])$/.test(k) || ['red', 'black', 'odd', 'even', 'low', 'high', 'd1', 'd2', 'd3', 'c1', 'c2', 'c3'].indexOf(k) >= 0);
const staked = (g, id) => (g.stack[id] || []).reduce((n, b) => n + b.a, 0);
function betsOf(g, id) { const o = {}; (g.stack[id] || []).forEach((b) => { o[b.k] = (o[b.k] || 0) + b.a; }); return o; }
function next(room) {
  const g = room.g;
  if (g.r >= g.n) return room.finish();
  Object.keys(g.stack).forEach((id) => { if (g.stack[id].length) g.prev[id] = g.stack[id]; }); // remembered for the rebet button
  g.r++; g.stack = {}; g.locked = {}; g.result = null; g.res = null; g.stage = 'bet';
  room.timerSet(35000, () => spin(room)); room.sync();
}
function spin(room) {
  const g = room.g; if (g.stage !== 'bet') return;
  g.result = crypto.randomInt(37); g.stage = 'spin';
  room.timerSet(11500, () => pay(room)); room.sync();
}
function pay(room) {
  const g = room.g; if (g.stage !== 'spin') return;
  g.res = {};
  room.active().forEach((p) => {
    const st = staked(g, p.id); if (!st && p.score > 0) return;
    let back = 0; (g.stack[p.id] || []).forEach((b) => { const m = mult(b.k, g.result); if (m) back += b.a * (m + 1); });
    p.score += back - st;
    g.res[p.id] = { stake: st, back, net: back - st };
    if (p.score <= 0) { p.score = REBUY; g.res[p.id].rebuy = true; }
  });
  g.history.unshift(g.result); g.history = g.history.slice(0, 14); g.stage = 'pay';
  room.timerSet(8000, () => next(room)); room.sync();
}
module.exports = {
  name: 'Roulette', tag: 'Casino wheel', min: 1, max: 10,
  how: 'A real single zero wheel. Everyone starts with 1,000 play chips. Put chips on single numbers, splits, streets, corners, six lines, colours, dozens or columns, then watch the ball drop. A single number pays 35 to 1, a split 17, a street 11, a corner 8, a six line 5, dozens and columns 2 to 1, and red, black, odd, even, high and low pay even money. Rebet repeats the chips from your last spin in one click. Most chips after ten spins wins. Play chips only: nothing here is worth JBC or real money.',
  start(room) { const g = room.g; room.active().forEach((p) => { p.score = START; }); g.r = 0; g.n = 10; g.history = []; g.stack = {}; g.locked = {}; g.prev = {}; next(room); },
  act(room, p, a) {
    const g = room.g; if (g.stage !== 'bet') return;
    const st = g.stack[p.id] || (g.stack[p.id] = []);
    if (a.type === 'lock') { g.locked[p.id] = 1; if (room.live().every((x) => g.locked[x.id])) return spin(room); return room.sync(); }
    if (g.locked[p.id]) return;
    if (a.type === 'bet') {
      const amt = Math.floor(+a.a);
      if (!validKey(a.k) || CHIPS.indexOf(amt) < 0 || st.length >= 200) return;
      if (staked(g, p.id) + amt > p.score) return room.to(p.id, { k: 'toast', m: 'You do not have enough chips for that.' });
      st.push({ k: a.k, a: amt });
    } else if (a.type === 'rebet') {
      const prev = g.prev[p.id]; if (!prev || !prev.length) return;
      const need = prev.reduce((n, b) => n + b.a, 0);
      if (staked(g, p.id) + need > p.score) return room.to(p.id, { k: 'toast', m: 'You do not have enough chips to repeat that bet. It needs ' + need + '.' });
      if (st.length + prev.length > 200) return;
      prev.forEach((b) => st.push({ k: b.k, a: b.a }));
    } else if (a.type === 'undo') st.pop();
    else if (a.type === 'clear') st.length = 0;
    else return;
    room.sync();
  },
  view(room, id) {
    const g = room.g, bets = {}, show = g.stage !== 'bet';
    Object.keys(g.stack).forEach((k) => { bets[k] = betsOf(g, k); });
    return { stage: g.stage, r: g.r, n: g.n, bets, locked: Object.keys(g.locked), result: show ? g.result : null, res: g.stage === 'pay' ? g.res : null, history: g.history, chips: CHIPS, prev: (g.prev[id] || []).reduce((n, b) => n + b.a, 0) };
  }
};
module.exports.mult = mult;
module.exports.legal = LEGAL;
