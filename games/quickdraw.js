'use strict';
function next(room) {
  const g = room.g; g.r++;
  if (g.r > g.n) return room.finish();
  g.stage = 'wait'; g.times = {}; g.foul = {}; g.res = null;
  room.hideTimer = true; // never show how long until the draw
  room.timerSet(2200 + Math.random() * 4800, () => fire(room)); room.sync();
}
function fire(room) { const g = room.g; g.stage = 'fire'; g.t0 = Date.now(); room.hideTimer = false; room.timerSet(3000, () => results(room)); room.sync(); }
function results(room) {
  const g = room.g; if (g.stage !== 'fire') return;
  const rank = Object.keys(g.times).sort((a, b) => g.times[a] - g.times[b]);
  [3, 2, 1].forEach((pts, i) => { const p = room.P(rank[i]); if (p) p.score += pts; });
  g.res = { times: g.times, foul: g.foul, rank }; g.stage = 'res';
  room.timerSet(5000, () => next(room)); room.sync();
}
module.exports = {
  name: 'Quickdraw', tag: 'Reflexes', min: 2, max: 10,
  how: 'Hands off. When the screen flips to FIRE, click or hit space as fast as you can. Fastest three score 3, 2 and 1. Shoot early and you are out for that round. Seven rounds.',
  start(room) { room.g.r = 0; room.g.n = 7; next(room); },
  act(room, p, a) {
    const g = room.g; if (a.type !== 'shot') return;
    if (g.stage === 'wait') { if (!g.foul[p.id]) { g.foul[p.id] = 1; room.sync(); } return; }
    if (g.stage !== 'fire' || g.times[p.id] || g.foul[p.id]) return;
    const srv = Date.now() - g.t0, ms = Number(a.ms);
    g.times[p.id] = Math.max(60, Math.round(ms > 0 && ms < srv ? ms : srv)); // trust the client clock only when it is faster than the network
    if (room.live().every((x) => g.times[x.id] || g.foul[x.id])) results(room); else room.sync();
  },
  view(room, id) { const g = room.g; return { stage: g.stage, r: g.r, n: g.n, shot: !!g.times[id], foul: !!g.foul[id], fouls: Object.keys(g.foul), res: g.res }; }
};
