'use strict';
const { shuffle } = require('../lib/room');
function next(room) {
  const g = room.g;
  if (g.r >= g.n) return room.finish();
  g.r++; const ids = shuffle(room.live().map((p) => p.id)); g.pairs = []; g.solo = null;
  while (ids.length >= 2) g.pairs.push([ids.pop(), ids.pop()]);
  if (ids.length) g.solo = ids[0];
  g.picks = {}; g.res = null; g.stage = 'pick'; room.timerSet(40000, () => reveal(room)); room.sync();
}
function reveal(room) {
  const g = room.g; if (g.stage !== 'pick') return;
  const gain = {}, add = (id, n) => { const p = room.P(id); if (p) p.score += n; gain[id] = n; };
  g.pairs.forEach(([a, b]) => {
    const ra = g.picks[a] === 'rat', rb = g.picks[b] === 'rat';
    if (!ra && !rb) { add(a, 3); add(b, 3); } else if (ra && rb) { add(a, 1); add(b, 1); } else { add(a, ra ? 5 : 0); add(b, rb ? 5 : 0); }
  });
  if (g.solo) add(g.solo, 2);
  g.res = { picks: g.picks, gain }; g.stage = 'rev'; room.timerSet(9000, () => next(room)); room.sync();
}
module.exports = {
  name: 'Rat or Loyal', tag: 'Trust nobody', min: 2, max: 10,
  how: 'Each round you are paired with another inmate. Secretly choose to stay loyal or rat them out. Both loyal: 3 points each. Both rat: 1 each. One rats: the rat takes 5 and the loyal one gets nothing. Make promises on Discord. Break them. Six rounds, new partner each time.',
  start(room) { room.g.r = 0; room.g.n = 6; next(room); },
  act(room, p, a) {
    const g = room.g; if (a.type !== 'pick' || g.stage !== 'pick' || (a.k !== 'rat' && a.k !== 'loyal')) return;
    if (!g.pairs.some((x) => x.indexOf(p.id) >= 0)) return;
    g.picks[p.id] = a.k;
    if (g.pairs.every((x) => x.every((id) => g.picks[id] || !(room.P(id) || {}).connected))) reveal(room); else room.sync();
  },
  view(room, id) { const g = room.g; return { stage: g.stage, r: g.r, n: g.n, pairs: g.pairs, solo: g.solo, my: g.picks[id] || null, picked: Object.keys(g.picks), res: g.stage === 'rev' ? g.res : null }; }
};
