'use strict';
// Laser Fence: everyone runs at once on one grid and leaves a fence behind. Touch a fence or the wall and you are out. Last runner alive takes the round.
const W = 56, H = 34, TICK = 105, GOAL = 3, KEY = 12; // KEY: every 12th tick carries the whole fence so a late or lagging screen can redraw
const DIRS = { u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0] }, OPP = { u: 'd', d: 'u', l: 'r', r: 'l' };
function startRound(room) {
  const g = room.g, ps = room.active(); g.round++; g.grid = new Uint8Array(W * H); g.tick = 0; g.winner = null;
  g.bikes = ps.map((p, i) => {
    const a = (i / ps.length) * Math.PI * 2 + g.round, x = Math.round(W / 2 + Math.cos(a) * W * 0.36), y = Math.round(H / 2 + Math.sin(a) * H * 0.36);
    const dir = Math.abs(Math.cos(a)) * W > Math.abs(Math.sin(a)) * H ? (Math.cos(a) > 0 ? 'l' : 'r') : (Math.sin(a) > 0 ? 'u' : 'd'); // start facing the middle
    g.grid[y * W + x] = i + 1; return { id: p.id, n: i, x, y, dir, next: dir, alive: true, trail: [y * W + x] };
  });
  g.stage = 'count'; room.hideTimer = false; room.timerSet(3000, () => { g.stage = 'run'; room.hideTimer = true; room.timerSet(TICK, () => step(room)); room.sync(); }); room.sync();
}
function step(room) {
  const g = room.g; if (g.stage !== 'run') return; g.tick++;
  const moves = [], want = {};
  g.bikes.forEach((b) => { if (!b.alive) return; if (b.next !== OPP[b.dir]) b.dir = b.next; const d = DIRS[b.dir], x = b.x + d[0], y = b.y + d[1]; moves.push([b, x, y]); want[x + ',' + y] = (want[x + ',' + y] || 0) + 1; });
  moves.forEach((m) => { const x = m[1], y = m[2]; if (x < 0 || y < 0 || x >= W || y >= H || g.grid[y * W + x] || want[x + ',' + y] > 1) m[0].alive = false; }); // wall, a fence, or two runners into the same square
  moves.forEach((m) => { const b = m[0]; if (!b.alive) return; b.x = m[1]; b.y = m[2]; g.grid[b.y * W + b.x] = b.n + 1; b.trail.push(b.y * W + b.x); });
  const al = g.bikes.filter((b) => b.alive);
  if (al.length <= (g.bikes.length > 1 ? 1 : 0)) {
    g.stage = 'res'; g.winner = al[0] ? al[0].id : null; const w = al[0] && room.P(al[0].id); if (w) w.score++;
    const top = Math.max.apply(null, room.active().map((p) => p.score)); room.hideTimer = false;
    room.timerSet(3000, () => (top >= GOAL ? room.finish() : startRound(room))); return room.sync();
  }
  room.timerSet(TICK, () => step(room)); room.sync();
}
module.exports = {
  name: 'Laser Fence', tag: 'Real time arena', min: 2, max: 8,
  how: 'Everyone runs the yard at once and leaves a laser fence behind them. Steer with the arrow keys, WASD or by swiping. Touch a fence or the wall and you are out. The last runner alive takes the round, and the first to three rounds wins.',
  start(room) { room.g.round = 0; startRound(room); },
  act(room, p, a) { const g = room.g; if (a.type !== 'turn' || !DIRS[a.dir] || !g.bikes) return; const b = g.bikes.find((x) => x.id === p.id); if (b && b.alive && (g.stage === 'run' || g.stage === 'count')) b.next = a.dir; },
  view(room) {
    const g = room.g, full = g.stage !== 'run' || g.tick % KEY === 0;
    return { stage: g.stage, round: g.round, goal: GOAL, W, H, tick: g.tick, winner: g.winner, bikes: g.bikes.map((b) => ({ id: b.id, n: b.n, x: b.x, y: b.y, dir: b.dir, alive: b.alive })), trails: full ? g.bikes.map((b) => b.trail) : null };
  },
  W, H, TICK
};
