// Casino game rules. Pure functions only: no money, no database. Every random draw comes from the rng passed in.
// Instant games:   check(input, L) -> { bet, maxPayout },  play(input, rng) -> { payout, out }
// Stepped games:   check(...),  start(input, rng) -> { state, done?, payout? },  act(state, action, now) -> { state, done?, payout?, extraBet? },  view(state, now),  expire(state, now) -> action|null
// Bets are whole JBC. Payouts are in JBC to the hundredth (0.01). payout is the total returned to the player (stake included). L = { maxBet, maxProfit }.
'use strict';
const { mult: rouletteMult, legal: rouletteLegal } = require('../../games/roulette');
const E = (m) => { const e = new Error(m); e.user = true; return e; };
const isInt = (n) => Number.isInteger(n);
const c2 = (x) => Math.floor(x * 100 + 1e-7) / 100; // round down to 0.01 JBC
function betOf(x, L) { const b = Number(x); if (!isInt(b) || b < 1) throw E('Bets are whole JBC, minimum 1.'); if (b > L.maxBet) throw E('The maximum bet is ' + L.maxBet + ' JBC.'); return b; }
function capProfit(bet, maxPayout, L) { if (maxPayout - bet > L.maxProfit) throw E('That bet could win more than the ' + L.maxProfit + ' JBC limit. Lower it.'); }
// multiple bet spots: { key: amount }
function spots(input, allowed, L) {
  const b = input && input.bets; if (!b || typeof b !== 'object' || Array.isArray(b)) throw E('No bets placed.');
  const keys = Object.keys(b); if (!keys.length || keys.length > 60) throw E('No bets placed.');
  let total = 0; const out = {};
  keys.forEach((k) => { if (!allowed(k)) throw E('Unknown bet.'); const a = Number(b[k]); if (!isInt(a) || a < 1) throw E('Bets are whole JBC, minimum 1.'); out[k] = a; total += a; });
  if (total > L.maxBet) throw E('The maximum total bet is ' + L.maxBet + ' JBC.');
  return { bets: out, total };
}

/* ---------- cards ---------- */
const SUITS = ['S', 'H', 'D', 'C'];
function shoe(decks) { const a = []; for (let d = 0; d < decks; d++) for (const s of SUITS) for (let v = 1; v <= 13; v++) a.push({ v, s }); return a; } // v: 1 ace .. 13 king
function draw(rng, decks, n) { // n cards from a freshly shuffled shoe, without replacement
  const a = shoe(decks), out = [];
  for (let i = 0; i < n; i++) { const j = i + rng.int(a.length - i); const t = a[i]; a[i] = a[j]; a[j] = t; out.push(a[i]); }
  return out;
}

const G = {};

/* ---------- Roulette: single zero, edge 2.70% ---------- */
const rKey = (k) => rouletteLegal.has(k) || /^n([0-9]|[12][0-9]|3[0-6])$/.test(k) || ['red', 'black', 'odd', 'even', 'low', 'high', 'd1', 'd2', 'd3', 'c1', 'c2', 'c3'].indexOf(k) >= 0;
function rReturn(bets, n) { let back = 0; Object.keys(bets).forEach((k) => { const m = rouletteMult(k, n); if (m) back += bets[k] * (m + 1); }); return back; }
G.roulette = {
  name: 'Roulette', edge: '2.70%',
  check(input, L) { const s = spots(input, rKey, L); let max = 0; for (let n = 0; n <= 36; n++) max = Math.max(max, rReturn(s.bets, n)); capProfit(s.total, max, L); return { bet: s.total, maxPayout: max, input: { bets: s.bets } }; },
  play(input, rng) { const n = rng.int(37); return { payout: rReturn(input.bets, n), out: { n } }; }
};

/* ---------- Dice: pick a multiplier, win chance is 99% divided by it. Edge 1.00% ---------- */
const DICE = [2, 3, 4, 5, 10, 20];
G.dice = {
  name: 'Dice', edge: '1.00%',
  check(input, L) { const bet = betOf(input.bet, L), m = Number(input.mult); if (DICE.indexOf(m) < 0) throw E('Pick a multiplier.'); capProfit(bet, bet * m, L); return { bet, maxPayout: bet * m, input: { bet, mult: m } }; },
  play(input, rng) { const roll = rng.int(10000), under = 9900 / input.mult, win = roll < under; return { payout: win ? input.bet * input.mult : 0, out: { roll, under, win } }; }
};

/* ---------- Coin flip: 49% heads, 49% tails, 2% it lands on its edge and the house takes it. Edge 2.00% ---------- */
G.coin = {
  name: 'Coin Flip', edge: '2.00%',
  check(input, L) { const bet = betOf(input.bet, L); if (input.side !== 'heads' && input.side !== 'tails') throw E('Pick heads or tails.'); return { bet, maxPayout: bet * 2, input: { bet, side: input.side } }; },
  play(input, rng) { const r = rng.int(100), side = r < 49 ? 'heads' : r < 98 ? 'tails' : 'edge'; return { payout: side === input.side ? input.bet * 2 : 0, out: { side } }; }
};

