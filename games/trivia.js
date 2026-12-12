'use strict';
const https = require('https');
const { shuffle } = require('../lib/room');
const Q_MS = 15000;
const BANK = [
  ['Gaming', 'Which company makes the Counter-Strike series?', 'Valve', ['Riot Games', 'Ubisoft', 'Activision']],
  ['Gaming', 'In Counter-Strike, how many players are on each team in a standard competitive match?', '5', ['4', '6', '8']],
  ['Gaming', 'What is the best selling video game of all time?', 'Minecraft', ['Tetris', 'Grand Theft Auto V', 'Wii Sports']],
  ['Gaming', 'Which game engine does Counter-Strike: Source run on?', 'Source', ['Unreal Engine', 'GoldSrc', 'Unity']],
  ['Gaming', 'What colour is the ghost Blinky in Pac-Man?', 'Red', ['Pink', 'Orange', 'Cyan']],
  ['Science', 'What is the chemical symbol for gold?', 'Au', ['Ag', 'Go', 'Gd']],
  ['Science', 'How many bones are in the adult human body?', '206', ['186', '226', '256']],
  ['Science', 'Which planet has the most moons?', 'Saturn', ['Jupiter', 'Uranus', 'Neptune']],
  ['Science', 'What gas do plants absorb from the air?', 'Carbon dioxide', ['Oxygen', 'Nitrogen', 'Hydrogen']],
  ['Geography', 'What is the capital of Australia?', 'Canberra', ['Sydney', 'Melbourne', 'Perth']],
  ['Geography', 'Which country has the most time zones?', 'France', ['Russia', 'United States', 'China']],
  ['Geography', 'What is the smallest country in the world?', 'Vatican City', ['Monaco', 'San Marino', 'Malta']],
  ['Geography', 'Which river flows through Cairo?', 'The Nile', ['The Tigris', 'The Congo', 'The Jordan']],
  ['History', 'In which year did the Berlin Wall fall?', '1989', ['1985', '1991', '1979']],
  ['History', 'Who was the first person to walk on the Moon?', 'Neil Armstrong', ['Buzz Aldrin', 'Yuri Gagarin', 'Michael Collins']],
  ['History', 'Which ancient wonder stood in Alexandria?', 'The Lighthouse', ['The Colossus', 'The Hanging Gardens', 'The Mausoleum']],
  ['Movies', 'Which film features the line "Why so serious?"', 'The Dark Knight', ['Joker', 'Batman Begins', 'Suicide Squad']],
  ['Movies', 'What is the name of the prison in The Shawshank Redemption?', 'Shawshank State Penitentiary', ['Alcatraz', 'Fox River', 'Cold Mountain']],
  ['Music', 'How many strings does a standard guitar have?', '6', ['4', '5', '7']],
  ['Sports', 'How long is a marathon, to the nearest kilometre?', '42', ['26', '36', '50']],
  ['Tech', 'What does "HTTP" stand for?', 'HyperText Transfer Protocol', ['High Transfer Text Protocol', 'Hyperlink Text Transport Process', 'Host Transfer Text Protocol']],
  ['Tech', 'Who created the Linux kernel?', 'Linus Torvalds', ['Bill Gates', 'Steve Wozniak', 'Dennis Ritchie']],
  ['Food', 'Which country is the origin of the croissant?', 'Austria', ['France', 'Italy', 'Belgium']],
  ['Animals', 'What is a group of crows called?', 'A murder', ['A pack', 'A parliament', 'A gang']]
];
const d64 = (s) => Buffer.from(String(s), 'base64').toString('utf8');
function fetchOnline(n) {
  return new Promise((resolve) => {
    const req = https.get('https://opentdb.com/api.php?amount=' + n + '&type=multiple&encode=base64', { timeout: 4000 }, (res) => {
      let d = ''; res.on('data', (c) => { d += c; });
      res.on('end', () => { try { const j = JSON.parse(d); if (j.response_code !== 0 || j.results.length < n) return resolve(null);
        resolve(j.results.map((r) => ({ cat: d64(r.category).replace(/^Entertainment: |^Science: /, ''), text: d64(r.question), right: d64(r.correct_answer), wrong: r.incorrect_answers.map(d64) }))); } catch (e) { resolve(null); } });
    });
    req.on('timeout', () => { req.destroy(); resolve(null); }); req.on('error', () => resolve(null));
  });
}
function build(q) { const opts = shuffle([q.right].concat(q.wrong)); return { cat: q.cat, text: q.text, opts, k: opts.indexOf(q.right) }; }
function next(room) {
  const g = room.g; g.i++;
  if (g.i >= g.qs.length) { g.stage = 'done'; return room.finish(); }
  g.ans = {}; g.stage = 'q'; g.t0 = Date.now();
  room.timerSet(Q_MS, () => reveal(room)); room.sync();
}
function reveal(room) {
  const g = room.g; if (g.stage !== 'q') return;
  const q = g.qs[g.i]; g.gain = {};
  Object.keys(g.ans).forEach((id) => { const a = g.ans[id], p = room.P(id); if (p && a.k === q.k) { g.gain[id] = 100 + Math.round(50 * (1 - Math.min(1, a.ms / Q_MS))); p.score += g.gain[id]; } });
  g.stage = 'rev'; room.timerSet(5000, () => next(room)); room.sync();
}
module.exports = {
  name: 'Lockdown Trivia', tag: 'Quiz', min: 1, max: 10,
  how: 'Ten multiple choice questions. You get 15 seconds each. A right answer is worth 100 points, plus up to 50 more for speed. Highest score wins.',
  start(room) {
    const g = room.g; g.stage = 'load'; g.i = -1; g.qs = []; g.ans = {};
    fetchOnline(10).then((qs) => {
      if (room.phase !== 'play' || room.g !== g) return;
      g.qs = (qs || shuffle(BANK).slice(0, 10).map((b) => ({ cat: b[0], text: b[1], right: b[2], wrong: b[3] }))).map(build);
      next(room);
    });
  },
  act(room, p, a) {
    const g = room.g; if (a.type !== 'ans' || g.stage !== 'q' || g.ans[p.id]) return;
    const k = Math.floor(+a.k); if (!(k >= 0 && k <= 3)) return;
    g.ans[p.id] = { k, ms: Date.now() - g.t0 };
    if (room.live().every((x) => g.ans[x.id])) reveal(room); else room.sync();
  },
  view(room, id) {
    const g = room.g, q = g.qs[g.i], rev = g.stage === 'rev' && !!q;
    return { stage: g.stage, i: g.i, n: g.qs.length, q: q ? { cat: q.cat, text: q.text, opts: q.opts } : null, my: g.ans[id] ? g.ans[id].k : null, answered: Object.keys(g.ans),
      right: rev ? q.k : null, picks: rev ? Object.fromEntries(Object.keys(g.ans).map((k) => [k, g.ans[k].k])) : null, gain: rev ? g.gain : null };
  }
};
