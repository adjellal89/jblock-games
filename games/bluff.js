'use strict';
const { shuffle } = require('../lib/room');
const clean = (t, n) => String(t || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, n);
const norm = (s) => String(s).toLowerCase().replace(/^(a|an|the)\s+/, '').replace(/[^a-z0-9]/g, '');
const Q = [
  ['The dot over a lowercase i or j is called a ___.', 'tittle'], ['A group of flamingos is called a ___.', 'flamboyance'], ['In Switzerland it is against the law to own just one ___.', 'guinea pig'],
  ['The national animal of Scotland is the ___.', 'unicorn'], ['A baby puffin is called a ___.', 'puffling'], ['The plastic tip on the end of a shoelace is called an ___.', 'aglet'],
  ['Before alarm clocks, workers in Britain paid a ___ to tap on their window each morning.', 'knocker-upper'], ['The man who designed the Pringles can had his ashes buried in ___.', 'a Pringles can'], ['Bubble wrap was first invented to be sold as ___.', 'wallpaper'],
  ['The height of a horse is measured in ___.', 'hands'], ['A group of owls is called a ___.', 'parliament'], ['The smell of rain falling on dry ground is called ___.', 'petrichor'],
  ['The technical name for the # symbol is the ___.', 'octothorpe'], ['The first thing ever sold on eBay was a broken ___.', 'laser pointer'], ['In 1932 the Australian army lost a "war" against ___.', 'emus'],
  ['The tiny pocket inside the front pocket of jeans was made to hold a ___.', 'pocket watch'], ['An octopus has ___ hearts.', 'three'], ['The oldest known written recipe is for ___.', 'beer'],
  ['The smooth patch of skin between your eyebrows is called the ___.', 'glabella'], ['The first cultivated carrots were not orange. They were ___.', 'purple'], ['Because of heat, the Eiffel Tower can be about 15 cm taller in ___.', 'summer'],
  ['On Venus, a single day lasts longer than a ___.', 'year'], ['To a botanist a banana is a berry, but a ___ is not.', 'strawberry'], ['A group of crows is called a ___.', 'murder']
];
function next(room) {
  const g = room.g;
  if (g.i + 1 >= g.qs.length) return room.finish();
  g.i++;
  g.fakes = {}; g.picks = {}; g.opts = null; g.gain = {}; g.stage = 'write'; room.timerSet(60000, () => toPick(room)); room.sync();
}
function toPick(room) {
  const g = room.g; if (g.stage !== 'write') return;
  const by = {}; Object.keys(g.fakes).forEach((id) => { const k = norm(g.fakes[id]); (by[k] = by[k] || { text: g.fakes[id], by: [] }).by.push(id); });
  g.opts = shuffle(Object.values(by).concat([{ text: g.qs[g.i][1], by: [], real: true }]));
  g.stage = 'pick'; room.timerSet(35000, () => reveal(room)); room.sync();
}
function reveal(room) {
  const g = room.g; if (g.stage !== 'pick') return;
  const add = (id, n) => { const p = room.P(id); if (p) { p.score += n; g.gain[id] = (g.gain[id] || 0) + n; } };
  Object.keys(g.picks).forEach((id) => { const o = g.opts[g.picks[id]]; if (o.real) add(id, 100); else o.by.forEach((a) => add(a, 50)); });
  g.stage = 'rev'; room.timerSet(11000, () => next(room)); room.sync();
}
module.exports = {
  name: 'Bluff', tag: 'Fool your friends', min: 3, max: 10,
  how: 'A strange but true fact appears with a blank. Everyone writes a fake answer that sounds real. Then all the fakes go up next to the truth and you pick which one you believe. 100 points for finding the truth, 50 for every friend who falls for your lie. Six rounds.',
  start(room) { room.g.qs = shuffle(Q).slice(0, 6); room.g.i = -1; next(room); },
  act(room, p, a) {
    const g = room.g;
    if (a.type === 'answer' && g.stage === 'write') {
      const t = clean(a.text, 40); if (!t) return;
      if (norm(t) === norm(g.qs[g.i][1])) return room.to(p.id, { k: 'toast', m: 'That is the real answer or too close to it. Write a different lie.' });
      g.fakes[p.id] = t; if (room.live().every((x) => g.fakes[x.id])) toPick(room); else room.sync();
    } else if (a.type === 'pick' && g.stage === 'pick') {
      const i = Math.floor(+a.i), o = g.opts[i]; if (!o || o.by.indexOf(p.id) >= 0) return;
      g.picks[p.id] = i; if (room.live().every((x) => g.picks[x.id] !== undefined)) reveal(room); else room.sync();
    }
  },
  view(room, id) {
    const g = room.g, rev = g.stage === 'rev';
    return { stage: g.stage, i: g.i, n: g.qs.length, q: g.qs[g.i][0], mine: g.fakes[id] || null, answered: Object.keys(g.fakes), picked: Object.keys(g.picks), my: g.picks[id] === undefined ? null : g.picks[id],
      opts: g.opts ? g.opts.map((o, i) => ({ text: o.text, own: o.by.indexOf(id) >= 0, real: rev ? !!o.real : null, by: rev ? o.by : null, who: rev ? Object.keys(g.picks).filter((k) => g.picks[k] === i) : null })) : null, gain: rev ? g.gain : null };
  }
};
