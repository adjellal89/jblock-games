// "First correct answer takes the point" games (Quick Math, Scramble) share this.
'use strict';
module.exports = function race(cfg) {
  function next(room) {
    const g = room.g;
    if (g.i >= cfg.rounds) return room.finish();
    g.i++; const q = cfg.make(g); g.show = q.show; g.ans = q.answer; g.lock = {}; g.last = null; g.stage = 'q';
    room.timerSet(cfg.ms, () => done(room, null)); room.sync();
  }
  function done(room, by) {
    const g = room.g; if (g.stage !== 'q') return;
    g.last = { by, ans: g.ans }; g.stage = 'rev'; room.timerSet(2600, () => next(room)); room.sync();
  }
  return {
    name: cfg.name, tag: cfg.tag, min: cfg.min || 2, max: 10, how: cfg.how,
    start(room) { const g = room.g; g.i = 0; g.kind = cfg.kind; if (cfg.init) cfg.init(g); next(room); },
    act(room, p, a) {
      const g = room.g; if (a.type !== 'guess' || g.stage !== 'q') return;
      const now = Date.now(); if (g.lock[p.id] > now) return;
      if (cfg.norm(a.text) === cfg.norm(g.ans)) { p.score++; return done(room, p.id); }
      g.lock[p.id] = now + 1200; room.to(p.id, { k: 'wrong' });
    },
    view(room) { const g = room.g; return { stage: g.stage, i: g.i, n: cfg.rounds, show: g.show, kind: g.kind, last: g.stage === 'rev' ? g.last : null }; }
  };
};
