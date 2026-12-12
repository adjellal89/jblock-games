'use strict';
const { shuffle } = require('../lib/room');
const PROMPTS = [
  'rage quit after one bad round', 'blame lag for everything', 'show up 40 minutes late to game night', 'fall asleep in voice chat', 'spend real money on a skin and regret it',
  'get banned from their own server', 'accidentally team kill and say it was on purpose', 'carry the whole team and never mention it', 'carry the whole team and never shut up about it', 'forget to unmute and talk for five minutes',
  'eat loudly with an open mic', 'survive a zombie apocalypse', 'die first in a horror movie', 'become a millionaire by accident', 'get lost with the GPS on',
  'win a fight against a goose', 'lose a fight against a goose', 'cry at a kids movie', 'adopt six dogs at once', 'start a cult without meaning to',
  'reply to a text three days later', 'laugh at the wrong moment', 'talk their way out of a speeding ticket', 'go viral for something embarrassing', 'sleep through an earthquake',
  'bring up their rank in a normal conversation', 'say "one more game" at 3am', 'be the snitch in real life', 'become warden and abuse it', 'get free killed and write an essay about it',
  'show up to a wedding in a tracksuit', 'order the same food every single time', 'forget their own birthday', 'argue with a referee from the couch', 'google something mid argument and still be wrong',
  'trip on a flat floor', 'make friends with a stranger in a queue', 'hold a grudge for ten years', 'give great advice and never follow it', 'be secretly good at karaoke',
  'join a random Discord and become a mod in a week', 'have 200 unread messages', 'buy a gym membership and go twice', 'break a controller', 'win the lottery and tell nobody',
  'clutch a 1v5 and miss the recording', 'whisper strats and then do the opposite', 'run it down mid with a knife', 'peek the same angle four times', 'have the messiest desktop',
  'start a business from a joke', 'end up on the news', 'befriend the final boss', 'read the terms and conditions', 'still be online when everyone else has gone to bed'
];
function next(room) {
  const g = room.g; g.i++;
  if (g.i >= g.qs.length) return room.finish();
  g.votes = {}; g.res = null; g.stage = 'vote';
  room.timerSet(30000, () => reveal(room)); room.sync();
}
function reveal(room) {
  const g = room.g; if (g.stage !== 'vote') return;
  const tally = {}; Object.keys(g.votes).forEach((v) => { tally[g.votes[v]] = (tally[g.votes[v]] || 0) + 1; });
  const max = Math.max.apply(null, Object.values(tally).concat([0]));
  const top = Object.keys(tally).filter((k) => tally[k] === max && max > 0);
  Object.keys(g.votes).forEach((v) => { if (top.indexOf(g.votes[v]) >= 0) { const p = room.P(v); if (p) p.score++; } });
  g.res = { tally, top, votes: g.votes }; g.stage = 'reveal';
  room.timerSet(8000, () => next(room)); room.sync();
}
module.exports = {
  name: 'The Lineup', tag: 'Who is most likely to', min: 3, max: 10,
  how: 'A "who is most likely to" prompt appears. Everyone secretly votes for a player. Then the votes are shown and the roasting starts. You score a point when you vote with the majority. Ten prompts per game.',
  start(room) { const g = room.g; g.qs = shuffle(PROMPTS).slice(0, 10); g.i = -1; next(room); },
  act(room, p, a) {
    const g = room.g;
    if (a.type !== 'vote' || g.stage !== 'vote') return;
    const t = room.P(a.id); if (!t || t.spec) return;
    g.votes[p.id] = t.id;
    if (room.live().every((x) => g.votes[x.id])) reveal(room); else room.sync();
  },
  view(room, id) { const g = room.g; return { stage: g.stage, i: g.i, n: g.qs.length, q: g.qs[g.i], voted: Object.keys(g.votes), my: g.votes[id] || null, res: g.stage === 'reveal' ? g.res : null }; }
};
