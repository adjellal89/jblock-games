'use strict';
const { shuffle } = require('../lib/room');
const DRAW_MS = 80000;
const WORDS = ('pizza,guitar,rocket,snowman,spider,castle,robot,banana,volcano,pirate,ghost,rainbow,camera,dragon,umbrella,skateboard,lighthouse,cactus,penguin,helicopter,' +
  'mushroom,treasure,dinosaur,octopus,headphones,tornado,giraffe,toilet,vampire,mermaid,hamburger,scissors,submarine,trophy,zombie,wizard,anchor,balloon,bridge,candle,' +
  'crown,diamond,elephant,flamingo,grenade,hammer,igloo,jellyfish,kangaroo,ladder,magnet,ninja,owl,parachute,queen,snail,telescope,unicorn,violin,waterfall,' +
  'handcuffs,prison,knife,bomb,helmet,flashlight,key,fence,tower,medal,keyboard,mouse,monitor,chicken,money,sunglasses,pineapple,campfire,tent,shark,' +
  'windmill,bathtub,cowboy,alien,astronaut,bee,cheese,donut,eyeball,fireworks,glasses,hotdog,island,jail,kite,lightning,moon,nose,popcorn,train').split(',');
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
function mask(g) { return g.word.split('').map((c, i) => (c === ' ' ? ' ' : g.shown[i] ? c : '_')).join(''); }
function next(room) {
  const g = room.g; clearTimeout(g.hintT); g.ti++;
  if (g.ti >= g.turns.length) return room.finish();
  g.drawer = g.turns[g.ti];
  if (!room.P(g.drawer) || !room.P(g.drawer).connected) return next(room);
  g.choices = []; while (g.choices.length < 3) { const w = g.pool.pop() || WORDS[Math.floor(Math.random() * WORDS.length)]; if (g.choices.indexOf(w) < 0) g.choices.push(w); }
  g.word = null; g.strokes = []; g.got = {}; g.feed = []; g.gain = {}; g.stage = 'pick';
  room.event({ k: 'clear' });
  room.timerSet(15000, () => begin(room, g.choices[0])); room.sync();
}
function begin(room, w) {
  const g = room.g; if (g.stage !== 'pick') return;
  g.word = w; g.shown = {}; g.stage = 'draw'; g.t0 = Date.now();
  g.hintT = setTimeout(() => { if (g.stage !== 'draw') return; g.shown[Math.floor(Math.random() * g.word.length)] = 1; room.sync(); }, DRAW_MS / 2);
  room.timerSet(DRAW_MS, () => endTurn(room)); room.sync();
}
function endTurn(room) { const g = room.g; if (g.stage !== 'draw') return; clearTimeout(g.hintT); g.stage = 'rev'; room.timerSet(6000, () => next(room)); room.sync(); }
module.exports = {
  name: 'Sketchy', tag: 'Draw and guess', min: 2, max: 10,
  how: 'One player picks a word and draws it. Everyone else types guesses. Guess faster for more points, and the artist scores for every player who gets it. Everyone takes a turn drawing.',
  start(room) {
    const g = room.g, ids = shuffle(room.active().map((p) => p.id));
    g.turns = ids.length <= 3 ? ids.concat(ids) : ids; g.ti = -1; g.pool = shuffle(WORDS); g.strokes = []; g.got = {}; g.feed = [];
    next(room);
  },
  act(room, p, a) {
    const g = room.g, drawer = p.id === g.drawer;
    if (a.type === 'pick' && drawer && g.stage === 'pick') return begin(room, g.choices[Math.floor(+a.i)] || g.choices[0]);
    if (a.type === 'needStrokes') return room.to(p.id, { k: 'strokes', all: g.strokes || [] });
    if (g.stage !== 'draw') return;
    if (a.type === 'stroke' && drawer) {
      const pts = a.pts;
      if (!Array.isArray(pts) || pts.length < 2 || pts.length > 400 || pts.length % 2 || !pts.every((n) => typeof n === 'number' && n >= -50 && n <= 1050)) return;
      const s = { pts: pts.map(Math.round), c: Math.max(0, Math.min(7, Math.floor(+a.c) || 0)), w: Math.max(0, Math.min(2, Math.floor(+a.w) || 0)) };
      if (g.strokes.length < 4000) g.strokes.push(s);
      return room.event({ k: 'stroke', s }, p.id);
    }
    if (a.type === 'clear' && drawer) { g.strokes = []; return room.event({ k: 'clear' }); }
    if (a.type === 'guess' && !drawer && !g.got[p.id]) {
      const t = String(a.text || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40); if (!t) return;
      if (norm(t) === norm(g.word)) {
        const rank = Object.keys(g.got).length; g.got[p.id] = 1;
        const left = Math.max(0, 1 - (Date.now() - g.t0) / DRAW_MS), pts = Math.max(30, 100 - 15 * rank) + Math.round(50 * left);
        p.score += pts; g.gain[p.id] = pts;
        const d = room.P(g.drawer); if (d) { d.score += 25; g.gain[g.drawer] = (g.gain[g.drawer] || 0) + 25; }
        g.feed.push({ id: p.id, ok: 1 });
        if (room.live().every((x) => x.id === g.drawer || g.got[x.id])) return endTurn(room);
      } else g.feed.push({ id: p.id, text: t });
      if (g.feed.length > 40) g.feed.shift();
      room.sync();
    }
  },
  leave(room, p) { const g = room.g; if (p.id === g.drawer && (g.stage === 'pick' || g.stage === 'draw')) { clearTimeout(g.hintT); g.stage = 'rev'; if (!g.word) g.word = g.choices[0]; room.timerSet(3000, () => next(room)); } },
  destroy(room) { if (room.g) clearTimeout(room.g.hintT); },
  view(room, id) {
    const g = room.g, drawer = id === g.drawer, knows = drawer || g.stage === 'rev' || g.got[id];
    return { stage: g.stage, drawer: g.drawer, ti: g.ti, nt: g.turns.length, choices: drawer && g.stage === 'pick' ? g.choices : null,
      word: g.word && knows ? g.word : null, mask: g.word ? mask(g) : '', got: Object.keys(g.got), feed: g.feed, gain: g.stage === 'rev' ? g.gain : null };
  }
};
