'use strict';
const R = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
module.exports = require('../lib/race')({
  name: 'Quick Math', tag: 'First answer wins', kind: 'math', rounds: 15, ms: 15000,
  how: 'A sum pops up. The first player to type the right answer and hit enter takes the point. A wrong answer locks you out for a second. Fifteen questions, and they get harder.',
  norm: (s) => String(s).replace(/[^0-9-]/g, ''),
  make(g) {
    const lvl = g.i; let a, b, t, ans;
    const kind = lvl <= 4 ? R(0, 1) : R(0, 3);
    if (kind === 0) { a = R(12, 60 + lvl * 6); b = R(8, 50 + lvl * 5); t = a + ' + ' + b; ans = a + b; }
    else if (kind === 1) { a = R(30, 90 + lvl * 6); b = R(5, 29); t = a + ' - ' + b; ans = a - b; }
    else if (kind === 2) { a = R(3, 12); b = R(3, 9 + Math.floor(lvl / 3)); t = a + ' x ' + b; ans = a * b; }
    else { a = R(2, 9); b = R(2, 9); const c = R(2, 20); t = a + ' x ' + b + ' + ' + c; ans = a * b + c; }
    return { show: t, answer: String(ans) };
  }
});
