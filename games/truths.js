'use strict';
const { shuffle } = require('../lib/room');
const clean = (t, n) => String(t || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, n);
function begin(room) {
  const g = room.g; if (g.stage !== 'write') return;
  g.queue = shuffle(Object.keys(g.sub)); g.qi = -1;
  if (!g.queue.length) return room.finish([]);
  next(room);
}
function next(room) {
  const g = room.g; g.qi++;
  if (g.qi >= g.queue.length) { g.stage = 'done'; return room.finish(); }
  g.cur = g.queue[g.qi]; g.votes = {}; g.stage = 'guess'; room.timerSet(60000, () => reveal(room)); room.sync();
}
function reveal(room) {
  const g = room.g; if (g.stage !== 'guess') return;
  const lie = g.sub[g.cur].lie; let fooled = 0;
  Object.keys(g.votes).forEach((id) => { const p = room.P(id); if (g.votes[id] === lie) { if (p) p.score++; } else fooled++; });
  const c = room.P(g.cur); if (c) c.score += fooled;
  g.stage = 'rev'; room.timerSet(9000, () => next(room)); room.sync();
}
module.exports = {
  name: 'Two Truths and a Lie', tag: 'How well do you know them', min: 3, max: 10,
  how: 'Everyone writes two true things about themselves and one lie. Then each player goes in the hot seat: grill them on Discord and vote for the one you think is the lie. A point for spotting the lie, and the hot seat scores for everyone they fool.',
  start(room) { const g = room.g; g.stage = 'write'; g.sub = {}; g.votes = {}; g.queue = []; g.qi = -1; g.cur = null; room.timerSet(150000, () => begin(room)); },
  act(room, p, a) {
    const g = room.g;
    if (a.type === 'submit' && g.stage === 'write') {
      const s = Array.isArray(a.s) ? a.s.slice(0, 3).map((x) => clean(x, 90)) : [], lie = Math.floor(+a.lie);
      if (s.length !== 3 || s.some((x) => !x) || !(lie >= 0 && lie <= 2)) return room.to(p.id, { k: 'toast', m: 'Fill in all three and mark which one is the lie.' });
      g.sub[p.id] = { s, lie }; if (room.live().every((x) => g.sub[x.id])) begin(room); else room.sync();
    } else if (a.type === 'vote' && g.stage === 'guess' && p.id !== g.cur) {
      const i = Math.floor(+a.i); if (!(i >= 0 && i <= 2)) return;
      g.votes[p.id] = i; if (room.live().every((x) => x.id === g.cur || g.votes[x.id] !== undefined)) reveal(room); else room.sync();
    }
  },
  view(room, id) {
    const g = room.g, on = g.stage === 'guess' || g.stage === 'rev', rev = g.stage === 'rev';
    return { stage: g.stage, submitted: Object.keys(g.sub), mine: g.sub[id] || null, cur: on ? g.cur : null, qi: g.qi, nq: g.queue.length, s: on ? g.sub[g.cur].s : null,
      my: g.votes[id] === undefined ? null : g.votes[id], voted: Object.keys(g.votes), lie: rev ? g.sub[g.cur].lie : null, votes: rev ? g.votes : null };
  }
};
