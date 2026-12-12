'use strict';
const { shuffle } = require('../lib/room');
const clean = (t, n) => String(t || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, n);
const Q = [
  'The worst possible thing to say right after winning a 1v5', 'A terrible name for a Counter-Strike team', 'The real reason the warden is always angry', 'What the guards actually talk about in the armory',
  'The worst excuse for missing an easy shot', 'A rejected name for a new CS map', 'What your teammate is really doing when they say "one sec"', 'The worst thing to hear from your dentist',
  'A bad slogan for a prison', 'The least intimidating gamer tag', 'What aliens would think is the weirdest thing about gamers', 'The worst last request ever',
  'A terrible thing to name your dog', 'The worst superpower', 'What is really inside the vents', 'A bad time to unmute',
  'The worst advice for a first date', 'A sign your internet is about to go out', 'The secret ingredient in the cafeteria food', 'A rejected energy drink flavour',
  'The worst thing to say to a cop who pulled you over', 'What the AFK player is actually doing', 'A terrible theme for a birthday party', 'The worst thing to find in your fridge',
  'A bad name for a gym', 'What your keyboard would say if it could talk', 'The most useless item in any video game', 'A rule that would instantly ruin jailbreak',
  'The worst possible phone notification sound', 'What the last player alive is thinking', 'A terrible way to start a wedding speech', 'The real reason the server crashed'
];
function next(room) {
  const g = room.g; g.i++;
  if (g.i >= g.qs.length) return room.finish();
  g.ans = {}; g.votes = {}; g.order = []; g.tally = null; g.stage = 'write'; room.timerSet(75000, () => toVote(room)); room.sync();
}
function toVote(room) {
  const g = room.g; if (g.stage !== 'write') return;
  g.order = shuffle(Object.keys(g.ans));
  if (g.order.length < 2) return reveal(room, true);
  g.stage = 'vote'; room.timerSet(40000, () => reveal(room)); room.sync();
}
function reveal(room, force) {
  const g = room.g; if (g.stage !== 'vote' && !force) return;
  g.tally = {}; Object.values(g.votes).forEach((t) => { g.tally[t] = (g.tally[t] || 0) + 1; });
  Object.keys(g.tally).forEach((id) => { const p = room.P(id); if (p) p.score += 100 * g.tally[id]; });
  g.stage = 'rev'; room.timerSet(10000, () => next(room)); room.sync();
}
module.exports = {
  name: 'Punchline', tag: 'Funniest answer wins', min: 3, max: 10,
  how: 'Everyone gets the same prompt and writes the funniest answer they can. Then the answers go up with no names and everybody votes for their favourite. Every vote is worth 100 points. Six prompts.',
  start(room) { room.g.qs = shuffle(Q).slice(0, 6); room.g.i = -1; next(room); },
  act(room, p, a) {
    const g = room.g;
    if (a.type === 'answer' && g.stage === 'write') { const t = clean(a.text, 90); if (!t) return; g.ans[p.id] = t; if (room.live().every((x) => g.ans[x.id])) toVote(room); else room.sync(); }
    else if (a.type === 'vote' && g.stage === 'vote') { const t = g.order[Math.floor(+a.i)]; if (!t || t === p.id) return; g.votes[p.id] = t; if (room.live().every((x) => g.votes[x.id])) reveal(room); else room.sync(); }
  },
  view(room, id) {
    const g = room.g, rev = g.stage === 'rev';
    return { stage: g.stage, i: g.i, n: g.qs.length, q: g.qs[g.i], mine: g.ans[id] || null, answered: Object.keys(g.ans), voted: Object.keys(g.votes), my: g.votes[id] ? g.order.indexOf(g.votes[id]) : null,
      list: g.stage === 'write' ? null : g.order.map((x) => ({ text: g.ans[x], own: x === id, by: rev ? x : null, n: rev ? (g.tally[x] || 0) : null })) };
  }
};