/* ---------- High Low (Sic Bo): three dice. Big/Small/Odd/Even pay 1 to 1 and lose on any triple (edge 2.78%). Any triple pays 30 to 1 (edge 13.89%) ---------- */
const SB = { big: 1, small: 1, odd: 1, even: 1, triple: 30 };
function sbWin(k, d) { const t = d[0] + d[1] + d[2], trip = d[0] === d[1] && d[1] === d[2]; if (k === 'triple') return trip; if (trip) return false; return k === 'big' ? t >= 11 : k === 'small' ? t <= 10 : k === 'odd' ? t % 2 === 1 : t % 2 === 0; }
function sbReturn(bets, d) { let back = 0; Object.keys(bets).forEach((k) => { if (sbWin(k, d)) back += bets[k] * (SB[k] + 1); }); return back; }
G.highlow = {
  name: 'High Low', edge: '2.78%',
  check(input, L) {
    const s = spots(input, (k) => SB[k] !== undefined, L); let max = 0;
    for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) for (let c = 1; c <= 6; c++) max = Math.max(max, sbReturn(s.bets, [a, b, c]));
    capProfit(s.total, max, L); return { bet: s.total, maxPayout: max, input: { bets: s.bets } };
  },
  play(input, rng) { const d = [1 + rng.int(6), 1 + rng.int(6), 1 + rng.int(6)]; return { payout: sbReturn(input.bets, d), out: { dice: d } }; }
};

/* ---------- Baccarat (EZ / no commission): 8 decks. Player and Banker pay 1 to 1. Banker winning with a three card 7 is a push. Tie pays 8 to 1 ---------- */
const bv = (c) => (c.v >= 10 ? 0 : c.v);
function baccarat(cards) { // cards: 6 drawn in order P B P B then third cards as needed
  const P = [cards[0], cards[2]], B = [cards[1], cards[3]]; let i = 4;
  const tot = (h) => h.reduce((n, c) => n + bv(c), 0) % 10;
  if (tot(P) < 8 && tot(B) < 8) {
    let p3 = null;
    if (tot(P) <= 5) { p3 = cards[i++]; P.push(p3); }
    const b = tot(B);
    if (p3 === null) { if (b <= 5) B.push(cards[i++]); }
    else { const x = bv(p3); if (b <= 2 || (b === 3 && x !== 8) || (b === 4 && x >= 2 && x <= 7) || (b === 5 && x >= 4 && x <= 7) || (b === 6 && (x === 6 || x === 7))) B.push(cards[i++]); }
  }
  const p = tot(P), b = tot(B);
  return { P, B, p, b, winner: p > b ? 'player' : b > p ? 'banker' : 'tie', dragon: b > p && b === 7 && B.length === 3 };
}
function bacReturn(bets, r) {
  let back = 0;
  if (bets.tie && r.winner === 'tie') back += bets.tie * 9;
  ['player', 'banker'].forEach((k) => { if (!bets[k]) return; if (r.winner === 'tie' || (k === 'banker' && r.dragon)) back += bets[k]; else if (r.winner === k) back += bets[k] * 2; });
  return back;
}
G.baccarat = {
  name: 'Baccarat', edge: '1.02% banker, 1.24% player',
  check(input, L) { const s = spots(input, (k) => k === 'player' || k === 'banker' || k === 'tie', L); const max = Math.max(s.bets.tie ? s.bets.tie * 9 + (s.bets.player || 0) + (s.bets.banker || 0) : 0, (s.bets.player || 0) * 2, (s.bets.banker || 0) * 2); capProfit(s.total, max, L); return { bet: s.total, maxPayout: max, input: { bets: s.bets } }; },
  play(input, rng) { const r = baccarat(draw(rng, 8, 6)); return { payout: bacReturn(input.bets, r), out: r }; }
};

/* ---------- Slots: three reels, one line. Whole-number pays. RTP is computed exactly in the test suite ---------- */
// symbols: 7, B(ar), L (bell), C(herry), M (lemon), P(lum). Each reel is a strip; stops are equally likely.
// Strips are built from symbol counts, spread evenly so the same symbol is not bunched together.
function strip(counts) { const cells = []; Object.keys(counts).forEach((sym) => { for (let i = 0; i < counts[sym]; i++) cells.push({ sym, at: (i + 0.5) / counts[sym] + sym.charCodeAt(0) / 1e4 }); }); return cells.sort((x, y) => x.at - y.at).map((c) => c.sym); }
const REELS = [
  strip({ '7': 2, B: 2, L: 3, C: 3, M: 5, P: 10 }),
  strip({ '7': 2, B: 1, L: 2, C: 2, M: 4, P: 9 }),
  strip({ '7': 1, B: 1, L: 3, C: 3, M: 4, P: 9 })
];
const PAYS = { '7': 20, B: 15, L: 10, C: 8, M: 6, P: 5 };  // three of a kind
const PAYS2 = { '7': 5, B: 4, L: 3, C: 2, M: 2, P: 2 };     // first two reels match
function slotPay(a, b, c) { if (a === b && b === c) return PAYS[a]; if (a === b) return PAYS2[a]; if (a === 'C') return 1; return 0; } // a lone cherry on the first reel returns the bet
G.slots = {
  name: 'Slots', edge: '4.40%', reels: REELS, pays: PAYS, pays2: PAYS2, slotPay,
  check(input, L) { const bet = betOf(input.bet, L); capProfit(bet, bet * 20, L); return { bet, maxPayout: bet * 20, input: { bet } }; },
  play(input, rng) { const stops = REELS.map((r) => rng.int(r.length)), s = stops.map((x, i) => REELS[i][x]); const m = slotPay(s[0], s[1], s[2]); return { payout: input.bet * m, out: { stops, symbols: s, mult: m } }; }
};

