'use strict';
const BEATS = { rock: 'scissors', scissors: 'paper', paper: 'rock' };
function round(room) { const g = room.g; g.r++; g.picks = {}; g.stage = 'pick'; room.timerSet(10000, () => resolve(room)); room.sync(); }
function resolve(room) {
  const g = room.g; if (g.stage !== 'pick') return;
  const thrown = g.alive.filter((id) => g.picks[id]), kinds = Array.from(new Set(thrown.map((id) => g.picks[id])));
  let out = [], note = '';
  if (!thrown.length) note = 'Nobody threw anything. Go again.';
  else {
    const noShow = g.alive.filter((id) => !g.picks[id]);
    if (kinds.length === 2) { const win = BEATS[kinds[0]] === kinds[1] ? kinds[0] : kinds[1]; out = thrown.filter((id) => g.picks[id] !== win).concat(noShow); note = win + ' wins'; }
    else { out = noShow; note = kinds.length === 1 ? 'Everyone threw ' + kinds[0] + '. Go again.' : 'All three were thrown. Nobody goes out.'; }
  }
  g.alive = g.alive.filter((id) => out.indexOf(id) < 0);
  g.alive.forEach((id) => { const p = room.P(id); if (p) p.score++; });
  g.last = { picks: g.picks, out, note }; g.stage = 'rev';
  room.timerSet(4500, () => { if (g.alive.length <= 1 || g.r >= 25) room.finish(g.alive); else round(room); });
  room.sync();
}
module.exports = {
  name: 'Showdown', tag: 'Rock paper scissors', min: 2, max: 10,
  how: 'Rock paper scissors for the whole room at once. Everyone throws at the same time. If exactly two kinds are thrown, the losing kind is knocked out. If all three or only one kind shows up, nobody goes out. Last one standing wins.',
  start(room) { const g = room.g; g.alive = room.active().map((p) => p.id); g.r = 0; g.last = null; round(room); },
  act(room, p, a) { const g = room.g; if (a.type !== 'throw' || g.stage !== 'pick' || g.alive.indexOf(p.id) < 0 || !BEATS[a.k]) return; g.picks[p.id] = a.k; if (g.alive.every((id) => g.picks[id] || !(room.P(id) || {}).connected)) resolve(room); else room.sync(); },
  view(room, id) { const g = room.g; return { stage: g.stage, r: g.r, alive: g.alive, my: g.picks[id] || null, picked: Object.keys(g.picks), last: g.stage === 'rev' ? g.last : null }; }
};
