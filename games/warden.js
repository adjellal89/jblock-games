'use strict';
// Warden Says: obey an order only when it starts with "Warden says". One wrong move and you are in the hole. Last inmate standing wins.
const { pick } = require('../lib/room');
const CMDS = ['jump', 'crouch', 'left', 'right'], MAX_ROUNDS = 40;
const alive = (room) => room.active().filter((p) => room.g.in[p.id]);
function next(room) {
  const g = room.g, al = alive(room);
  if (al.length <= 1 || g.r >= MAX_ROUNDS) return room.finish(al.length ? al.map((p) => p.id) : g.lastOut); // everyone left fell in the same round: they share it
  g.r++; g.stage = 'ready'; g.order = null; g.need = null; g.resp = {}; g.res = null;
  room.hideTimer = true; room.timerSet(1200 + Math.random() * 1500, () => order(room)); room.sync();
}
function order(room) {
  const g = room.g, x = Math.random();
  g.order = x < 0.56 ? { says: true, cmd: pick(CMDS) } : x < 0.87 ? { says: false, cmd: pick(CMDS) } : { says: true, cmd: 'freeze' };
  g.need = g.order.says && g.order.cmd !== 'freeze' ? g.order.cmd : null; // null: the right answer is to do nothing
  g.stage = 'order'; g.win = Math.max(950, 2400 - g.r * 100);
  room.hideTimer = false; room.timerSet(g.win, () => judge(room)); room.sync();
}
function judge(room) {
  const g = room.g; if (g.stage !== 'order') return;
  const out = [];
  alive(room).forEach((p) => { const a = g.resp[p.id] || null; if (g.need ? a === g.need : a === null) p.score++; else { g.in[p.id] = false; out.push(p.id); } });
  g.res = { out, resp: g.resp, need: g.need }; g.lastOut = out; g.stage = 'res';
  room.hideTimer = true; room.timerSet(2600, () => next(room)); room.sync();
}
module.exports = {
  name: 'Warden Says', tag: 'Follow orders', min: 2, max: 10,
  how: 'The warden barks orders. Obey only when the order starts with "Warden says". Move on a plain order, move the wrong way, or move when the warden says freeze, and you go to the hole. The orders come faster every round. Last inmate standing wins.',
  start(room) { const g = room.g; g.r = 0; g.in = {}; g.lastOut = []; room.active().forEach((p) => { g.in[p.id] = true; }); next(room); },
  act(room, p, a) {
    const g = room.g; if (a.type !== 'do' || g.stage !== 'order' || !g.in[p.id] || g.resp[p.id] || CMDS.indexOf(a.cmd) < 0) return;
    g.resp[p.id] = a.cmd; // the first move counts, there is no taking it back
    if (g.need && alive(room).filter((x) => x.connected).every((x) => g.resp[x.id])) judge(room); else room.sync();
  },
  leave(room, p) { if (room.g.in) room.g.in[p.id] = false; },
  view(room, id) { const g = room.g; return { stage: g.stage, r: g.r, order: g.stage === 'ready' ? null : g.order, win: g.win || 0, mine: g.resp ? g.resp[id] || null : null, me: !!g.in[id], inn: Object.keys(g.in).filter((k) => g.in[k]), res: g.res }; }
};