/* ---------- Plinko: 12 rows, each peg is a fair left/right. Three pay tables, picked by the player.
   RTP: easy 97.51%, medium 98.00%, hard 97.51%. The top prize stays at 20x so a full bet fits the max win limit. ---------- */
const PLINKOS = {
  easy:   [3, 2, 1.4, 1.2, 1.1, 1, 0.6, 1, 1.1, 1.2, 1.4, 2, 3],
  medium: [10, 5, 3, 1.5, 1.1, 0.8, 0.5, 0.8, 1.1, 1.5, 3, 5, 10],
  hard:   [20, 7, 4, 2.5, 1.1, 0.5, 0.3, 0.5, 1.1, 2.5, 4, 7, 20]
};
const PLINKO = PLINKOS.medium;
G.plinko = {
  name: 'Plinko', edge: '2.00% to 2.49%', table: PLINKO, tables: PLINKOS,
  check(input, L) {
    const bet = betOf(input.bet, L), risk = input.risk === undefined ? 'medium' : String(input.risk);
    if (!Object.prototype.hasOwnProperty.call(PLINKOS, risk)) throw E('Pick easy, medium or hard.');
    const top = PLINKOS[risk][0]; capProfit(bet, bet * top, L);
    return { bet, maxPayout: bet * top, input: { bet, risk } };
  },
  play(input, rng) { const tb = PLINKOS[input.risk] || PLINKO, path = []; let bin = 0; for (let i = 0; i < 12; i++) { const r = rng.int(2); path.push(r); bin += r; } return { payout: c2(input.bet * tb[bin]), out: { path, bin, mult: tb[bin], risk: input.risk || 'medium' } }; }
};

/* ---------- Keno: pick 1 to 10 of 40 numbers, 10 are drawn. Pay table by picks and hits, RTP 97.0% to 98.0%.
   A win is capped at the max win limit, like Mines. ---------- */
const KENO = [[], [0, 3.9], [0, 1.8, 4.9], [0, 1, 3, 10], [0, 0.5, 2.1, 6, 27], [0, 0.25, 1.4, 4, 16, 40], [0, 0, 1, 3.5, 7, 18.5, 51], [0, 0, 0.5, 2.8, 4.8, 13.5, 33, 76], [0, 0, 0, 2.2, 3.9, 12.5, 24, 59, 120], [0, 0, 0, 1.5, 3, 8, 16, 44, 89, 200], [0, 0, 0, 1.4, 2.2, 4.4, 8, 18, 49, 120, 295]];
G.keno = {
  name: 'Keno', edge: '2.0% to 3.0%', table: KENO,
  check(input, L) {
    const bet = betOf(input.bet, L), p = input.picks;
    if (!Array.isArray(p) || p.length < 1 || p.length > 10) throw E('Pick 1 to 10 numbers.');
    const picks = p.map(Number); if (picks.some((n) => !isInt(n) || n < 1 || n > 40) || new Set(picks).size !== picks.length) throw E('Pick 1 to 10 different numbers from 1 to 40.');
    picks.sort((a, b) => a - b);
    return { bet, maxPayout: Math.min(bet + L.maxProfit, c2(bet * Math.max.apply(null, KENO[picks.length]))), input: { bet, picks, cap: L.maxProfit } };
  },
  play(input, rng) {
    const drawn = rng.shuffle(Array.from({ length: 40 }, (_, i) => i + 1)).slice(0, 10), hits = input.picks.filter((n) => drawn.indexOf(n) >= 0).length, mult = KENO[input.picks.length][hits];
    return { payout: Math.min(input.bet + input.cap, c2(input.bet * mult)), out: { drawn, hits, mult, picks: input.picks } };
  }
};

