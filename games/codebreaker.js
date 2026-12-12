'use strict';
const LEN = 4, MAXG = 10, MS = 150000;
function score(code, guess) {
  let exact = 0, near = 0; const c = [], g = [];
  for (let i = 0; i < LEN; i++) { if (code[i] === guess[i]) exact++; else { c.push(code[i]); g.push(guess[i]); } }
  g.forEach((x) => { const j = c.indexOf(x); if (j >= 0) { near++; c.splice(j, 1); } });
  return { exact, near };
}
function next(room) {
  const g = room.g;
  if (g.r >= g.n) return room.finish();
  g.r++; g.code = Array.from({ length: LEN }, () => 1 + Math.floor(Math.random() * 6)); g.tries = {}; g.solved = {}; g.stage = 'play'; g.t0 = Date.now();
  room.timerSet(MS, () => end(room)); room.sync();
}
function end(room) { const g = room.g; if (g.stage !== 'play') return; g.stage = 'rev'; room.timerSet(7000, () => next(room)); room.sync(); }
module.exports = {
  name: 'Codebreaker', tag: 'Crack the lock', min: 1, max: 10,
  how: 'Everyone races to crack the same four digit lock, using digits 1 to 6. After each guess you learn how many digits are right and in the right spot, and how many are right but in the wrong spot. Fewer guesses and less time means more points. You get ten guesses. Two locks.',
  start(room) { room.g.r = 0; room.g.n = 2; next(room); },
  act(room, p, a) {
    const g = room.g; if (a.type !== 'try' || g.stage !== 'play' || g.solved[p.id]) return;
    const guess = Array.isArray(a.d) ? a.d.map((x) => Math.floor(+x)) : [];
    if (guess.length !== LEN || guess.some((x) => !(x >= 1 && x <= 6))) return;
    const t = g.tries[p.id] || (g.tries[p.id] = []); if (t.length >= MAXG) return;
    const s = score(g.code, guess); t.push({ d: guess, e: s.exact, n: s.near });
    if (s.exact === LEN) { g.solved[p.id] = t.length; p.score += Math.max(20, 110 - 10 * t.length) + Math.round(40 * Math.max(0, 1 - (Date.now() - g.t0) / MS)); }
    if (room.live().every((x) => g.solved[x.id] || (g.tries[x.id] || []).length >= MAXG)) return end(room);
    room.sync();
  },
  view(room, id) {
    const g = room.g, counts = {}; Object.keys(g.tries).forEach((k) => { counts[k] = g.tries[k].length; });
    return { stage: g.stage, r: g.r, n: g.n, mine: g.tries[id] || [], counts, solved: g.solved, max: MAXG, code: g.stage === 'rev' ? g.code : null };
  }
};
