'use strict';
// Contraband: hot potato. A cell search is coming at a time nobody knows; whoever holds the contraband when it hits goes to solitary.
const { pick } = require('../lib/room');
const alive = (room) => room.active().filter((p) => room.g.in[p.id]);
function round(room) {
  const g = room.g, al = alive(room);
  if (al.length <= 1) return room.finish(al.map((p) => p.id));
  const live = al.filter((p) => p.connected);
  g.r++; g.holder = pick(live.length ? live : al).id; g.from = null; g.lock = Date.now() + 1200; g.passes = 0; g.bust = null; g.stage = 'pass';
  room.hideTimer = true; room.timerSet(7000 + Math.random() * 15000, () => search(room)); room.sync();
}
function search(room) {
  const g = room.g; if (g.stage !== 'pass') return;
  g.in[g.holder] = false; g.bust = g.holder; g.stage = 'bust';
  alive(room).forEach((p) => { p.score++; });
  room.hideTimer = true; room.timerSet(3400, () => round(room)); room.sync();
}
module.exports = {
  name: 'Contraband', tag: 'Hot potato', min: 3, max: 10,
  how: 'One inmate is holding the contraband and a cell search is coming. Nobody knows when. Pass it to someone else before the guards walk in, but you cannot hand it straight back to whoever gave it to you. Caught holding it and you go to solitary. Last one free wins.',
  start(room) { const g = room.g; g.r = 0; g.in = {}; room.active().forEach((p) => { g.in[p.id] = true; }); round(room); },
  act(room, p, a) {
    const g = room.g; if (a.type !== 'pass' || g.stage !== 'pass' || g.holder !== p.id || Date.now() < g.lock) return;
    const to = room.P(a.to); if (!to || to.id === p.id || !g.in[to.id]) return;
    if (to.id === g.from && alive(room).length > 2) return; // no handing it straight back while there is anyone else to give it to
    g.from = p.id; g.holder = to.id; g.lock = Date.now() + 650; g.passes++; room.sync();
  },
  leave(room, p) {
    const g = room.g; if (!g.in || !g.in[p.id]) return; g.in[p.id] = false;
    const al = alive(room); if (al.length <= 1) return room.finish(al.map((x) => x.id));
    if (g.stage === 'pass' && g.holder === p.id) { g.holder = pick(al).id; g.from = null; g.lock = Date.now() + 650; }
  },
  view(room) { const g = room.g; return { stage: g.stage, r: g.r, holder: g.holder, from: g.from, lockMs: Math.max(0, g.lock - Date.now()), passes: g.passes, inn: Object.keys(g.in).filter((k) => g.in[k]), bust: g.bust }; }
};