/* ---------- Wheel: 40 equal segments, three wheels. RTP: easy 97.75%, medium 97.50%, hard 97.50% ---------- */
const WHEELS = { easy: [1.5, 1.2, 1.2, 0, 1.2, 1.5, 0, 1.2, 0, 1.5, 2, 1.2, 1.2, 1.2, 1.5, 0, 1.2, 0, 1.5, 1.2, 1.2, 0, 1.2, 1.5, 1.2, 0, 0, 1.5, 1.2, 1.2, 2, 1.5, 1.2, 1.2, 0, 0, 1.5, 1.2, 1.2, 0], medium: [0, 0, 2, 1.5, 0, 0, 0, 1.5, 0, 3, 2, 1.5, 0, 0, 0, 1.5, 0, 0, 2, 1.5, 5, 0, 0, 3, 1.5, 0, 2, 1.5, 0, 0, 0, 1.5, 0, 0, 2, 1.5, 3, 0, 0, 1.5], hard: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 5, 0, 0, 0, 0, 0, 0, 20, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 3] };
G.wheel = {
  name: 'Wheel', edge: '2.25% to 2.50%', wheels: WHEELS,
  check(input, L) {
    const bet = betOf(input.bet, L), risk = input.risk === undefined ? 'medium' : String(input.risk);
    if (!Object.prototype.hasOwnProperty.call(WHEELS, risk)) throw E('Pick easy, medium or hard.');
    const top = Math.max.apply(null, WHEELS[risk]); capProfit(bet, bet * top, L);
    return { bet, maxPayout: c2(bet * top), input: { bet, risk } };
  },
  play(input, rng) { const seg = rng.int(40), mult = WHEELS[input.risk][seg]; return { payout: c2(input.bet * mult), out: { seg, mult, risk: input.risk } }; }
};

/* ---------- Limbo: pick a target. The draw is 0.98 / u, so P(draw >= target) = 98% / target. RTP 98% ---------- */
G.limbo = {
  name: 'Limbo', edge: '2.00%',
  check(input, L) {
    const bet = betOf(input.bet, L), raw = Number(input.target), t100 = Math.round(raw * 100);
    if (!Number.isFinite(raw) || Math.abs(raw * 100 - t100) > 1e-6 || t100 < 101 || t100 > 100000) throw E('Pick a target from 1.01x to 1000x.');
    const pay = c2(bet * t100 / 100); capProfit(bet, pay, L);
    return { bet, maxPayout: pay, input: { bet, target: t100 / 100, t100, pay } };
  },
  play(input, rng) { const cents = Math.min(100000000, Math.max(100, Math.floor(98000000 / (rng.int(1000000) + 1)))), win = cents >= input.t100; return { payout: win ? input.pay : 0, out: { result: cents / 100, target: input.target, win } }; }
};

/* ---------- Tower: 8 floors, one trap per floor. Easy has 4 doors, medium 3, hard 2. Every floor climbed multiplies the payout
   by doors / (doors - 1). Cash out any time. Edge 3% (payout is rounded down to 0.01 JBC) ---------- */
const TOWER = { easy: 4, medium: 3, hard: 2 }, TFLOORS = 8;
function towerMult(doors, k) { let m = 0.97; for (let i = 0; i < k; i++) m *= doors / (doors - 1); return m; }
function towerCash(s, k) { return Math.min(s.bet + s.cap, c2(s.bet * towerMult(s.doors, k))); }
G.tower = {
  name: 'Tower', edge: '3.00%', stepped: true, ttl: 15 * 60000, towerMult,
  check(input, L) { const bet = betOf(input.bet, L), d = String(input.diff); if (!Object.prototype.hasOwnProperty.call(TOWER, d)) throw E('Pick easy, medium or hard.'); return { bet, maxPayout: bet + L.maxProfit, input: { bet, diff: d, cap: L.maxProfit } }; },
  start(input, rng) { const doors = TOWER[input.diff], traps = []; for (let i = 0; i < TFLOORS; i++) traps.push(rng.int(doors)); return { state: { bet: input.bet, diff: input.diff, doors, cap: input.cap, traps, path: [], hit: null } }; },
  act(s, a) {
    if (a.type === 'cash') { if (!s.path.length) throw E('Climb at least one floor first.'); s.cashed = true; return { state: s, done: true, payout: towerCash(s, s.path.length) }; }
    if (a.type === 'pick') {
      const t = Number(a.tile); if (!isInt(t) || t < 0 || t >= s.doors) throw E('Pick one of the doors.');
      if (s.traps[s.path.length] === t) { s.hit = t; return { state: s, done: true, payout: 0 }; }
      s.path.push(t);
      if (s.path.length === TFLOORS || towerCash(s, s.path.length) >= s.bet + s.cap) { s.cashed = true; return { state: s, done: true, payout: towerCash(s, s.path.length) }; } // top floor or win limit reached
      return { state: s };
    }
    throw E('Unknown move.');
  },
  expire(s) { return s.path.length ? { type: 'cash' } : { type: 'pick', tile: 0 }; },
  view(s, now, done) { const ladder = []; for (let k = 1; k <= TFLOORS; k++) ladder.push(towerCash(s, k)); return { bet: s.bet, diff: s.diff, doors: s.doors, path: s.path, hit: s.hit, cash: s.path.length ? towerCash(s, s.path.length) : 0, ladder, traps: done ? s.traps : null, cashed: !!s.cashed }; }
};

/* ---------- Lockdown: video slot. 5 reels, 3 rows, 20 lines paying left to right, 3 or more in a row.
   Symbols: 0 badge, 1 handcuffs, 2 key, 3 cell bars, 4 A, 5 K, 6 Q, 7 J, 8 wild (reels 2 and 4), 9 siren (scatter), 10 crate (bonus, reels 1, 3, 5).
   Three or more sirens anywhere pay and start free spins, where every line and siren win is doubled. A crate on reels 1, 3 and 5
   starts a cell search: three prizes. Everything is settled in one bet. All amounts are hundredths of the total bet.
   RTP about 96.7% before the max win limit; a win is capped at bet + max profit. ---------- */
