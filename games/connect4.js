'use strict';
const { shuffle } = require('../lib/room');
const R = 6, C = 7;
function wins(b, r, c) {
  const v = b[r][c];
  for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
    const cells = [[r, c]];
    for (const s of [1, -1]) { let y = r + dr * s, x = c + dc * s; while (y >= 0 && y < R && x >= 0 && x < C && b[y][x] === v) { cells.push([y, x]); y += dr * s; x += dc * s; } }
    if (cells.length >= 4) return cells;
  }
  return null;
}
function drop(room, c) {
  const g = room.g; if (g.stage !== 'play' || !(c >= 0 && c < C) || g.b[0][c]) return false;
  let r = R - 1; while (g.b[r][c]) r--;
  g.b[r][c] = g.cur + 1; g.last = [r, c];
  const w = wins(g.b, r, c), full = g.b[0].every((x) => x);
  if (w || full) {
    g.stage = 'over'; g.win = w; g.winner = w ? g.pl[g.cur] : null;
    if (w) { const p = room.P(g.winner); if (p) p.score = 1; }
    room.timerSet(4000, () => room.finish(g.winner ? [g.winner] : [])); room.sync(); return true;
  }
  g.cur ^= 1; room.timerSet(30000, () => auto(room)); room.sync(); return true;
}
function auto(room) { const g = room.g, open = []; for (let c = 0; c < C; c++) if (!g.b[0][c]) open.push(c); drop(room, open[Math.floor(Math.random() * open.length)]); }
module.exports = {
  name: 'Four in a Row', tag: 'Head to head', min: 2, max: 2,
  how: 'Two players take turns dropping discs into a seven column grid. First to line up four in a row wins, across, down or diagonally. You get 30 seconds a move.',
  start(room) { const g = room.g; g.pl = shuffle(room.active().map((p) => p.id)).slice(0, 2); g.b = Array.from({ length: R }, () => Array(C).fill(0)); g.cur = 0; g.stage = 'play'; g.win = null; g.last = null; room.timerSet(30000, () => auto(room)); },
  act(room, p, a) { const g = room.g; if (a.type === 'drop' && p.id === g.pl[g.cur]) drop(room, Math.floor(+a.c)); },
  view(room) { const g = room.g; return { b: g.b, pl: g.pl, cur: g.stage === 'play' ? g.pl[g.cur] : null, win: g.win, winner: g.winner || null, last: g.last, stage: g.stage }; }
};
