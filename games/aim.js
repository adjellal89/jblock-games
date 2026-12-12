'use strict';
function soon(room) { const g = room.g; g.stage = 'wait'; g.t = null; room.hideTimer = true; room.timerSet(600 + Math.random() * 1500, () => spawn(room)); room.sync(); }
function spawn(room) {
  const g = room.g; g.i++; g.t = { id: g.i, x: 0.06 + Math.random() * 0.88, y: 0.1 + Math.random() * 0.8, big: Math.random() < 0.3 ? 0 : 1 }; g.stage = 'go'; room.hideTimer = false;
  room.timerSet(3500, () => { g.last = { by: null }; after(room); }); room.sync();
}
function after(room) { const g = room.g; if (g.i >= g.n) return room.finish(); soon(room); }
module.exports = {
  name: 'Aim Duel', tag: 'First to click', min: 2, max: 10,
  how: 'Targets pop up one at a time, in the same spot for everyone. The first player to click each one takes the point. Twenty targets. Small ones are worth the same, they are just harder to hit.',
  start(room) { const g = room.g; g.n = 20; g.i = 0; g.last = null; soon(room); },
  act(room, p, a) { const g = room.g; if (a.type !== 'hit' || g.stage !== 'go' || !g.t || +a.id !== g.t.id) return; p.score++; g.last = { by: p.id }; after(room); },
  view(room) { const g = room.g; return { stage: g.stage, i: g.i, n: g.n, t: g.stage === 'go' ? g.t : null, last: g.last }; }
};