const LD = {
  lines: [[1,1,1,1,1],[0,0,0,0,0],[2,2,2,2,2],[0,1,2,1,0],[2,1,0,1,2],[0,0,1,2,2],[2,2,1,0,0],[1,0,0,0,1],[1,2,2,2,1],[1,0,1,2,1],[1,2,1,0,1],[0,1,0,1,0],[2,1,2,1,2],[1,1,0,1,1],[1,1,2,1,1],[0,1,1,1,0],[2,1,1,1,2],[0,0,1,0,0],[2,2,1,2,2],[0,2,0,2,0]],
  wA: [5, 7, 9, 11, 13, 13, 14, 14, 0, 3, 6], wB: [5, 7, 9, 11, 13, 13, 14, 14, 11, 3, 0],
  pay: [[280,1100,5500],[170,560,2800],[135,450,1700],[110,340,1100],[80,225,680],[80,225,680],[70,170,560],[70,170,560]],
  scat: [[8, 200], [12, 1000], [20, 5000]], freeMult: 2, retrigger: 5, maxFree: 30,
  bonusV: [100, 200, 300, 500, 1000], bonusW: [40, 30, 15, 10, 5]
};
function ldPick(rng, w) { let total = 0; for (let i = 0; i < w.length; i++) total += w[i]; let r = rng.int(total); for (let i = 0; i < w.length; i++) { if (r < w[i]) return i; r -= w[i]; } return 0; }
function ldSpin(rng, free) {
  const g = []; for (let r = 0; r < 5; r++) { const w = r % 2 ? LD.wB : LD.wA; g.push([ldPick(rng, w), ldPick(rng, w), ldPick(rng, w)]); }
  let s = 0, u = 0; const wins = []; g.forEach((col) => col.forEach((x) => { if (x === 9) s++; }));
  LD.lines.forEach((L, li) => { const a = g[0][L[0]]; if (a >= 8) return; let n = 1; while (n < 5 && (g[n][L[n]] === a || g[n][L[n]] === 8)) n++; if (n >= 3) { wins.push([li, a, n, LD.pay[a][n - 3]]); u += LD.pay[a][n - 3]; } });
  if (s >= 3) u += LD.scat[Math.min(5, s) - 3][1];
  if (free) u *= LD.freeMult;
  let bonus = null; if (g[0].indexOf(10) >= 0 && g[2].indexOf(10) >= 0 && g[4].indexOf(10) >= 0) { bonus = [0, 1, 2].map(() => LD.bonusV[ldPick(rng, LD.bonusW)]); u += bonus[0] + bonus[1] + bonus[2]; }
  return { g, wins, s, u, bonus, free: !!free };
}
G.lockdown = {
  name: 'Lockdown', edge: 'about 3.3%', LD,
  check(input, L) { const bet = betOf(input.bet, L); return { bet, maxPayout: bet + L.maxProfit, input: { bet, cap: L.maxProfit } }; },
  play(input, rng) {
    const spins = []; let left = 0, given = 0, units = 0;
    do {
      const f = spins.length > 0, sp = ldSpin(rng, f); if (f) left--;
      if (sp.s >= 3) { const add = Math.min(f ? LD.retrigger : LD.scat[Math.min(5, sp.s) - 3][0], LD.maxFree - given); left += add; given += add; sp.add = add; }
      units += sp.u; spins.push(sp);
    } while (left > 0);
    const full = c2(input.bet * units / 100), payout = Math.min(input.bet + input.cap, full);
    return { payout, out: { spins, units, free: given, capped: full > payout } };
  }
};

/* ---------- Scratch card: nine squares, three matching prizes win that prize. The prize is drawn first, then the card is built
   around it, so nothing but the winning prize ever shows three times. RTP 97% ---------- */
const SCRATCH = { prizes: [1, 2, 3, 5, 10, 20], w: [2000, 1000, 500, 300, 150, 60] };
G.scratch = {
  name: 'Scratch Card', edge: '3.00%', SCRATCH,
  check(input, L) { const bet = betOf(input.bet, L); capProfit(bet, bet * 20, L); return { bet, maxPayout: bet * 20, input: { bet } }; },
  play(input, rng) {
    let r = rng.int(10000), win = -1; for (let i = 0; i < 6; i++) { if (r < SCRATCH.w[i]) { win = i; break; } r -= SCRATCH.w[i]; }
    const count = [0, 0, 0, 0, 0, 0], cells = []; if (win >= 0) { cells.push(win, win, win); count[win] = 3; }
    while (cells.length < 9) { const s = rng.int(6); if (s === win || count[s] >= 2) continue; count[s]++; cells.push(s); }
    return { payout: win >= 0 ? input.bet * SCRATCH.prizes[win] : 0, out: { cells: rng.shuffle(cells), win, mult: win >= 0 ? SCRATCH.prizes[win] : 0 } };
  }
};

/* ---------- Pump: inflate a balloon one pump at a time. Every pump has the same chance of popping it (easy 8%, medium 15%, hard 28%)
   and multiplies the payout by 1 / (1 - that chance). Cash out any time. Edge 3% (payout is rounded down to 0.01 JBC) ---------- */
const PUMP = { easy: 800, medium: 1500, hard: 2800 }, PUMP_MAX = 60;   // pop chance per pump, out of 10,000
function pumpMult(d, k) { let m = 0.97; const p = 1 - PUMP[d] / 10000; for (let i = 0; i < k; i++) m /= p; return m; }
function pumpCash(s, k) { return Math.min(s.bet + s.cap, c2(s.bet * pumpMult(s.diff, k))); }
G.pump = {
  name: 'Pump', edge: '3.00%', stepped: true, ttl: 15 * 60000, pumpMult,
  check(input, L) { const bet = betOf(input.bet, L), d = String(input.diff); if (!Object.prototype.hasOwnProperty.call(PUMP, d)) throw E('Pick easy, medium or hard.'); return { bet, maxPayout: bet + L.maxProfit, input: { bet, diff: d, cap: L.maxProfit } }; },
  start(input, rng) { let popAt = PUMP_MAX + 1; for (let i = 1; i <= PUMP_MAX; i++) { if (rng.int(10000) < PUMP[input.diff]) { popAt = i; break; } } return { state: { bet: input.bet, diff: input.diff, cap: input.cap, popAt, pumps: 0, popped: false } }; },
  act(s, a) {
    if (a.type === 'cash') { if (!s.pumps) throw E('Pump at least once first.'); s.cashed = true; return { state: s, done: true, payout: pumpCash(s, s.pumps) }; }
    if (a.type === 'pump') {
      const n = s.pumps + 1; if (n === s.popAt) { s.popped = true; return { state: s, done: true, payout: 0 }; }
      s.pumps = n;
      if (n >= PUMP_MAX || pumpCash(s, n) >= s.bet + s.cap) { s.cashed = true; return { state: s, done: true, payout: pumpCash(s, n) }; } // as big as it gets, or the win limit reached
      return { state: s };
    }
    throw E('Unknown move.');
  },
  expire(s) { return s.pumps ? { type: 'cash' } : { type: 'pump' }; },
  view(s, now, done) { return { bet: s.bet, diff: s.diff, pumps: s.pumps, cash: s.pumps ? pumpCash(s, s.pumps) : 0, next: pumpCash(s, s.pumps + 1), popped: !!s.popped, crashed: !!s.popped, popAt: done ? s.popAt : null, cashed: !!s.cashed }; }
};

/* ---------- Blackjack: 6 decks shuffled fresh every hand, dealer stands on all 17s, double on any two cards (also after a split),
   split a pair once (aces get one card each, 21 after a split pays 1 to 1), blackjack pays 3 to 2.
   Insurance: when the dealer shows an ace the round waits for insure / noinsure before the hole card is looked at; it costs half the bet and pays 2 to 1.
   Late surrender: on the first two cards, after the dealer has been checked for blackjack, half the bet comes back ---------- */
function bjTotal(h) { let t = 0, a = 0; h.forEach((c) => { if (c.v === 1) { a++; t += 11; } else t += Math.min(10, c.v); }); while (t > 21 && a) { t -= 10; a--; } return { t, soft: a > 0 }; }
const isBJ = (h) => h.length === 2 && bjTotal(h).t === 21;
const bjVal = (c) => Math.min(10, c.v);
function bjNorm(s) { if (!s.hands) { s.hands = [{ c: s.player, dbl: !!s.doubled, done: false }]; s.cur = 0; s.split = false; delete s.player; delete s.doubled; } return s; } // rounds opened before splitting existed
function bjFinish(s) { // every hand is finished: the dealer plays, returns the total payout
  let i = s.i; const D = s.dealer;
  if (s.hands.some((h) => bjTotal(h.c).t <= 21)) while (bjTotal(D).t < 17) D.push(s.deck[i++]);
  s.i = i; const dt = bjTotal(D).t; let pay = 0;
  s.hands.forEach((h) => {
    const pt = bjTotal(h.c).t, stake = s.bet * (h.dbl ? 2 : 1);
    h.out = pt > 21 ? 'bust' : dt > 21 || pt > dt ? 'win' : pt === dt ? 'push' : 'lose';
    pay += h.out === 'win' ? stake * 2 : h.out === 'push' ? stake : 0;
  });
  s.outcome = s.hands.length === 1 ? s.hands[0].out : 'split';
  return pay;
}
function bjNext(s, extra) { // move to the next hand that still needs a decision, or finish the round
  while (s.cur < s.hands.length) { const h = s.hands[s.cur]; if (!h.done && bjTotal(h.c).t >= 21) h.done = true; if (!h.done) break; s.cur++; }
  const r = s.cur >= s.hands.length ? { state: s, done: true, payout: bjFinish(s) } : { state: s };
  if (extra) { r.extraBet = extra[0]; r.extraLabel = extra[1]; }
  return r;
}
function bjPeek(s) { // the dealer checks for blackjack: naturals are settled here, otherwise play goes on
  const pb = isBJ(s.hands[0].c), db = isBJ(s.dealer);
  if (pb || db) { s.outcome = pb && db ? 'push' : pb ? 'blackjack' : 'dealer blackjack'; s.hands[0].done = true; s.hands[0].out = s.outcome; s.cur = 1; return { state: s, done: true, payout: pb && db ? s.bet : pb ? s.bet * 2.5 : 0 }; }
  return { state: s };
}
G.blackjack = {
  name: 'Blackjack', edge: 'about 0.5%', stepped: true, ttl: 15 * 60000,
  check(input, L) { const bet = betOf(input.bet, L); return { bet, maxPayout: bet * 8, input: { bet } }; }, // 8x covers a split with both hands doubled and won
  start(input, rng) {
    const deck = draw(rng, 6, 40), s = { bet: input.bet, deck, i: 4, hands: [{ c: [deck[0], deck[2]], dbl: false, done: false }], cur: 0, split: false, dealer: [deck[1], deck[3]], outcome: null };
    if (s.dealer[0].v === 1) { s.phase = 'insurance'; return { state: s }; } // ace showing: nothing is settled until the player has answered the insurance offer
    return bjPeek(s);
  },
  act(s, a) {
    bjNorm(s);
    if (s.phase === 'insurance') {
      if (a.type !== 'insure' && a.type !== 'noinsure') throw E('Take insurance or pass on it first.');
      const take = a.type === 'insure'; s.phase = null; s.ins = take ? s.bet / 2 : 0;
      const r = bjPeek(s);
      if (take) { s.insOut = isBJ(s.dealer) ? 'won' : 'lost'; if (s.insOut === 'won') r.payout += s.ins * 3; r.extraBet = s.ins; r.extraLabel = 'insure'; } // 2 to 1: the insurance stake back plus twice it
      return r;
    }
    const h = s.hands[s.cur]; if (!h) throw E('This hand is over.');
    if (a.type === 'surrender') {
      if (s.split || s.hands.length !== 1 || h.c.length !== 2 || h.dbl) throw E('You can only surrender your first two cards, before any other move.');
      h.done = true; h.out = 'surrender'; s.outcome = 'surrender'; s.cur = 1; return { state: s, done: true, payout: s.bet / 2 };
    }
    if (a.type === 'hit') { h.c.push(s.deck[s.i++]); return bjNext(s); }
    if (a.type === 'stand') { h.done = true; return bjNext(s); }
    if (a.type === 'double') { if (h.c.length !== 2 || h.dbl) throw E('You can only double on your first two cards.'); h.dbl = true; h.c.push(s.deck[s.i++]); h.done = true; return bjNext(s, [s.bet, 'double']); }
    if (a.type === 'split') {
      if (s.split || s.hands.length !== 1 || h.c.length !== 2 || bjVal(h.c[0]) !== bjVal(h.c[1])) throw E('You can only split your first two cards when they have the same value, once per round.');
      const aces = h.c[0].v === 1; s.split = true;
      s.hands = [{ c: [h.c[0], s.deck[s.i++]], dbl: false, done: aces }, { c: [h.c[1], s.deck[s.i++]], dbl: false, done: aces }]; s.cur = 0;
      return bjNext(s, [s.bet, 'split']);
    }
    throw E('Unknown move.');
  },
  expire(s) { return { type: s && s.phase === 'insurance' ? 'noinsure' : 'stand' }; },
  view(s, now, done) {
    bjNorm(s); const cur = Math.min(s.cur, s.hands.length - 1), h = s.hands[cur], live = !done && s.cur < s.hands.length;
    return {
      bet: s.bet, split: s.split, cur: s.cur, hands: s.hands.map((x) => ({ cards: x.c, pt: bjTotal(x.c).t, doubled: x.dbl, done: x.done, out: x.out || null })),
      player: h.c, pt: bjTotal(h.c).t, doubled: h.dbl, // the hand being played (kept for older pages)
      dealer: done ? s.dealer : [s.dealer[0]], dt: done ? bjTotal(s.dealer).t : null, outcome: s.outcome,
      phase: !done && s.phase ? s.phase : null, insCost: s.bet / 2, insurance: s.ins || 0, insOut: s.insOut || null,
      canSurrender: live && !s.phase && !s.split && s.hands.length === 1 && h.c.length === 2 && !h.dbl,
      canDouble: live && !s.phase && h.c.length === 2 && !h.dbl, canSplit: live && !s.phase && !s.split && s.hands.length === 1 && h.c.length === 2 && bjVal(h.c[0]) === bjVal(h.c[1])
    };
  }
};

/* ---------- Mines: 25 tiles. Each safe pick grows the multiplier; cash out any time. Edge 3% (payout is rounded down to 0.01 JBC) ---------- */
const MINES = [1, 3, 5, 10];
function minesMult(k, safe) { let m = 0.97; for (let i = 0; i < safe; i++) m *= (25 - i) / (25 - k - i); return m; }
function minesCash(s, L) { return Math.min(s.bet + s.cap, c2(s.bet * minesMult(s.mines, s.open.length))); }
G.mines = {
  name: 'Mines', edge: '3.00%', stepped: true, ttl: 15 * 60000, minesMult,
  check(input, L) { const bet = betOf(input.bet, L), k = Number(input.mines); if (MINES.indexOf(k) < 0) throw E('Pick how many mines.'); return { bet, maxPayout: bet + L.maxProfit, input: { bet, mines: k, cap: L.maxProfit } }; },
  start(input, rng) { const order = rng.shuffle(Array.from({ length: 25 }, (_, i) => i)); return { state: { bet: input.bet, mines: input.mines, cap: input.cap, bombs: order.slice(0, input.mines), open: [], hit: null } }; },
  act(s, a) {
    if (a.type === 'cash') { if (!s.open.length) throw E('Open at least one tile first.'); s.cashed = true; return { state: s, done: true, payout: minesCash(s) }; }
    if (a.type === 'pick') {
      const t = Number(a.tile); if (!isInt(t) || t < 0 || t > 24 || s.open.indexOf(t) >= 0) throw E('Pick a closed tile.');
      if (s.bombs.indexOf(t) >= 0) { s.hit = t; return { state: s, done: true, payout: 0 }; }
      s.open.push(t);
      if (s.open.length === 25 - s.mines || minesCash(s) >= s.bet + s.cap) { s.cashed = true; return { state: s, done: true, payout: minesCash(s) }; } // board cleared or win limit reached
      return { state: s };
    }
    throw E('Unknown move.');
  },
  expire(s) { return s.open.length ? { type: 'cash' } : { type: 'pick', tile: 0 }; },
  view(s, now, done) { const nx = Math.min(s.bet + s.cap, c2(s.bet * minesMult(s.mines, s.open.length + 1))); return { bet: s.bet, mines: s.mines, open: s.open, hit: s.hit, cash: s.open.length ? minesCash(s) : 0, next: nx, bombs: done ? s.bombs : null, cashed: !!s.cashed }; }
};

/* ---------- Crash: multiplier climbs until it crashes. P(reaching m) = 97% / m. Cash out before the crash. Edge 3% ---------- */
const CRASH_K = 8000; // multiplier = e^(ms / 8000): 2x after 5.5s, 10x after 18s
const crashAt = (ms) => Math.exp(Math.max(0, ms) / CRASH_K);
function crashPay(s, m) { return Math.min(s.bet + s.cap, s.bet * Math.floor(m * 100 + 1e-7) / 100); } // bet x the multiplier shown, to 0.01
const cent = (x) => Math.round(x * 100) / 100;
G.crash = {
  name: 'Crash', edge: '3.00%', stepped: true, ttl: 0, CRASH_K,
  check(input, L) { const bet = betOf(input.bet, L); return { bet, maxPayout: bet + L.maxProfit, input: { bet, cap: L.maxProfit } }; },
  start(input, rng, now) {
    const u = rng.int(1000000) / 1000000, raw = 0.97 / (1 - u), point = raw < 1 ? 1 : Math.floor(raw * 100) / 100; // 3% of rounds crash instantly at 1.00
    const s = { bet: input.bet, cap: input.cap, point, t0: now, top: (input.bet + input.cap) / input.bet, cashedAt: null };
    if (point <= 1) { s.crashed = true; return { state: s, done: true, payout: 0 }; }
    return { state: s };
  },
  act(s, a, now) {
    const m = crashAt(now - s.t0);
    if (m >= s.top && s.point >= s.top) { s.cashedAt = s.top; return { state: s, done: true, payout: s.bet + s.cap }; } // reached the win limit: paid automatically
    if (m >= s.point) { s.crashed = true; return { state: s, done: true, payout: 0 }; }
    if (a.type === 'cash') { s.cashedAt = Math.floor(m * 100) / 100; return { state: s, done: true, payout: cent(crashPay(s, m)) }; }
    if (a.type === 'tick') return { state: s };
    throw E('Unknown move.');
  },
  expire(s, now) { const m = crashAt(now - s.t0); return m >= s.point || m >= s.top ? { type: 'tick' } : null; },
  view(s, now, done) { return { bet: s.bet, elapsed: now - s.t0, k: CRASH_K, top: s.top, cashedAt: s.cashedAt, crashed: !!s.crashed, point: done ? s.point : null }; }
};

// The first three-reel Slots was retired on 2026-11-24 in favour of Lockdown. It stays in the list so old bets keep their name
// in histories and stats, but it takes no new bets.
G.slots.name = 'Slots (retired)'; G.slots.retired = true; G.slots.check = () => { throw E('The old Slots has been retired. Try Lockdown.'); };

module.exports = { G, E, baccarat, bjTotal, slotPay, REELS, PAYS, PAYS2, PLINKO, PLINKOS, PUMP, pumpMult, LD, SCRATCH, KENO, WHEELS, TOWER, towerMult, sbWin, SB, DICE, MINES, minesMult, crashAt };
