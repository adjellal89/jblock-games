/* JBlock Casino client. The server decides every outcome; this file only draws it. */
(function () {
  'use strict';
  var HERE = location.pathname.replace(/[^/]*$/, ''), HUB = HERE.replace(/casino\/$/, '');
  var app = document.getElementById('app'), S = null, cur = 'roulette', bet = 1, busy = false, hist = [], R = {}, timers = [];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(id) { return document.getElementById(id); }
  function toast(m) { var t = $('toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(function () { t.style.display = 'none'; }, 4000); }
  function put(id, html) { var el = typeof id === 'string' ? $(id) : id; if (el && el.__h !== html) { el.__h = html; el.innerHTML = html; } }
  function later(ms, fn) { var h = setTimeout(fn, ms); timers.push(h); return h; }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; }
  function get(p) { return fetch(HERE + 'api/' + p, { credentials: 'same-origin' }).then(function (r) { if (r.status === 401) { location.href = HUB + 'auth/login?next=casino/'; throw 0; } return r.json(); }); }
  function post(p, body) {
    return fetch(HERE + 'api/' + p, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-JB-Casino': '1' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) { var e = new Error(j.error || 'Request failed'); e.shown = true; throw e; } return j; }); });
  }
  // A failed request never leaves the page guessing: show the reason, then ask the server where things really stand.
  function fail(e) {
    busy = false; if (e === 0) return;                       // on the way to the sign-in page
    var known = e && e.shown, m = e && e.message;
    toast(known && m ? m : 'Could not reach the casino. Checking where things stand.'); draw();
    if (!known || /open round/i.test(m || '')) resync();
  }
  var STEPPED = ['blackjack', 'mines', 'crash', 'tower', 'pump'], quietUntil = 0;
  function liveRound() { for (var i = 0; i < STEPPED.length; i++) { var r = UI[STEPPED[i]].r; if (r && !r.done) return r; } return null; }
  function resync() { return load(true).catch(function () {}); }
  // Every action on a running round names the round, so the server can answer with how it ended if it is already over.
  function act(u, action) { var tick = action.type === 'tick', wait = tick ? 0 : Math.max(0, 140 - (performance.now() - lastPlay)); return new Promise(function (ok) { setTimeout(ok, wait); }).then(function () { if (!tick) lastPlay = performance.now(); return post('act', { id: u.r && u.r.id, action: action }); }).then(function (j) { if (j.late) toast('That round had already been finished for you. Here is how it ended.'); return j; }); }
  function F(n) { n = Math.round(n * 100) / 100; return n % 1 ? n.toFixed(2) : String(n); } // 1.5 -> "1.50", 2 -> "2"
  function setBal(n) { S.balance = n; put('bal', F(n) + ' JBC'); }
  function refreshHist() { get('history').then(function (h) { hist = h; put('hist', h.length ? h.map(function (r) { var net = r.payout - r.bet; return '<div class="hrow"><span>' + esc(nameOf(r.game)) + ' #' + r.id + '</span><span>bet ' + F(r.bet) + '</span><span class="' + (net > 0 ? 'w' : net < 0 ? 'l' : '') + '">' + (net > 0 ? '+' : '') + F(net) + '</span></div>'; }).join('') : '<span class="mute">No bets yet.</span>'); }).catch(function () {}); }
  function nameOf(id) { var g = (S.games || []).filter(function (x) { return x.id === id; })[0]; return g ? g.name : id; }
  var SU = { S: '♠', H: '♥', D: '♦', C: '♣' }, RK = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };
  function card(c) { return c ? '<span class="pcard mini' + (c.s === 'H' || c.s === 'D' ? ' red' : '') + '">' + (RK[c.v] || c.v) + '<i>' + SU[c.s] + '</i></span>' : '<span class="pcard mini back"></span>'; }
  var DIE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
  function betRow(extra) {
    var o = '<div class="betrow"><span class="lbl">BET</span>';
    for (var i = 1; i <= S.limits.maxBet; i++) o += '<button class="bb' + (bet === i ? ' on' : '') + '" data-c="bet" data-a="' + i + '"' + (busy ? ' disabled' : '') + '>' + i + '</button>';
    return o + '<span class="lbl">JBC</span>' + (extra || '') + '</div>';
  }
  function result(net, text) { return '<div class="msg ' + (net > 0 ? 'win' : net < 0 ? 'lose' : '') + '">' + text + '</div>'; }
  function outcome(r) { var net = r.payout - r.bet; return net > 0 ? 'You won ' + F(net) + ' JBC' : net === 0 ? 'Push. Your bet comes back' : 'You lost ' + F(-net) + ' JBC'; }
  function play(game, input, then) {
    if (busy) return; busy = true; draw();
    // Bets go out at least 130 ms apart, so quick clicking never trips the server's "slow down" limit.
    var wait = Math.max(0, 140 - (performance.now() - lastPlay));
    setTimeout(function () { lastPlay = performance.now(); Snd.play('bet'); post('play', { game: game, input: input }).then(function (j) { then(j); }).catch(fail); }, wait);
  }
  var lastPlay = 0;
  var dealMs = 0; // ms until the cards on screen have finished being dealt
  function done(j, delay) { later(delay || 0, function () { busy = false; sfx(j.round); setBal(j.balance); refreshHist(); draw(); }); }

  /* ---------- sound: every effect is made in the browser with Web Audio. No audio files. ---------- */
  var Snd = (function () {
    var ctx = null, out = null, on = true, last = {}, nbuf = null;
    try { on = localStorage.getItem('jbCasinoSound') !== '0'; } catch (e) {}
    function wake() {
      if (!on) return false; var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
      if (!ctx) { try { ctx = new AC(); out = ctx.createGain(); out.gain.value = 0.55; out.connect(ctx.destination); } catch (e) { ctx = null; return false; } }
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
      return true;
    }
    function tone(f, t, d, type, vol, f2) {   // pitch, start (s from now), length, wave, loudness, optional end pitch
      var o = ctx.createOscillator(), g = ctx.createGain(), at = ctx.currentTime + t; o.type = type || 'sine'; o.frequency.setValueAtTime(f, at); if (f2) o.frequency.exponentialRampToValueAtTime(f2, at + d);
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, at + d); o.connect(g); g.connect(out); o.start(at); o.stop(at + d + 0.03);
    }
    function hiss(t, d, vol, freq, q) {       // a short burst of filtered noise: card swishes, thuds, bangs
      if (!nbuf) { nbuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); var ch = nbuf.getChannelData(0), i; for (i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1; }
      var n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), at = ctx.currentTime + t; n.buffer = nbuf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q || 1;
      g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + d); n.connect(f); f.connect(g); g.connect(out); n.start(at, Math.random() * 0.5, d + 0.02);
    }
    var up = function (n, step) { return Math.pow(2, Math.min(n || 0, 14) * (step || 2) / 12); };
    var FX = {
      tick: function () { tone(1500, 0, 0.025, 'square', 0.04); },
      chip: function () { tone(1900, 0, 0.05, 'triangle', 0.1); tone(2600, 0.025, 0.07, 'sine', 0.07); },
      bet: function () { tone(240, 0, 0.09, 'triangle', 0.2, 150); hiss(0, 0.05, 0.08, 2500, 0.8); },
      card: function (n) { for (var i = 0; i < (n || 1); i++) hiss(i * 0.14, 0.09, 0.2, 3200, 0.7); },
      drop: function () { tone(700, 0, 0.06, 'sine', 0.1, 420); },
      thud: function () { tone(150, 0, 0.09, 'sine', 0.16, 90); },
      ping: function (m) { var f = 880 * up(Math.min(6, m || 0), 2); tone(f, 0, 0.16, 'triangle', 0.14); tone(f * 2, 0.02, 0.12, 'sine', 0.06); },
      pop: function () { tone(420, 0, 0.06, 'sine', 0.14, 620); },
      hit: function (n) { var f = 660 * up(n, 2); tone(f, 0, 0.2, 'triangle', 0.2); tone(f * 1.5, 0.06, 0.24, 'sine', 0.12); },
      step: function (n) { var f = 440 * up(n, 2); tone(f, 0, 0.12, 'triangle', 0.18); tone(f * 1.26, 0.07, 0.16, 'triangle', 0.14); },
      rise: function (d) { tone(260, 0, Math.max(0.1, d || 0.5), 'sawtooth', 0.05, 1300); },
      launch: function () { tone(180, 0, 0.5, 'sawtooth', 0.07, 700); hiss(0, 0.4, 0.07, 900, 0.6); },
      win: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i * 0.085, 0.22, 'triangle', 0.18); }); },
      big: function () { [523, 659, 784, 1047, 1319, 1568, 2093].forEach(function (f, i) { tone(f, i * 0.08, 0.3, 'triangle', 0.18); tone(f * 2, i * 0.08 + 0.03, 0.2, 'sine', 0.06); }); },
      push: function () { tone(520, 0, 0.12, 'sine', 0.14); tone(520, 0.14, 0.14, 'sine', 0.12); },
      lose: function () { tone(220, 0, 0.16, 'triangle', 0.14, 185); tone(165, 0.13, 0.26, 'triangle', 0.13, 120); },
      pump: function (n) { hiss(0, 0.16, 0.22, 700, 0.6); tone(240 * up(n, 1), 0.03, 0.14, 'sine', 0.12, 300 * up(n, 1)); },
      scratch: function () { hiss(0, 0.07, 0.1, 5200, 1.4); },
      boom: function () { hiss(0, 0.5, 0.5, 220, 0.5); tone(110, 0, 0.45, 'sawtooth', 0.2, 38); }
    };
    function play(name, a) { var now = Date.now(); if (now - (last[name] || 0) < (name === 'tick' ? 22 : name === 'scratch' ? 70 : 45) || !FX[name] || !wake()) return; last[name] = now; try { FX[name](a); } catch (e) {} }
    return { play: play, wake: wake, isOn: function () { return on; },
      toggle: function () { on = !on; try { localStorage.setItem('jbCasinoSound', on ? '1' : '0'); } catch (e) {} if (on) play('chip'); else if (ctx) { try { ctx.suspend(); } catch (e) {} } return on; } };
  })();
  // The sound for how a finished bet came out.
  function sfx(r) { if (!r) return; var net = r.payout - r.bet, v = r.view; if (v && (v.hit !== null && v.hit !== undefined && (r.game === 'mines' || r.game === 'tower') || v.crashed)) return Snd.play('boom'); Snd.play(net > 0 ? (r.payout >= r.bet * 5 ? 'big' : 'win') : net === 0 ? 'push' : 'lose'); }

  /* ---------- games ---------- */
  var UI = {};

  UI.dice = { mult: 2, last: null,
    draw: function () {
      var u = this, L = u.last, chance = 99 / u.mult;
      return '<h1 class="big">Dice</h1><p class="lead">Pick a payout. The bigger it is, the smaller the green zone. Land in the green and you win.</p>' + betRow() +
        '<div class="chips">' + [2, 3, 4, 5, 10, 20].map(function (m) { return '<button class="chip' + (u.mult === m ? ' on' : '') + '" data-c="dm" data-a="' + m + '"' + (busy ? ' disabled' : '') + '>Pays ' + m + 'x <small class="mono" style="opacity:.75">' + (99 / m).toFixed(2) + '%</small></button>'; }).join('') + '</div>' +
        '<div class="dicebar"><div class="zone" style="width:' + chance + '%"></div><div class="pin" id="dpin" style="left:' + (L ? L.roll / 100 : 50) + '%"><b>' + (L ? (L.roll / 100).toFixed(2) : '') + '</b></div></div>' +
        (L && !busy ? result(L.net, L.text) : '<div class="msg"></div>') + '<button class="btn" data-c="go"' + (busy ? ' disabled' : '') + '>Roll for ' + bet + ' JBC to win ' + bet * (u.mult - 1) + '</button>' +
        '<p class="rules">A number from 0.00 to 99.99 is drawn. You win if it is below ' + chance.toFixed(2) + '.</p>';
    },
    on: function (c, a) { if (c === 'dm') this.mult = +a; if (c === 'go') { var u = this; play('dice', { bet: bet, mult: u.mult }, function (j) { u.last = { roll: j.round.out.roll, net: j.round.payout - j.round.bet, text: outcome(j.round) }; draw(); done(j, 1100); }); } }
  };

  UI.coin = { last: null,
    draw: function () {
      var L = this.last;
      return '<h1 class="big">Coin Flip</h1><p class="lead">Call it. Now and then the coin lands on its edge and the house keeps the bet.</p>' + betRow() +
        '<div class="coin' + (busy ? ' flip' : '') + '" id="coin">' + (L && !busy ? (L.side === 'heads' ? 'H' : L.side === 'tails' ? 'T' : 'EDGE') : '?') + '</div>' + (L && !busy ? result(L.net, (L.side === 'edge' ? 'It landed on its edge. ' : 'It is ' + L.side + '. ') + L.text) : '<div class="msg"></div>') +
        '<div class="row"><button class="btn" data-c="flip" data-a="heads"' + (busy ? ' disabled' : '') + '>Heads for ' + bet + '</button><button class="btn" data-c="flip" data-a="tails"' + (busy ? ' disabled' : '') + '>Tails for ' + bet + '</button></div><p class="rules">Pays 1 to 1.</p>';
    },
    on: function (c, a) { if (c === 'flip') { var u = this; play('coin', { bet: bet, side: a }, function (j) { u.last = { side: j.round.out.side, net: j.round.payout - j.round.bet, text: outcome(j.round) }; done(j, 1350); }); } }
  };

  function spotsUI(u, defs, title, lead, rules, game, mid) {
    var total = 0; Object.keys(u.bets).forEach(function (k) { total += u.bets[k]; });
    return '<h1 class="big">' + title + '</h1><p class="lead">' + lead + '</p>' + betRow('<span class="mono mute" style="margin-left:8px">click a spot to add ' + bet + '</span>') +
      '<div class="felt">' + mid + '<div class="row" style="justify-content:center;margin-top:14px">' + defs.map(function (d) { return '<button class="spot' + (u.won && u.won.indexOf(d[0]) >= 0 ? ' won' : '') + '" data-c="spot" data-a="' + d[0] + '"' + (busy ? ' disabled' : '') + '>' + d[1] + '<small>' + d[2] + '</small>' + (u.bets[d[0]] ? '<span class="amt">' + u.bets[d[0]] + '</span>' : '') + '</button>'; }).join('') + '</div></div>' +
      (u.last && !busy ? result(u.last.net, u.last.text) : '<div class="msg"></div>') +
      '<div class="row"><button class="btn" data-c="deal"' + (busy || !total ? ' disabled' : '') + '>' + game + ' for ' + total + ' JBC</button><button class="btn ghost" data-c="clr"' + (busy || !total ? ' disabled' : '') + '>Clear</button></div><p class="rules">' + rules + '</p>';
  }
  function addSpot(u, k) { var total = 0; Object.keys(u.bets).forEach(function (x) { total += u.bets[x]; }); if (total + bet > S.limits.maxBet) return toast('The most you can have on the table is ' + S.limits.maxBet + ' JBC.'); u.bets[k] = (u.bets[k] || 0) + bet; u.won = null; }

  UI.highlow = { bets: {}, last: null, dice: null, won: null,
    draw: function () {
      var d = this.dice, mid = '<div class="bigdice' + (busy ? ' roll' : '') + '">' + (d || [0, 0, 0]).map(function (x) { return '<span class="die">' + (busy || !x ? '?' : DIE[x]) + '</span>'; }).join('') + '</div>' + (d && !busy ? '<div class="center mono">Total ' + (d[0] + d[1] + d[2]) + '</div>' : '');
      return spotsUI(this, [['small', 'Small', '4 to 10, pays 1 to 1'], ['big', 'Big', '11 to 17, pays 1 to 1'], ['odd', 'Odd', 'pays 1 to 1'], ['even', 'Even', 'pays 1 to 1'], ['triple', 'Any triple', 'pays 30 to 1']], 'High Low', 'Three dice. Bet on the total being big or small, odd or even, or go for all three dice matching.', 'This is casino Sic Bo. Big, Small, Odd and Even all lose when the three dice match.', 'Roll', mid);
    },
    on: function (c, a) {
      var u = this; if (c === 'spot') addSpot(u, a); if (c === 'clr') { u.bets = {}; u.won = null; }
      if (c === 'deal') play('highlow', { bets: u.bets }, function (j) { u.dice = j.round.out.dice; var d = u.dice, t = d[0] + d[1] + d[2], trip = d[0] === d[1] && d[1] === d[2]; u.won = Object.keys(u.bets).filter(function (k) { return k === 'triple' ? trip : !trip && (k === 'big' ? t >= 11 : k === 'small' ? t <= 10 : k === 'odd' ? t % 2 === 1 : t % 2 === 0); }); u.last = { net: j.round.payout - j.round.bet, text: outcome(j.round) }; done(j, 1200); });
    }
  };

  UI.baccarat = { bets: {}, last: null, out: null, won: null, rid: 0, dealing: false,
    draw: function () {
      var u = this, o = this.out, show = o && (!busy || this.dealing), K = 'bc' + this.rid;
      var side = function (who, label, h, tot, first) { var won = u.won && u.won[0] === who, tie = u.won && u.won[0] === 'tie'; return '<div class="bside bside--' + who + (won ? ' won' : '') + '"><div class="bplq"><b>' + label + '</b><span class="btot' + (show ? ' cd-wait' : '') + '">' + (show ? tot : '') + '</span>' + (won ? '<i>Wins</i>' : tie ? '<i>Tie</i>' : '') + '</div><div class="hand">' + (show ? h.map(function (c, i) { return Cards.card(c, K + ':' + label.charAt(0) + i, { order: i * 2 + first }); }).join('') : Cards.slot() + Cards.slot()) + '</div></div>'; };
      var mid = '<div class="felt" style="margin-bottom:12px"><div class="shoe">' + Cards.deck() + '</div><div class="bsides">' + side('player', 'Player', o && o.P, o && o.p, 0) + side('banker', 'Banker', o && o.B, o && o.b, 1) + '</div></div>';
      return spotsUI(this, [['player', 'Player', 'pays 1 to 1'], ['tie', 'Tie', 'pays 8 to 1'], ['banker', 'Banker', 'pays 1 to 1']], 'Baccarat', 'Closest to 9 wins. Bet on the Player hand, the Banker hand, or a tie. The cards are drawn by fixed rules, so there is nothing else to decide.', 'No commission (EZ) baccarat, 8 decks. Banker pays 1 to 1 with no fee, except a Banker win with a three card 7 is a push. On a tie, Player and Banker bets are returned.', 'Deal', mid);
    },
    on: function (c, a) {
      var u = this; if (c === 'spot') addSpot(u, a); if (c === 'clr') { u.bets = {}; u.won = null; }
      if (c === 'deal') play('baccarat', { bets: u.bets }, function (j) {
        var out = j.round.out, last = { net: j.round.payout - j.round.bet, text: (out.winner === 'tie' ? 'Tie. ' : out.winner === 'player' ? 'Player wins. ' : (out.dragon ? 'Banker wins with a three card 7: Banker bets push. ' : 'Banker wins. ')) + outcome(j.round) };
        u.out = out; u.rid = j.round.id; u.won = null; u.last = null; u.dealing = true; draw(); // cards come out one at a time, then the result shows
        later(dealMs, function () { u.dealing = false; u.won = [out.winner]; u.last = last; }); done(j, dealMs + 20);
      });
    }
  };

  var SYM = { '7': '<span class="sev">7</span>', B: '<span class="bar">BAR</span>', L: '🔔', C: '🍒', M: '🍋', P: '🍇' };
  UI.slots = { sym: ['7', '7', '7'], stop: 3, last: null,
    draw: function () {
      var u = this, P3 = [['7', 20], ['B', 15], ['L', 10], ['C', 8], ['M', 6], ['P', 5]], P2 = [['7', 5], ['B', 4], ['L', 3], ['C', 2], ['M', 2], ['P', 2]];
      return '<h1 class="big">Slots</h1><p class="lead">Three reels, one line. Match from the left to win.</p>' + betRow() +
        '<div class="reels">' + [0, 1, 2].map(function (i) { return '<div class="reel' + (busy && u.stop <= i ? ' spin' : '') + '" id="reel' + i + '">' + SYM[u.sym[i]] + '</div>'; }).join('') + '</div>' +
        (u.last && !busy ? result(u.last.net, u.last.text) : '<div class="msg"></div>') + '<button class="btn" data-c="spin"' + (busy ? ' disabled' : '') + '>Spin for ' + bet + ' JBC</button>' +
        '<div class="rules"><div class="paytable">' + P3.map(function (p) { return '<div><span>' + SYM[p[0]] + ' x3</span><b>' + p[1] + 'x</b></div>'; }).join('') + P2.map(function (p) { return '<div><span>' + SYM[p[0]] + ' x2 from the left</span><b>' + p[1] + 'x</b></div>'; }).join('') + '<div><span>' + SYM.C + ' on reel 1</span><b>1x</b></div></div></div>';
    },
    on: function (c) {
      var u = this; if (c !== 'spin') return;
      u.stop = 0; play('slots', { bet: bet }, function (j) {
        var s = j.round.out.symbols, spinT = setInterval(function () { for (var i = u.stop; i < 3; i++) { var el = $('reel' + i); if (el) el.innerHTML = SYM['7BLCMP'.charAt(Math.floor(Math.random() * 6))]; } }, 70); timers.push(spinT);
        [0, 1, 2].forEach(function (i) { later(700 + i * 450, function () { u.sym[i] = s[i]; u.stop = i + 1; draw(); }); });
        u.last = { net: j.round.payout - j.round.bet, text: (j.round.out.mult ? j.round.out.mult + 'x. ' : '') + outcome(j.round) };
        later(1700, function () { clearInterval(spinT); }); done(j, 1750);
      });
    }
  };

  // Plinko does not lock the page while a ball falls: every click (or a held button) sends another ball.
  // The balance shown only counts a ball's prize once that ball has landed.
  UI.plinko = { risk: 'medium', balls: [], wait: 0, due: 0, sent: 0, raf: 0, lastLand: 0, flash: {}, last: null, run: { n: 0, net: 0 },
    tables: { easy: [3, 2, 1.4, 1.2, 1.1, 1, 0.6, 1, 1.1, 1.2, 1.4, 2, 3], medium: [10, 5, 3, 1.5, 1.1, 0.8, 0.5, 0.8, 1.1, 1.5, 3, 5, 10], hard: [20, 7, 4, 2.5, 1.1, 0.5, 0.3, 0.5, 1.1, 2.5, 4, 7, 20] },
    info: { easy: 'Easy: most balls pay close to your bet. The edges pay 3x and the middle gives 0.6x back.', medium: 'Medium: the edges pay 10x. The three middle slots give back less than you bet.', hard: 'Hard: the edges pay 20x, but the three middle slots give back half your bet or less, and most balls land there.' },
    idle: function () { return !this.balls.length && !this.wait; },
    show: function () { put('bal', F(Math.max(0, S.balance - this.due - this.wait)) + ' JBC'); },
    msg: function () {
      var L = this.last, r = this.run; if (!L) return '<div class="msg" id="plMsg"></div>';
      return '<div class="msg ' + (L.net > 0 ? 'win' : L.net < 0 ? 'lose' : '') + '" id="plMsg">' + L.mult + 'x. ' + L.text + (r.n > 1 ? ' <small class="mono" style="opacity:.8;font-size:.5em;white-space:nowrap">' + r.n + ' balls, ' + (r.net > 0.004 ? 'up ' + F(r.net) : r.net < -0.004 ? 'down ' + F(-r.net) : 'even') + '</small>' : '') + '</div>';
    },
    draw: function () {
      var u = this, lock = !u.idle();
      return '<h1 class="big">Plinko</h1><p class="lead">Pick a risk and drop. Each ball bounces left or right off twelve rows of pegs and pays whatever slot it lands in. Click as fast as you like, or hold the button to keep them coming.</p>' + betRow() +
        '<div class="chips">' + ['easy', 'medium', 'hard'].map(function (k) { return '<button class="chip' + (u.risk === k ? ' on' : '') + '" data-c="risk" data-a="' + k + '"' + (lock ? ' disabled' : '') + '>' + k.charAt(0).toUpperCase() + k.slice(1) + ' <small class="mono" style="opacity:.75">up to ' + u.tables[k][0] + 'x</small></button>'; }).join('') + '</div>' +
        '<canvas id="plCv" width="720" height="470"></canvas>' + u.msg() + '<button class="btn" data-c="drop" style="touch-action:manipulation;user-select:none;-webkit-user-select:none">Drop a ball for ' + bet + ' JBC</button><p class="rules">' + u.info[u.risk] + (lock ? ' You can change the risk once the board is clear.' : '') + '</p>';
    },
    after: function () { this.paint(); if (!this.idle()) this.show(); },
    leave: function () { holdStop(); if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; this.balls = []; this.due = 0; setBal(S.balance); },
    paint: function () {
      var cv = $('plCv'); if (!cv) return; var x = cv.getContext('2d'), W = 720, rows = 12, top = 30, dy = 30, dx = 44, u = this, now = performance.now(), tb = u.tables[u.risk], i, r;
      x.clearRect(0, 0, W, 470); x.fillStyle = '#5a5d6b';
      for (r = 0; r < rows; r++) for (i = 0; i <= r + 1; i++) { x.beginPath(); x.arc(W / 2 + (i - (r + 1) / 2) * dx, top + (r + 1) * dy, 4, 0, 7); x.fill(); }
      var by = top + (rows + 1) * dy + 14; x.textAlign = 'center';
      for (i = 0; i <= rows; i++) { var bx = W / 2 + (i - rows / 2) * dx, m = tb[i], hit = u.flash[i] && now - u.flash[i] < 450; x.fillStyle = hit ? '#f2c14e' : m >= 5 ? '#c41a1a' : m >= 2 ? '#eb6423' : m >= 1 ? '#3a3f55' : '#1b1b22'; x.fillRect(bx - 19, by, 38, 34); x.fillStyle = hit ? '#111' : '#fff'; x.font = (String(m).length > 2 ? 15 : 18) + 'px "Bebas Neue",Impact,sans-serif'; x.fillText(m + 'x', bx, by + 23); }
      x.strokeStyle = '#0d0d10'; x.lineWidth = 2;
      u.balls.forEach(function (b) {
        var step = Math.min(rows, (now - b.t0) / 150), k = Math.floor(step), f = step - k, pos = 0, j; for (j = 0; j < k; j++) pos += b.path[j];
        var px = W / 2 + (pos - k / 2) * dx, py = top + k * dy;
        if (k < rows) { px += (b.path[k] ? 0.5 : -0.5) * dx * f; py += dy * f - Math.sin(f * Math.PI) * 9; } else py = by - 9;
        x.fillStyle = '#fff'; x.beginPath(); x.arc(px, py, 9, 0, 7); x.fill(); x.stroke();
      });
    },
    land: function (b, now) {
      var u = this, net = Math.round((b.pay - b.bet) * 100) / 100, m;
      u.due = Math.max(0, Math.round((u.due - b.pay) * 100) / 100); u.flash[b.bin] = now; u.lastLand = now; u.run.n++; u.run.net += net;
      u.last = { mult: b.mult, net: net, text: net > 0 ? 'You won ' + F(net) + ' JBC' : net === 0 ? 'Your bet comes back' : 'You lost ' + F(-net) + ' JBC' };
      m = $('plMsg'); if (m) m.outerHTML = u.msg(); u.show(); quietUntil = now + 4000; Snd.play(b.mult >= 5 ? 'win' : net > 0 ? 'ping' : 'thud', b.mult);
    },
    settle: function () { this.due = 0; this.wait = 0; setBal(S.balance); refreshHist(); if (cur === 'plinko') draw(); },
    loop: function () {
      var u = this; if (u.raf) return;
      u.raf = requestAnimationFrame(function f() {
        u.raf = 0; if (cur !== 'plinko') return; var now = performance.now();
        u.balls = u.balls.filter(function (b) { if ((now - b.t0) / 150 < 12.4) return true; u.land(b, now); return false; });
        u.paint(); if (u.balls.length || now - u.lastLand < 450) u.raf = requestAnimationFrame(f); else if (u.idle()) u.settle();
      });
    },
    drop: function () {
      var u = this, now = performance.now(), b = bet, risk = u.risk;
      if (!S || now - u.sent < 150) return;
      if (S.balance - u.due - u.wait < b) { holdStop(); return toast('Not enough JBC for another ball.'); }
      if (u.idle() && now - u.lastLand > 2500) u.run = { n: 0, net: 0 };
      u.sent = now; u.wait += b; quietUntil = now + 6000; u.show(); Snd.play('drop');
      post('play', { game: 'plinko', input: { bet: b, risk: risk } }).then(function (j) {
        u.wait -= b; S.balance = j.balance;
        if (cur !== 'plinko') { if (u.idle()) { setBal(j.balance); refreshHist(); } return; }
        var o = j.round.out; u.due = Math.round((u.due + j.round.payout) * 100) / 100;
        u.balls.push({ path: o.path, bin: o.bin, mult: o.mult, pay: j.round.payout, bet: j.round.bet, t0: performance.now() }); u.show(); u.loop();
      }).catch(function (e) {
        u.wait -= b; if (e === 0) return;
        var known = e && e.shown, m = known && e.message;
        if (!(m && /Slow down/.test(m))) { holdStop(); toast(m || 'Could not reach the casino. Checking where things stand.'); }   // a ball sent a touch too soon is just skipped
        if (cur !== 'plinko') return;
        u.show(); if (u.idle() && !u.raf) { u.settle(); if (!known) resync(); }
      });
    },
    on: function (c, a) { if (c === 'risk' && this.idle() && this.tables[a]) { if (this.risk !== a) { this.run = { n: 0, net: 0 }; this.last = null; } this.risk = a; } else if (c === 'drop') this.drop(); }
  };

  function stepped(u, j) {
    var v = j.round.view || {}; u.r = j.round; busy = false; draw();
    if (!j.round.done) { setBal(j.balance); if (j.round.game === 'blackjack') Snd.play('card', 2); else if (j.round.game === 'pump') Snd.play('pump', v.pumps); else Snd.play('step', (v.open || v.path || []).length); }
    else { if (j.round.game === 'blackjack') Snd.play('card', 1); quietUntil = performance.now() + dealMs + 400; later(dealMs, function () { sfx(j.round); setBal(j.balance); refreshHist(); }); }
  }
  UI.blackjack = { r: null,
    draw: function () {
      var r = this.r, v = r && r.view, o = '<h1 class="big">Blackjack</h1><p class="lead">Get closer to 21 than the dealer without going over.</p>';
      if (!r || r.done) o += betRow();
      var K = r ? 'bj' + r.id : '', dk = function (c, i) { return Cards.card(c, K + ':d' + i, { order: i < 2 ? i * 2 + 1 : 4 + i }); }, pk = function (h) { return function (c, i) { var moved = v.split && h === 1 && i === 0; return Cards.card(c, K + ':p' + (moved ? '0:1' : h + ':' + i) + ':' + c.v + c.s, { order: !v.split && i < 2 ? i * 2 : 2.5 + h / 5 + i / 100 }); }; };
      var OUT = { win: 'WIN', lose: 'LOSE', push: 'PUSH', bust: 'BUST', surrender: 'SURRENDER' }, live = r && !r.done;
      var tally = function (t, label) { var n = parseInt(String(t).replace(/[^0-9]/g, ' ').trim().split(' ').pop(), 10); return '<span class="tally cd-wait' + (n > 21 ? ' bad' : n === 21 ? ' good' : '') + '"><b>' + t + '</b><small>' + label + '</small></span>'; };
      var up = v && v.dealer[0] ? (v.dealer[0].v === 1 ? 11 : Math.min(10, v.dealer[0].v)) : 0, dealerT = !v ? '' : v.dt !== null ? tally(v.dt, 'Dealer') : tally(up + ' + ?', 'Dealer shows');
      var mine = v ? v.hands.map(function (h, n) { return '<div class="bjh' + (live && v.split && n === v.cur ? ' on' : '') + '"><div class="hand">' + h.cards.map(pk(n)).join('') + tally(h.pt, v.split ? 'Hand ' + (n + 1) : 'You') + '</div><div class="eyebrow cd-wait">' + (h.doubled ? 'Doubled' : '') + (r.done && v.split && h.out ? ' <b class="' + (h.out === 'win' ? 'w' : h.out === 'push' ? '' : 'l') + '">' + OUT[h.out] + '</b>' : '') + '</div></div>'; }).join('') : '';
      o += '<div class="felt"><div class="shoe">' + Cards.deck() + '</div><div class="eyebrow">Dealer</div><div class="hand">' + (v ? v.dealer.map(dk).join('') + (r.done ? '' : dk(null, 1)) + dealerT : Cards.slot() + Cards.slot()) + '</div><div class="eyebrow" style="margin-top:14px">You</div>' + (v ? '<div class="bjrow">' + mine + '</div>' : '<div class="hand">' + Cards.slot() + Cards.slot() + '</div>') + '</div>';
      if (r && r.done) { var net = r.payout - r.bet, t = { blackjack: 'Blackjack!', 'dealer blackjack': 'Dealer has blackjack.', bust: 'Bust.', win: 'You beat the dealer.', lose: 'Dealer wins.', push: 'Same total.', split: 'Split hands settled.', surrender: 'You surrendered.' }[v.outcome] || ''; if (v.insurance) t += v.insOut === 'won' ? ' Insurance paid 2 to 1.' : ' Insurance lost.'; o += '<div class="cd-wait">' + result(net, t + ' ' + outcome(r)) + '</div>'; } else o += '<div class="msg">' + (v && v.phase === 'insurance' ? 'Dealer shows an ace. Insurance?' : '') + '</div>';
      if (r && !r.done && v.phase === 'insurance') o += '<div class="row"><button class="btn" data-c="bj" data-a="insure"' + (busy || S.balance < v.insCost ? ' disabled' : '') + '>Insurance for ' + F(v.insCost) + '</button><button class="btn ghost" data-c="bj" data-a="noinsure"' + (busy ? ' disabled' : '') + '>No insurance</button></div>';
      else if (r && !r.done) o += '<div class="row"><button class="btn" data-c="bj" data-a="hit"' + (busy ? ' disabled' : '') + '>Hit</button><button class="btn ghost" data-c="bj" data-a="stand"' + (busy ? ' disabled' : '') + '>Stand</button><button class="btn ghost" data-c="bj" data-a="double"' + (busy || !v.canDouble || S.balance < v.bet ? ' disabled' : '') + '>Double for ' + v.bet + ' more</button>' + (v.canSplit ? '<button class="btn ghost" data-c="bj" data-a="split"' + (busy || S.balance < v.bet ? ' disabled' : '') + '>Split for ' + v.bet + ' more</button>' : '') + (v.canSurrender ? '<button class="btn ghost" data-c="bj" data-a="surrender"' + (busy ? ' disabled' : '') + '>Surrender for ' + F(v.bet / 2) + ' back</button>' : '') + '</div>';
      else o += '<button class="btn" data-c="deal"' + (busy ? ' disabled' : '') + '>Deal for ' + bet + ' JBC</button>';
      return o + '<p class="rules">Six decks, shuffled fresh for every hand, so counting cards does nothing. Dealer stands on all 17s. You can double on your first two cards, also after a split. A pair (or any two ten-value cards) can be split once into two hands for a second bet; split aces get one card each, and 21 on a split hand pays 1 to 1. Blackjack pays 3 to 2, so a 1 JBC blackjack wins 1.50. When the dealer shows an ace you can take insurance for half your bet; it pays 2 to 1 if the dealer has blackjack. You can surrender your first two cards and get half your bet back.</p>';
    },
    on: function (c, a) { var u = this; if (c === 'deal') play('blackjack', { bet: bet }, function (j) { stepped(u, j); }); if (c === 'bj' && !busy) { busy = true; draw(); act(u, { type: a }).then(function (j) { stepped(u, j); }).catch(fail); } }
  };

  UI.mines = { r: null, mines: 3,
    draw: function () {
      var u = this, r = u.r, v = r && r.view, live = r && !r.done, o = '<h1 class="big">Mines</h1><p class="lead">Twenty five tiles hide some mines. Every safe tile you open raises your payout. Cash out whenever you like, or hit a mine and lose the bet.</p>';
      if (!live) o += betRow() + '<div class="chips">' + [1, 3, 5, 10].map(function (m) { return '<button class="chip' + (u.mines === m ? ' on' : '') + '" data-c="mm" data-a="' + m + '"' + (busy ? ' disabled' : '') + '>' + m + (m === 1 ? ' mine' : ' mines') + '</button>'; }).join('') + '</div>';
      o += '<div class="mgrid">'; for (var i = 0; i < 25; i++) { var open = v && v.open.indexOf(i) >= 0, bomb = v && v.bombs && v.bombs.indexOf(i) >= 0, hit = v && v.hit === i; o += '<button class="mt' + (open ? ' safe' : '') + (hit ? ' boom' : bomb ? ' boom ghost' : '') + '" data-c="pick" data-a="' + i + '"' + (!live || open || busy ? ' disabled' : '') + '>' + (open ? '💎' : bomb ? '💣' : '') + '</button>'; } o += '</div>';
      if (r && r.done) o += result(r.payout - r.bet, (v.hit !== null ? 'Boom. ' : 'Cashed out. ') + outcome(r));
      else if (live) o += '<div class="msg">' + (v.cash ? 'Cash out now: ' + F(v.cash) + ' JBC' : 'Open a tile') + ' <small class="mono mute" style="font-size:14px">next safe tile makes it ' + F(v.next) + '</small></div>';
      else o += '<div class="msg"></div>';
      o += live ? '<button class="btn" data-c="cash"' + (busy || !v.open.length ? ' disabled' : '') + '>Cash out ' + F(v.cash) + ' JBC</button>' : '<button class="btn" data-c="start"' + (busy ? ' disabled' : '') + '>Start for ' + bet + ' JBC</button>';
      return o + '<p class="rules">The payout grows with every safe tile you open, rounded down to 0.01 JBC. The most a round can win is ' + S.limits.maxProfit + ' JBC, and it cashes out by itself when it gets there.</p>';
    },
    on: function (c, a) {
      var u = this; if (c === 'mm') u.mines = +a;
      if (c === 'start') play('mines', { bet: bet, mines: u.mines }, function (j) { stepped(u, j); });
      if ((c === 'pick' || c === 'cash') && !busy) { busy = true; act(u, c === 'pick' ? { type: 'pick', tile: +a } : { type: 'cash' }).then(function (j) { stepped(u, j); }).catch(fail); }
    }
  };

  UI.crash = { r: null, t0: 0, poll: null,
    mult: function () { return Math.exp(Math.max(0, performance.now() - this.t0) / 8000); },
    draw: function () {
      var u = this, r = u.r, v = r && r.view, live = r && !r.done, o = '<h1 class="big">Crash</h1><p class="lead">The multiplier climbs until it crashes. Cash out before it does. Nobody knows when it will crash, not even this page.</p>';
      if (!live) o += betRow();
      o += '<canvas id="crashCv" width="720" height="260"></canvas><div class="cmult' + (r && r.done ? (v.crashed ? ' dead' : ' out') : '') + '" id="cmult">' + (r && r.done ? (v.crashed ? 'CRASHED AT ' + v.point.toFixed(2) + 'x' : 'OUT AT ' + v.cashedAt.toFixed(2) + 'x') : live ? '' : '1.00x') + '</div>';
      if (r && r.done) o += result(r.payout - r.bet, outcome(r) + (v.crashed ? '' : '. It would have crashed at ' + v.point.toFixed(2) + 'x'));
      o += live ? '<button class="btn" data-c="cash" id="cashBtn">Cash out</button>' : '<button class="btn" data-c="start"' + (busy ? ' disabled' : '') + '>Launch for ' + bet + ' JBC</button>';
      return o + '<p class="rules">Some rounds crash the moment they start. You are paid your bet times the multiplier on screen, to 0.01 JBC, and the button shows exactly what you would get. The most a round can win is ' + S.limits.maxProfit + ' JBC, paid automatically if the climb gets that far.</p>';
    },
    after: function () { var u = this; if (u.r && !u.r.done) u.run(); else u.paint(u.r && u.r.done ? (u.r.view.crashed ? u.r.view.point : u.r.view.cashedAt) : 1, u.r && u.r.done && u.r.view.crashed); },
    paint: function (m, dead) {
      var cv = $('crashCv'); if (!cv) return; var x = cv.getContext('2d'), W = 720, H = 260, top = Math.max(2, m * 1.15), i;
      x.clearRect(0, 0, W, H); x.strokeStyle = '#2b2b33'; x.lineWidth = 1; x.fillStyle = '#9698a3'; x.font = '12px monospace';
      for (i = 1; i <= 4; i++) { var gy = H - 20 - (H - 40) * i / 4; x.beginPath(); x.moveTo(40, gy); x.lineTo(W, gy); x.stroke(); x.fillText((1 + (top - 1) * i / 4).toFixed(1) + 'x', 4, gy + 4); }
      x.strokeStyle = dead ? '#ff4343' : '#eb6423'; x.lineWidth = 4; x.beginPath();
      var tEnd = Math.log(m) * 8000; for (i = 0; i <= 60; i++) { var t = tEnd * i / 60, mm = Math.exp(t / 8000), px = 40 + (W - 60) * i / 60, py = H - 20 - (H - 40) * (mm - 1) / (top - 1); if (i) x.lineTo(px, py); else x.moveTo(px, py); } x.stroke();
    },
    run: function () {
      var u = this; clearInterval(u.poll); cancelAnimationFrame(u.raf);
      (function loop() { if (!u.r || u.r.done || cur !== 'crash') return; var m = Math.min(u.mult(), u.r.view.top); u.paint(m); var el = $('cmult'), b = $('cashBtn'); if (el) el.textContent = m.toFixed(2) + 'x'; if (b) b.textContent = 'Cash out ' + F(u.r.bet * Math.floor(m * 100 + 1e-7) / 100) + ' JBC'; u.raf = requestAnimationFrame(loop); })();
      u.miss = 0;
      u.poll = setInterval(function () {
        if (!u.r || u.r.done) return clearInterval(u.poll);
        post('act', { id: u.r.id, action: { type: 'tick' } }).then(function (j) { u.miss = 0; if (j.round.done) { clearInterval(u.poll); u.r = j.round; sfx(j.round); setBal(j.balance); refreshHist(); draw(); } })
          .catch(function () { if (++u.miss < 4 || !u.r || u.r.done) return; clearInterval(u.poll); u.r = null; toast('Lost touch with the casino, so the climb on screen could not be trusted. Your round is in the list of last bets.'); load(true).catch(function () {}); });   // never keep climbing on a round we cannot confirm
      }, 450); timers.push(u.poll);
    },
    on: function (c) {
      var u = this;
      if (c === 'start') play('crash', { bet: bet }, function (j) { u.r = j.round; u.t0 = performance.now() - (j.round.view ? j.round.view.elapsed : 0); busy = false; setBal(j.balance); if (j.round.done) { sfx(j.round); refreshHist(); } else Snd.play('launch'); draw(); });
      if (c === 'cash' && u.r && !u.r.done) {
        var body = { id: u.r.id, action: { type: 'cash' } }, done = function (j) { clearInterval(u.poll); u.r = j.round; sfx(j.round); setBal(j.balance); refreshHist(); draw(); if (j.late) toast('That round had already crashed.'); };
        post('act', body).then(done).catch(function (e) { if (e && /Slow down/.test(e.message || '')) return setTimeout(function () { post('act', body).then(done).catch(fail); }, 130); fail(e); });   // a cash-out is never dropped for being too quick
      }
    }
  };

  /* Roulette reuses the 3D wheel module from the party game, driven by a small adapter. */
  UI.roulette = { g: null, mounted: false, stack: [],
    view: function () { var id = S.me.id, bets = {}; var b = {}; this.stack.forEach(function (x) { b[x.k] = (b[x.k] || 0) + x.a; }); bets[id] = b; this.g.bets = bets; return { players: [{ id: id, name: S.me.name, avatar: S.me.avatar, score: S.balance, spec: false }], you: { id: id, spec: false }, remaining: this.g._rem || 0, total: 0, g: this.g }; },
    kit: function () {
      var u = this;
      return { esc: esc, put: put, toast: toast, head: function () {}, timer: function () { return ''; }, get V() { return u.view(); }, get me() { return S.me; },
        av: function () { return ''; }, nm: function () { return esc(S.me.name); }, P: function () { return { id: S.me.id, name: S.me.name, score: S.balance }; }, rerender: function () { u.paint(); },
        send: function (a) { u.send(a); } };
    },
    total: function () { return this.stack.reduce(function (n, x) { return n + x.a; }, 0); },
    send: function (a) {
      var u = this, g = u.g; if (g.stage !== 'bet' || busy) return;
      if (a.type === 'bet') { if (u.total() + a.a > S.limits.maxBet) return toast('The most you can have on the table is ' + S.limits.maxBet + ' JBC.'); u.stack.push({ k: a.k, a: a.a }); }
      else if (a.type === 'undo') u.stack.pop(); else if (a.type === 'clear') u.stack = [];
      else if (a.type === 'rebet') { if (u.prevStack) u.stack = u.prevStack.slice(); }
      else if (a.type === 'lock') {
        if (!u.stack.length) return toast('Put a chip on the table first.');
        var bets = {}; u.stack.forEach(function (x) { bets[x.k] = (bets[x.k] || 0) + x.a; }); busy = true;
        return post('play', { game: 'roulette', input: { bets: bets } }).then(function (j) {
          g.stage = 'spin'; g.result = j.round.out.n; g.r++; g._rem = 11500; g.locked = [S.me.id]; u.paint(); g._rem = 0;
          later(9700, function () { g.stage = 'pay'; sfx(j.round); var st = j.round.bet, back = j.round.payout; g.res = {}; g.res[S.me.id] = { stake: st, back: back, net: back - st }; g.history.unshift(g.result); g.history = g.history.slice(0, 14); setBal(j.balance); refreshHist(); u.paint(); });
          later(13200, function () { u.prevStack = u.stack.slice(); g.prev = u.total(); u.stack = []; g.stage = 'bet'; g.result = null; g.res = null; g.locked = []; busy = false; u.paint(); });
        }).catch(function (e) { busy = false; if (e === 0) return; toast(e && e.shown && e.message ? e.message : 'Could not reach the casino. Checking where things stand.'); u.paint(); if (!e || !e.shown || /open round/i.test(e.message || '')) resync(); });
      }
      u.paint();
    },
    paint: function () { if (this.mounted) Games.roulette.update(this.view(), this.kit()); },
    draw: function () { return '<h1 class="big">Roulette</h1><p class="lead" style="margin-bottom:10px">Single zero wheel. Up to ' + S.limits.maxBet + ' JBC on the table per spin.</p><div id="rlMount"></div>'; },
    after: function () { if (!this.g) this.g = { stage: 'bet', r: 1, n: '', bets: {}, locked: [], result: null, res: null, history: [], chips: [1, 2, 5].filter(function (c) { return c <= S.limits.maxBet; }), prev: 0 }; if (!this.mounted) { Games.roulette.mount($('rlMount'), this.kit()); this.mounted = true; } this.paint(); },
    leave: function () { if (this.mounted) { Games.roulette.unmount(); this.mounted = false; } },
    on: function () {}
  };

  /* ---------- art shared by Lockdown and the scratch card. Drawn here as vector shapes; there are no image files. ---------- */
  var artIn = false;
  function ART() { if (artIn) return; artIn = true; var d = document.createElement('div'); d.setAttribute('aria-hidden', 'true'); d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'; d.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="gGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff6c2"/><stop offset=".45" stop-color="#f2c14e"/><stop offset="1" stop-color="#a8770c"/></linearGradient><linearGradient id="gSteel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f6fa"/><stop offset=".5" stop-color="#9aa3b5"/><stop offset="1" stop-color="#565e70"/></linearGradient><radialGradient id="gNavy" cx=".5" cy=".35" r=".8"><stop offset="0" stop-color="#3556b8"/><stop offset="1" stop-color="#101b42"/></radialGradient><radialGradient id="gRed" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="#ffb3a6"/><stop offset=".35" stop-color="#ff3b2b"/><stop offset="1" stop-color="#7d0a03"/></radialGradient><linearGradient id="gFire" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe46b"/><stop offset=".5" stop-color="#ff8a1f"/><stop offset="1" stop-color="#d12a00"/></linearGradient><linearGradient id="gWood" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c98a4b"/><stop offset="1" stop-color="#6b3f17"/></linearGradient><linearGradient id="gA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb0a8"/><stop offset="1" stop-color="#d81f1f"/></linearGradient><linearGradient id="gK" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b6d6ff"/><stop offset="1" stop-color="#1f62d8"/></linearGradient><linearGradient id="gQ" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c4ffd9"/><stop offset="1" stop-color="#18a556"/></linearGradient><linearGradient id="gJ" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe0b0"/><stop offset="1" stop-color="#e06a10"/></linearGradient></defs><symbol id="ld0" viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="url(#gNavy)" stroke="url(#gGold)" stroke-width="5"/><path d="M50 13l10.300 21.900 24 2.900-17.600 16.500 4.600 23.700L50 66.300 28.700 78l4.600-23.700L15.700 37.800l24-2.900z" fill="url(#gGold)" stroke="#6e4d06" stroke-width="2.500" stroke-linejoin="round"/><circle cx="50" cy="48" r="11.500" fill="#14224f" stroke="#6e4d06" stroke-width="2"/><text x="50" y="53.500" text-anchor="middle" font-family="Bebas Neue,Impact,sans-serif" font-size="15" fill="#ffe9a3">JB</text><path d="M24 30a36 36 0 0 1 30-17" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="3" stroke-linecap="round"/></symbol><symbol id="ld1" viewBox="0 0 100 100"><path d="M36 36q14-20 28 0" fill="none" stroke="#c9d0dc" stroke-width="5" stroke-dasharray="7 4" stroke-linecap="round"/><circle cx="30" cy="60" r="21" fill="none" stroke="#2c3240" stroke-width="13"/><circle cx="30" cy="60" r="21" fill="none" stroke="url(#gSteel)" stroke-width="9"/><circle cx="70" cy="60" r="21" fill="none" stroke="#2c3240" stroke-width="13"/><circle cx="70" cy="60" r="21" fill="none" stroke="url(#gSteel)" stroke-width="9"/><rect x="22" y="33" width="16" height="11" rx="3" fill="url(#gSteel)" stroke="#2c3240" stroke-width="2"/><rect x="62" y="33" width="16" height="11" rx="3" fill="url(#gSteel)" stroke="#2c3240" stroke-width="2"/><circle cx="30" cy="38.500" r="2" fill="#2c3240"/><circle cx="70" cy="38.500" r="2" fill="#2c3240"/></symbol><symbol id="ld2" viewBox="0 0 100 100"><g transform="rotate(-32 50 50)" stroke="#6e4d06" stroke-width="2.500" stroke-linejoin="round"><path d="M45 44h46v12h-6v12h-9V56h-5v9h-9v-9H45z" fill="url(#gGold)"/><circle cx="29" cy="50" r="21" fill="url(#gGold)"/><circle cx="29" cy="50" r="9" fill="#12141c"/></g><path d="M16 40a17 17 0 0 1 14-11" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="3" stroke-linecap="round"/></symbol><symbol id="ld3" viewBox="0 0 100 100"><rect x="8" y="8" width="84" height="84" rx="6" fill="#59606f" stroke="#262a35" stroke-width="3"/><rect x="18" y="18" width="64" height="64" rx="3" fill="#07080c"/><path d="M18 60l64-30v20L18 80z" fill="#f2c14e" fill-opacity=".08"/><g fill="url(#gSteel)" stroke="#262a35" stroke-width="1.500"><rect x="25" y="14" width="8" height="72" rx="3"/><rect x="41" y="14" width="8" height="72" rx="3"/><rect x="57" y="14" width="8" height="72" rx="3"/><rect x="72" y="14" width="8" height="72" rx="3"/><rect x="14" y="45" width="72" height="9" rx="3"/></g></symbol><symbol id="ld4" viewBox="0 0 100 100"><rect x="13" y="9" width="74" height="82" rx="10" fill="#0e1018" stroke="url(#gA)" stroke-width="4"/><text x="50" y="80" text-anchor="middle" font-family="Bebas Neue,Impact,sans-serif" font-size="84" fill="url(#gA)" stroke="#05060a" stroke-width="5" paint-order="stroke">A</text></symbol><symbol id="ld5" viewBox="0 0 100 100"><rect x="13" y="9" width="74" height="82" rx="10" fill="#0e1018" stroke="url(#gK)" stroke-width="4"/><text x="50" y="80" text-anchor="middle" font-family="Bebas Neue,Impact,sans-serif" font-size="84" fill="url(#gK)" stroke="#05060a" stroke-width="5" paint-order="stroke">K</text></symbol><symbol id="ld6" viewBox="0 0 100 100"><rect x="13" y="9" width="74" height="82" rx="10" fill="#0e1018" stroke="url(#gQ)" stroke-width="4"/><text x="50" y="80" text-anchor="middle" font-family="Bebas Neue,Impact,sans-serif" font-size="84" fill="url(#gQ)" stroke="#05060a" stroke-width="5" paint-order="stroke">Q</text></symbol><symbol id="ld7" viewBox="0 0 100 100"><rect x="13" y="9" width="74" height="82" rx="10" fill="#0e1018" stroke="url(#gJ)" stroke-width="4"/><text x="50" y="80" text-anchor="middle" font-family="Bebas Neue,Impact,sans-serif" font-size="84" fill="url(#gJ)" stroke="#05060a" stroke-width="5" paint-order="stroke">J</text></symbol><symbol id="ld8" viewBox="0 0 100 100"><path d="M50 4l11 25 27-9-13 25 22 14-26 7 5 28-26-15-26 15 5-28-26-7 22-14-13-25 27 9z" fill="url(#gFire)" stroke="#6b1500" stroke-width="3" stroke-linejoin="round"/><text x="50" y="60" text-anchor="middle" font-family="Bebas Neue,Impact,sans-serif" font-size="27" fill="#fff" stroke="#6b1500" stroke-width="4" paint-order="stroke" letter-spacing="1">WILD</text></symbol><symbol id="ld9" viewBox="0 0 100 100"><g stroke="#ffd0c8" stroke-width="4" stroke-linecap="round"><path d="M50 4v10M17 17l7 7M83 17l-7 7M5 47h10M95 47H85"/></g><path d="M24 70V48a26 26 0 0 1 52 0v22z" fill="url(#gRed)" stroke="#4a0500" stroke-width="3"/><path d="M33 50a17 17 0 0 1 12-17" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="4" stroke-linecap="round"/><rect x="14" y="68" width="72" height="13" rx="4" fill="url(#gSteel)" stroke="#262a35" stroke-width="2.500"/><text x="50" y="96" text-anchor="middle" font-family="Bebas Neue,Impact,sans-serif" font-size="14" fill="#ffd0c8" letter-spacing="1">FREE SPINS</text></symbol><symbol id="ld12" viewBox="0 0 100 100"><g transform="translate(0 7)"><g stroke="#ffd0c8" stroke-width="4" stroke-linecap="round"><path d="M50 4v10M17 17l7 7M83 17l-7 7M5 47h10M95 47H85"/></g><path d="M24 70V48a26 26 0 0 1 52 0v22z" fill="url(#gRed)" stroke="#4a0500" stroke-width="3"/><path d="M33 50a17 17 0 0 1 12-17" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="4" stroke-linecap="round"/><rect x="14" y="68" width="72" height="13" rx="4" fill="url(#gSteel)" stroke="#262a35" stroke-width="2.500"/></g></symbol><symbol id="ld10" viewBox="0 0 100 100"><rect x="10" y="14" width="80" height="74" rx="5" fill="url(#gWood)" stroke="#2e1a07" stroke-width="3.500"/><path d="M10 34h80M10 68h80M30 14v20M70 14v20M30 68v20M70 68v20" stroke="#2e1a07" stroke-width="3"/><path d="M14 38l72 26M86 38L14 64" stroke="#2e1a07" stroke-opacity=".35" stroke-width="5"/><rect x="16" y="40" width="68" height="22" rx="3" fill="#12141c" stroke="url(#gGold)" stroke-width="2.500"/><text x="50" y="58" text-anchor="middle" font-family="Bebas Neue,Impact,sans-serif" font-size="20" fill="url(#gGold)" letter-spacing="1.500">BONUS</text></symbol><symbol id="ld11" viewBox="0 0 100 100"><g stroke="#6e4d06" stroke-width="2.500" stroke-linejoin="round" fill="url(#gGold)"><path d="M8 84l7-22h32l7 22z"/><path d="M46 84l7-22h32l7 22z"/><path d="M27 60l7-22h32l7 22z"/></g><g stroke="#fff" stroke-opacity=".6" stroke-width="3" stroke-linecap="round"><path d="M38 44h16M19 68h14M57 68h14"/></g><path d="M78 14l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="#fff"/></symbol></svg>'; document.body.appendChild(d); }
  function sym(i) { return '<svg viewBox="0 0 100 100" aria-hidden="true"><use href="#ld' + i + '"/></svg>'; }
  function shower(id, ms) {   // gold coins raining over a canvas
    var cv = $(id); if (!cv) return; var x = cv.getContext('2d'), W = cv.width, H = cv.height, P = [], t0 = performance.now(), i;
    for (i = 0; i < 70; i++) P.push({ x: Math.random() * W, y: -Math.random() * H, v: 3 + Math.random() * 5, r: 6 + Math.random() * 7, s: Math.random() * 6 });
    (function f() {
      var t = performance.now() - t0; x.clearRect(0, 0, W, H); if (t > ms || !document.body.contains(cv)) return;
      P.forEach(function (p) { p.y += p.v; if (p.y > H + 20) p.y = -20; var w = Math.abs(Math.cos(t / 120 + p.s)) * p.r + 1; x.fillStyle = '#f2c14e'; x.beginPath(); x.ellipse(p.x, p.y, w, p.r, 0, 0, 7); x.fill(); x.strokeStyle = '#8a6410'; x.lineWidth = 1.5; x.stroke(); });
      if (Math.random() < 0.18) Snd.play('chip'); requestAnimationFrame(f);
    })();
  }
  var countGen = 0;
  function countTo(id, from, to, ms) { var t0 = performance.now(), gen = ++countGen; (function f() { var el = $(id), p = Math.min(1, (performance.now() - t0) / ms); if (!el || gen !== countGen) return; el.textContent = F(from + (to - from) * p); if (p < 1) requestAnimationFrame(f); })(); }

  /* ---------- Lockdown: the video slot ---------- */
  UI.lockdown = { grid: [[4, 0, 5], [1, 8, 6], [0, 9, 7], [2, 8, 3], [5, 0, 10]], last: null, turbo: false, pick: null,
    LINES: [[1,1,1,1,1],[0,0,0,0,0],[2,2,2,2,2],[0,1,2,1,0],[2,1,0,1,2],[0,0,1,2,2],[2,2,1,0,0],[1,0,0,0,1],[1,2,2,2,1],[1,0,1,2,1],[1,2,1,0,1],[0,1,0,1,0],[2,1,2,1,2],[1,1,0,1,1],[1,1,2,1,1],[0,1,1,1,0],[2,1,1,1,2],[0,0,1,0,0],[2,2,1,2,2],[0,2,0,2,0]], PAY: [[280,1100,5500],[170,560,2800],[135,450,1700],[110,340,1100],[80,225,680],[80,225,680],[70,170,560],[70,170,560]], NAME: ['Badge', 'Handcuffs', 'Key', 'Cell bars', 'Ace', 'King', 'Queen', 'Jack'],
    COL: ['#f2c14e', '#ff5a4d', '#4da3ff', '#3ecf7a', '#eb6423', '#c77dff', '#ffffff', '#ff8fd0'],
    cell: function (s) { return '<div class="ldc" data-s="' + s + '">' + sym(s) + '</div>'; },
    draw: function () {
      ART(); var u = this, L = u.last, cap = S.limits.maxProfit;
      return '<h1 class="big">Lockdown</h1><p class="lead">Five reels, twenty lines. Line up three or more from the left to win. Sirens start free spins that pay double, and three crates open a cell search.</p>' + betRow() +
        '<div class="chips"><button class="chip' + (u.turbo ? ' on' : '') + '" data-c="ldt"' + (busy ? ' disabled' : '') + '>Turbo</button></div>' +
        '<div class="ld"><div class="ldtop"><span id="ldInfo">20 LINES</span><span>WIN <b id="ldWin">' + (L ? F(L.pay) : '0') + '</b> JBC</span></div><div class="ldreels" id="ldReels">' +
        u.grid.map(function (col) { return '<div class="ldr"><div class="ldstrip">' + col.map(u.cell).join('') + '</div></div>'; }).join('') +
        '<svg class="ldlines" id="ldLines" viewBox="0 0 500 300" preserveAspectRatio="none"></svg><div class="ldban" id="ldBan" hidden></div><canvas id="ldFx" width="760" height="460"></canvas></div></div>' +
        (L && !busy ? result(L.net, L.text) : '<div class="msg"></div>') + '<button class="btn" data-c="go"' + (busy ? ' disabled' : '') + '>Spin for ' + bet + ' JBC</button>' +
        '<details class="ldpay fair"><summary><h2>What pays</h2></summary><div class="ldpt">' + u.PAY.map(function (p, i) { return '<div>' + sym(i) + '<span><b style="color:#fff">' + u.NAME[i] + '</b><br>3 in a row: ' + F(bet * p[0] / 100) + '<br>4 in a row: ' + F(bet * p[1] / 100) + '<br>5 in a row: ' + F(bet * p[2] / 100) + '</span></div>'; }).join('') +
        '<div>' + sym(8) + '<span><b style="color:#fff">Wild</b><br>Stands in for any picture or letter. Lands on reels 2 and 4.</span></div>' +
        '<div>' + sym(9) + '<span><b style="color:#fff">Siren</b><br>3, 4 or 5 anywhere pay ' + F(bet * 2) + ', ' + F(bet * 10) + ' or ' + F(bet * 50) + ' and give 8, 12 or 20 free spins.</span></div>' +
        '<div>' + sym(10) + '<span><b style="color:#fff">Crate</b><br>One on each of reels 1, 3 and 5 opens a cell search: three prizes of ' + F(bet) + ' to ' + F(bet * 10) + ' each.</span></div></div></details>' +
        '<p class="rules">Amounts are in JBC for your bet of ' + bet + '. Free spins cost nothing, double every line and siren win, and three more sirens add 5 spins, up to 30. The three cell search prizes are set the moment it triggers, so which crates you open does not change them. One bet, with all its free spins and bonuses, can win at most ' + cap + ' JBC on top of the stake.</p>';
    },
    spin: function (g, T, cb) {
      var u = this, box = $('ldReels'); if (!box) return cb(); var rs = box.querySelectorAll('.ldr'), old = u.grid;
      [].forEach.call(rs, function (el, r) {
        var strip = el.firstChild, fill = 9 + r * 5, html = g[r].map(u.cell).join(''), k, dur = (650 + r * 250) * T;
        for (k = 0; k < fill; k++) html += u.cell(Math.floor(Math.random() * 8)); html += old[r].map(u.cell).join('');
        el.classList.remove('stop'); strip.style.transition = 'none'; strip.innerHTML = html; strip.style.transform = 'translateY(-' + (fill + 3) / (fill + 6) * 100 + '%)'; el.classList.add('spin'); void strip.offsetHeight;
        strip.style.transition = 'transform ' + dur + 'ms cubic-bezier(.3,.1,.3,1)'; strip.style.transform = 'translateY(0)';
        later(dur, function () { strip.style.transition = 'none'; strip.innerHTML = g[r].map(u.cell).join(''); strip.style.transform = ''; el.classList.remove('spin'); el.classList.add('stop'); Snd.play('thud'); if (r === 4) later(110, cb); });
      });
    },
    show: function (sp, T, cb) {
      var u = this, box = $('ldReels'), lines = $('ldLines'); if (!box) return cb(); var rs = box.querySelectorAll('.ldr'), hit = {}, html = '', r, k;
      if (!sp.wins.length && sp.s < 3 && !sp.bonus) return later(170 * T, cb);
      sp.wins.forEach(function (w, n) { var L = u.LINES[w[0]], pts = []; for (r = 0; r < 5; r++) { if (r < w[2]) hit[r + ':' + L[r]] = 1; pts.push((r * 100 + 50) + ',' + (L[r] * 100 + 50)); } html += '<polyline points="' + pts.join(' ') + '" stroke="' + u.COL[n % 8] + '"/>'; });
      for (r = 0; r < 5; r++) for (k = 0; k < 3; k++) { if ((sp.s >= 3 && sp.g[r][k] === 9) || (sp.bonus && sp.g[r][k] === 10)) hit[r + ':' + k] = 1; if (hit[r + ':' + k]) rs[r].firstChild.children[k].classList.add('hit'); }
      box.classList.add('show'); if (lines) lines.innerHTML = html; Snd.play(sp.s >= 3 || sp.bonus ? 'hit' : 'ping', sp.wins.length);
      later((sp.wins.length ? 1250 : 950) * T, function () { box.classList.remove('show'); [].forEach.call(box.querySelectorAll('.ldc.hit'), function (c) { c.classList.remove('hit'); }); if (lines) lines.innerHTML = ''; cb(); });
    },
    banner: function (html, ms, cb) { var el = $('ldBan'); if (!el) return cb(); el.innerHTML = '<div>' + html + '</div>'; el.hidden = false; later(ms, function () { el.hidden = true; cb(); }); },
    bonus: function (prizes, b, T, cb) {
      var u = this, el = $('ldBan'), n = 0, total = 0, auto = 0; if (!el) return cb();
      el.innerHTML = '<div><h3>CELL SEARCH</h3><p id="ldbT">Pick three crates.</p><div class="ldcrates">' + [0, 1, 2, 3, 4].map(function (k) { return '<button data-ldb="' + k + '" aria-label="Crate ' + (k + 1) + '">' + sym(10) + '</button>'; }).join('') + '</div></div>'; el.hidden = false; Snd.play('big');
      function arm() { clearTimeout(auto); auto = setTimeout(function () { var free = el.querySelector('button:not(.open)'); if (free && u.pick) u.pick(free); }, u.turbo ? 550 : 7000); timers.push(auto); }
      u.pick = function (btn) {
        if (n >= 3 || btn.disabled) return; var v = prizes[n++], t = $('ldbT'); total += v; btn.disabled = true; btn.className = 'open'; btn.innerHTML = '+' + F(b * v / 100); Snd.play('hit', n + 2);
        if (t) t.textContent = n < 3 ? 'Found ' + F(b * total / 100) + ' JBC so far. ' + (3 - n) + ' more to open.' : 'The search turned up ' + F(b * total / 100) + ' JBC.';
        if (n < 3) return arm();
        clearTimeout(auto); u.pick = null; [].forEach.call(el.querySelectorAll('button:not(.open)'), function (x) { x.disabled = true; x.className = 'gone'; }); later(1600 * T, function () { el.hidden = true; cb(); });
      };
      arm();
    },
    run: function (j) {
      var u = this, out = j.round.out, b = j.round.bet, i = 0, units = 0, T = u.turbo ? 0.45 : 1, freeTotal = 0, freeNo = 0;
      function meter(add) { if (!add) return; countTo('ldWin', b * units / 100, b * (units + add) / 100, 450 * T); units += add; }
      function info() { var el = $('ldInfo'); if (el) el.innerHTML = freeTotal && freeNo ? '<span class="fs">FREE SPIN ' + freeNo + ' OF ' + freeTotal + ' &nbsp;PAYS DOUBLE</span>' : freeTotal ? '<span class="fs">' + freeTotal + ' FREE SPINS COMING</span>' : '20 LINES'; }
      function finish() {
        var pay = j.round.payout; countGen++; u.last = { pay: pay, net: pay - b, text: outcome(j.round) + (out.capped ? '. That is the most one bet can win' : '') }; var w = $('ldWin'); if (w) w.textContent = F(pay);
        if (pay >= b * 10) { shower('ldFx', 2600); return u.banner('<h3>' + (pay >= b * 20 ? 'MEGA WIN' : 'BIG WIN') + '</h3><p style="font-size:22px">' + F(pay) + ' JBC</p>', 2600, function () { done(j, 0); }); }
        done(j, 0);
      }
      function next() {
        if (i >= out.spins.length) return finish(); var sp = out.spins[i++], bsum = sp.bonus ? sp.bonus[0] + sp.bonus[1] + sp.bonus[2] : 0; if (sp.free) freeNo++; info();
        u.spin(sp.g, T, function () {
          u.grid = sp.g;
          u.show(sp, T, function () {
            meter(sp.u - bsum);
            var after = function () { if (sp.bonus) u.bonus(sp.bonus, b, T, function () { meter(bsum); next(); }); else next(); };
            if (sp.add) { freeTotal += sp.add; Snd.play('big'); u.banner('<h3>' + (sp.free ? '+' : '') + sp.add + ' FREE SPINS</h3><p>Every line and siren win pays double.</p>', 1900 * T, function () { info(); after(); }); } else after();
          });
        });
      }
      var w = $('ldWin'); if (w) w.textContent = '0'; setBal(j.balance - j.round.payout); next();   // the stake leaves now, the prize lands when the reels are done
    },
    on: function (c) { var u = this; if (c === 'ldt') u.turbo = !u.turbo; if (c === 'go') { u.last = null; play('lockdown', { bet: bet }, function (j) { u.run(j); }); } }
  };

  /* ---------- Scratch card ---------- */
  UI.scratch = { card: null, live: false, j: null, down: false, lx: 0, ly: 0, moves: 0, ART: [3, 2, 1, 12, 0, 11], PRIZE: [1, 2, 3, 5, 10, 20], NAME: ['Cell bars', 'Key', 'Handcuffs', 'Siren', 'Badge', 'Gold bars'],
    draw: function () {
      ART(); var u = this, c = u.card, shown = c && !u.live, i, o = '<h1 class="big">Scratch Card</h1><p class="lead">Buy a card and scratch off the silver. Find the same prize three times and it is yours.</p>' + betRow();
      o += '<div class="scwrap"><div class="sccard"><h3>LOCKUP LOOT <small>MATCH 3 TO WIN</small></h3><div class="scgrid' + (shown ? ' done' : '') + '" id="scGrid">';
      for (i = 0; i < 9; i++) o += c ? '<div class="sct' + (shown && c.win === c.cells[i] ? ' win' : '') + '" data-p="' + c.cells[i] + '">' + sym(u.ART[c.cells[i]]) + '<b>' + F(c.bet * u.PRIZE[c.cells[i]]) + '</b></div>' : '<div class="sct"></div>';
      o += (shown ? '' : '<canvas id="scCv" width="420" height="420"' + (u.live ? '' : ' style="pointer-events:none"') + '></canvas>') + '<canvas id="scFx" width="420" height="420"></canvas></div></div>' +
        '<div class="scleg">' + u.PRIZE.map(function (p, k) { return '<div>' + sym(u.ART[k]) + '<span>3 x ' + u.NAME[k] + '</span><b>' + F(bet * p) + '</b></div>'; }).reverse().join('') + '</div></div>';
      o += shown ? result(c.net, (c.win >= 0 ? 'Three ' + u.NAME[c.win].toLowerCase() + '. ' : 'No match. ') + c.text) : '<div class="msg" id="scMsg">' + (u.live ? 'Scratch the silver off' : '') + '</div>';
      o += u.live ? '<button class="btn" data-sc="all">Reveal the whole card</button>' : '<button class="btn" data-c="go"' + (busy ? ' disabled' : '') + '>Buy a card for ' + bet + ' JBC</button>';
      return o + '<p class="rules">The list shows what three of each prize pays for your bet, stake included. About two cards in five win something.</p>';
    },
    after: function () {   // paint the silver
      var cv = $('scCv'); if (!cv) return; var x = cv.getContext('2d'), g = x.createLinearGradient(0, 0, 420, 420), i;
      g.addColorStop(0, '#e9edf3'); g.addColorStop(0.3, '#9aa3b5'); g.addColorStop(0.5, '#f4f6fa'); g.addColorStop(0.75, '#8b93a6'); g.addColorStop(1, '#d5dbe6');
      x.globalCompositeOperation = 'source-over'; x.fillStyle = g; x.fillRect(0, 0, 420, 420);
      x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 2; for (i = -420; i < 420; i += 22) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 420, 420); x.stroke(); }
      x.fillStyle = 'rgba(40,46,60,.55)'; x.font = '34px "Bebas Neue",Impact,sans-serif'; x.textAlign = 'center';
      for (i = 0; i < 9; i++) x.fillText('SCRATCH', 70 + (i % 3) * 140, 82 + Math.floor(i / 3) * 140);
      for (i = 0; i < 500; i++) { x.fillStyle = 'rgba(255,255,255,' + Math.random() * 0.5 + ')'; x.fillRect(Math.random() * 420, Math.random() * 420, 1.5, 1.5); }
    },
    rub: function (e, first) {
      var cv = $('scCv'); if (!cv || !this.live) return; var b = cv.getBoundingClientRect(), px = (e.clientX - b.left) / b.width * 420, py = (e.clientY - b.top) / b.height * 420, x = cv.getContext('2d');
      x.globalCompositeOperation = 'destination-out'; x.lineWidth = 52; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); x.moveTo(first ? px : this.lx, first ? py : this.ly); x.lineTo(px + 0.01, py); x.stroke();
      this.lx = px; this.ly = py; Snd.play('scratch'); if (++this.moves % 10 === 0) this.check();
    },
    check: function () {
      var cv = $('scCv'); if (!cv || !this.live) return; var d = cv.getContext('2d').getImageData(0, 0, 420, 420).data, gone = 0, n = 0, i;
      for (i = 3; i < d.length; i += 4 * 37) { n++; if (d[i] < 40) gone++; }
      if (gone / n > 0.55) this.reveal();
    },
    reveal: function () {
      var u = this, c = u.card, cv = $('scCv'), g = $('scGrid'), m = $('scMsg'); if (!u.live || !c) return; u.live = false; u.down = false;
      if (cv) cv.classList.add('off'); if (g) { g.classList.add('done'); [].forEach.call(g.querySelectorAll('.sct'), function (t) { if (c.win >= 0 && +t.dataset.p === c.win) t.classList.add('win'); }); }
      if (m) { m.className = 'msg ' + (c.net > 0 ? 'win' : 'lose'); m.textContent = (c.win >= 0 ? 'Three ' + u.NAME[c.win].toLowerCase() + '. ' : 'No match. ') + c.text; }
      if (c.mult >= 5) shower('scFx', 2200);
      done(u.j, c.mult >= 5 ? 2200 : 900);
    },
    on: function (c) {
      var u = this; if (c !== 'go') return;
      play('scratch', { bet: bet }, function (j) { var o = j.round.out; u.card = { cells: o.cells, win: o.win, mult: o.mult, bet: j.round.bet, net: j.round.payout - j.round.bet, text: outcome(j.round) }; u.j = j; u.live = true; u.moves = 0; setBal(j.balance - j.round.payout); draw(); });
    }
  };
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-ldb],[data-sc]'); if (!t) return;
    if (t.dataset.ldb !== undefined && cur === 'lockdown' && UI.lockdown.pick) UI.lockdown.pick(t);
    if (t.dataset.sc && cur === 'scratch') UI.scratch.reveal();
  });
  document.addEventListener('pointerdown', function (e) { var u = UI.scratch; if (e.target.id !== 'scCv' || !u.live) return; u.down = true; try { e.target.setPointerCapture(e.pointerId); } catch (x) {} u.rub(e, true); e.preventDefault(); });
  document.addEventListener('pointermove', function (e) { var u = UI.scratch; if (u.down && u.live) u.rub(e, false); });
  ['pointerup', 'pointercancel'].forEach(function (n) { document.addEventListener(n, function () { var u = UI.scratch; if (!u.down) return; u.down = false; u.check(); }); });

  /* ---------- Pump ---------- */
  UI.pump = { r: null, diff: 'medium', CH: { easy: 8, medium: 15, hard: 28 }, shown: 0.5, kick: false, burstId: 0,
    size: function (n) { return 0.4 + 0.82 * (1 - Math.exp(-n / 9)); },
    balloon: function (h) {
      return '<svg viewBox="0 0 200 250" aria-hidden="true"><defs><radialGradient id="pmG" cx=".36" cy=".3" r=".8"><stop offset="0" stop-color="hsl(' + h + ',95%,72%)"/><stop offset=".55" stop-color="hsl(' + h + ',85%,50%)"/><stop offset="1" stop-color="hsl(' + h + ',85%,27%)"/></radialGradient></defs>' +
        '<path d="M100 248c-4-12 5-20 0-34" fill="none" stroke="#cfd1d6" stroke-width="2.5"/><path d="M89 214l11-16 11 16z" fill="hsl(' + h + ',85%,33%)"/><ellipse cx="100" cy="102" rx="88" ry="100" fill="url(#pmG)"/>' +
        '<ellipse cx="66" cy="58" rx="19" ry="30" fill="#fff" fill-opacity=".4" transform="rotate(-24 66 58)"/><ellipse cx="54" cy="104" rx="6" ry="10" fill="#fff" fill-opacity=".22"/><ellipse cx="100" cy="102" rx="88" ry="100" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="2"/></svg>';
    },
    burst: function (h, scale) {
      var cv = $('pmFx'); if (!cv) return; var x = cv.getContext('2d'), P = [], t0 = performance.now(), cx = 360, cy = 440 - 64 - 170 * scale, i;
      for (i = 0; i < 56; i++) { var a = Math.random() * Math.PI * 2, sp = 4 + Math.random() * 11; P.push({ x: cx + Math.cos(a) * 60 * scale, y: cy + Math.sin(a) * 70 * scale, vx: Math.cos(a) * sp * 1.6, vy: Math.sin(a) * sp - 2, s: 6 + Math.random() * 12, r: Math.random() * 6, l: 38 + Math.random() * 30 }); }
      (function f() {
        var t = performance.now() - t0; x.clearRect(0, 0, 720, 440); if (t > 1300 || !document.body.contains(cv)) return;
        if (t < 130) { x.fillStyle = 'rgba(255,255,255,' + (0.7 - t / 190) + ')'; x.beginPath(); x.ellipse(cx, cy, 150 * scale + t * 1.5, 130 * scale + t * 1.1, 0, 0, 7); x.fill(); }
        P.forEach(function (p) { p.x += p.vx; p.y += p.vy; p.vy += 0.45; p.vx *= 0.985; p.r += 0.25; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.globalAlpha = Math.max(0, 1 - t / 1300); x.fillStyle = 'hsl(' + h + ',85%,' + p.l + '%)'; x.beginPath(); x.moveTo(-p.s / 2, -p.s / 3); x.lineTo(p.s / 2, 0); x.lineTo(-p.s / 3, p.s / 2); x.closePath(); x.fill(); x.restore(); });
        requestAnimationFrame(f);
      })();
    },
    draw: function () {
      var u = this, r = u.r, live = r && !r.done;
      if (r && u.sync !== r.id) { u.sync = r.id; u.diff = r.view.diff; if (r.view.bet <= S.limits.maxBet) bet = r.view.bet; }   // a balloon picked up after a reload brings its own settings
      if (r && r.done && (r.view.diff !== u.diff || r.view.bet !== bet)) r = null;
      var v = r && r.view, n = v ? v.pumps : 0, popped = !!(v && v.popped), flown = !!(r && r.done && !popped), d = v ? v.diff : u.diff, p = 1 - u.CH[d] / 100, alive = Math.pow(p, n), hue = Math.round(205 * Math.pow(alive, 0.8));
      var o = '<h1 class="big">Pump</h1><p class="lead">Pump the balloon. Every pump makes it worth more, and any pump might pop it. Cash out while it is still in one piece.</p>';
      if (!live) o += betRow() + '<div class="chips">' + ['easy', 'medium', 'hard'].map(function (k) { return '<button class="chip' + (u.diff === k ? ' on' : '') + '" data-c="pd" data-a="' + k + '"' + (busy ? ' disabled' : '') + '>' + k.charAt(0).toUpperCase() + k.slice(1) + ' <small class="mono" style="opacity:.75">' + u.CH[k] + '% pop chance</small></button>'; }).join('') + '</div>';
      u.hue = hue; u.target = popped ? u.shown : r ? u.size(n) : 0.5;
      o += '<div class="pm"><canvas id="pmFx" width="720" height="440"></canvas>' +
        '<div class="pmstat"><span>Pumps <b>' + n + '</b></span><span>Each pump pops it <b>' + u.CH[d] + '%</b> of the time</span>' + (n ? '<span>Balloons that get this far <b>' + (alive * 100).toFixed(alive < 0.1 ? 1 : 0) + '%</b></span>' : '') + '</div>' +
        '<div class="pmrisk" title="How far you have pushed it"><i style="clip-path:inset(' + Math.round(alive * 100) + '% 0 0 0)"></i></div>' +
        '<div class="pmw' + (popped ? ' gone' : flown ? ' fly' : live && alive < 0.35 ? ' sh2' : live && alive < 0.65 ? ' sh1' : !r ? ' idle' : '') + '"><div class="pmb" id="pmB" style="transform:scale(' + u.shown + ')">' + u.balloon(hue) + '<span class="pmx">' + (n ? X(v.cash / v.bet) + 'x' : '') + '</span></div></div>' +
        (popped ? '<div class="pmpop">POP!</div>' : '') +
        '<div class="pmpump' + (u.kick ? ' go' : '') + '"><svg viewBox="0 0 120 70" aria-hidden="true"><rect x="54" y="0" width="12" height="24" fill="#9aa3b5"/><rect x="22" y="20" width="76" height="44" rx="8" fill="#c41a1a" stroke="#5a0a05" stroke-width="3"/><rect x="30" y="27" width="60" height="9" rx="4" fill="#ff8275" opacity=".55"/><g class="pmh"><rect x="101" y="6" width="6" height="42" fill="#9aa3b5"/><rect x="91" y="0" width="26" height="8" rx="3" fill="#e9edf3"/></g><rect x="10" y="62" width="100" height="8" rx="3" fill="#2c3240"/></svg></div></div>';
      if (r && r.done) o += result(r.payout - r.bet, (popped ? 'It popped on pump ' + v.popAt + '. ' : 'Cashed out after ' + n + (n === 1 ? ' pump. ' : ' pumps. ')) + outcome(r) + (!popped && v.popAt && v.popAt <= 60 ? '. It would have popped on pump ' + v.popAt : ''));
      else if (live) o += '<div class="msg">' + (n ? 'Worth ' + F(v.cash) + ' JBC' : 'Give it the first pump') + ' <small class="mono mute" style="font-size:14px">next pump makes it ' + F(v.next) + '</small></div>';
      else o += '<div class="msg"></div>';
      o += live ? '<div class="row" style="gap:8px"><button class="btn" data-c="pm"' + (busy ? ' disabled' : '') + '>Pump</button><button class="btn ghost" data-c="cash"' + (busy || !n ? ' disabled' : '') + '>Cash out ' + F(v.cash) + ' JBC</button></div>' : '<button class="btn" data-c="start"' + (busy ? ' disabled' : '') + '>Start for ' + bet + ' JBC</button>';
      return o + '<p class="rules">The chance of a pop is the same on every pump, so a big balloon is no more likely to pop on the next pump than a small one. You can also pump with the space bar. The most one balloon can win is ' + S.limits.maxProfit + ' JBC, and it cashes out by itself when it gets there.</p>';
    },
    after: function () {
      var u = this, el = $('pmB'), r = u.r; u.kick = false;
      if (el && u.target !== u.shown) { var t = u.target; u.shown = t; requestAnimationFrame(function () { requestAnimationFrame(function () { var e2 = $('pmB'); if (e2) e2.style.transform = 'scale(' + t + ')'; }); }); }
      if (r && r.done && r.view.popped && u.burstId !== r.id) { u.burstId = r.id; u.burst(u.hue, u.shown); }
      if (r && r.done && !r.view.popped && u.burstId !== r.id) { u.burstId = r.id; if (r.payout >= r.bet * 5) shower('pmFx', 1700); }
    },
    on: function (c, a) {
      var u = this; if (c === 'pd' && u.CH[a]) u.diff = a;
      if (c === 'start') { u.shown = 0.5; play('pump', { bet: bet, diff: u.diff }, function (j) { stepped(u, j); }); }
      if ((c === 'pm' || c === 'cash') && !busy && u.r && !u.r.done) { busy = true; if (c === 'pm') u.kick = true; act(u, { type: c === 'pm' ? 'pump' : 'cash' }).then(function (j) { stepped(u, j); }).catch(fail); }
    }
  };
  document.addEventListener('keydown', function (e) {
    if (cur !== 'pump' || (e.key !== ' ' && e.code !== 'Space') || /^(INPUT|TEXTAREA|SELECT|BUTTON|SUMMARY|A)$/.test(e.target.tagName)) return;
    var b = document.querySelector('.btn[data-c="pm"]'); if (b) { e.preventDefault(); if (!b.disabled) b.click(); }
  });

  /* ---------- Keno ---------- */
  UI.keno = { picks: [], last: null, shown: 0, table: [[], [0, 3.9], [0, 1.8, 4.9], [0, 1, 3, 10], [0, 0.5, 2.1, 6, 27], [0, 0.25, 1.4, 4, 16, 40], [0, 0, 1, 3.5, 7, 18.5, 51], [0, 0, 0.5, 2.8, 4.8, 13.5, 33, 76], [0, 0, 0, 2.2, 3.9, 12.5, 24, 59, 120], [0, 0, 0, 1.5, 3, 8, 16, 44, 89, 200], [0, 0, 0, 1.4, 2.2, 4.4, 8, 18, 49, 120, 295]],
    pay: function (n, k) { return Math.min(bet + S.limits.maxProfit, Math.floor(bet * this.table[n][k] * 100 + 1e-7) / 100); },
    draw: function () {
      var u = this, n = u.picks.length, L = u.last, drawn = L ? L.drawn.slice(0, u.shown) : [], hits = drawn.filter(function (x) { return u.picks.indexOf(x) >= 0; }).length, full = L && u.shown === 10, i, k;
      var o = '<h1 class="big">Keno</h1><p class="lead">Pick up to ten numbers. Ten balls are drawn from the forty, and the more of yours come up, the more you are paid.</p>' + betRow() + '<div class="kgrid">';
      for (i = 1; i <= 40; i++) { var p = u.picks.indexOf(i) >= 0, d = drawn.indexOf(i) >= 0; o += '<button class="kn' + (p && d ? ' hit' : d ? ' miss' : p ? ' on' : '') + '" data-c="kn" data-a="' + i + '"' + (busy ? ' disabled' : '') + '>' + i + '</button>'; }
      o += '</div><div class="row kact"><button class="btn sm ghost" data-c="kq"' + (busy ? ' disabled' : '') + '>Quick pick</button><button class="btn sm ghost" data-c="kc"' + (busy || !n ? ' disabled' : '') + '>Clear</button><span class="mono mute">' + n + ' of 10 picked' + (L ? ', ' + hits + (hits === 1 ? ' hit' : ' hits') + ' so far' : '') + '</span></div>';
      if (n) { o += '<div class="kpay">'; for (k = 0; k <= n; k++) { var m = u.table[n][k]; o += '<div class="' + (m ? '' : 'zero') + (L && hits === k ? ' now' : '') + '"><span>' + k + (k === 1 ? ' hit' : ' hits') + '</span><b>' + (m ? F(u.pay(n, k)) : '0') + '</b></div>'; } o += '</div>'; }
      else o += '<p class="mono mute">Tap numbers on the board, or use Quick pick.</p>';
      o += (full && !busy ? result(L.net, L.hits + (L.hits === 1 ? ' hit. ' : ' hits. ') + L.text) : '<div class="msg"></div>') + '<button class="btn" data-c="go"' + (busy || !n ? ' disabled' : '') + '>Draw for ' + bet + ' JBC</button>';
      return o + '<p class="rules">The boxes show what each number of hits pays in JBC for your bet, stake included. Your numbers stay picked, so you can draw again straight away. One bet can win at most ' + S.limits.maxProfit + ' JBC on top of the stake.</p>';
    },
    on: function (c, a) {
      var u = this, i;
      if (c === 'kn') { a = +a; i = u.picks.indexOf(a); if (i >= 0) u.picks.splice(i, 1); else if (u.picks.length < 10) u.picks.push(a); else return toast('Ten numbers is the most. Tap one of yours to drop it.'); u.last = null; u.shown = 0; }
      if (c === 'kc') { u.picks = []; u.last = null; u.shown = 0; }
      if (c === 'kq') { var size = u.picks.length || 6, pool = []; for (i = 1; i <= 40; i++) pool.push(i); u.picks = []; while (u.picks.length < size) u.picks.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]); u.last = null; u.shown = 0; }
      if (c === 'go' && u.picks.length) { u.last = null; u.shown = 0; play('keno', { bet: bet, picks: u.picks }, function (j) {
        var out = j.round.out; u.last = { drawn: out.drawn, hits: out.hits, net: j.round.payout - j.round.bet, text: outcome(j.round) }; u.shown = 0;
        (function step() { u.shown++; var ball = out.drawn[u.shown - 1]; if (u.picks.indexOf(ball) >= 0) Snd.play('hit', out.drawn.slice(0, u.shown).filter(function (x) { return u.picks.indexOf(x) >= 0; }).length - 1); else Snd.play('pop'); draw(); if (u.shown < 10) later(110, step); else done(j, 200); })();
      }); }
    }
  };

  /* ---------- Wheel ---------- */
  UI.wheel = { risk: 'medium', rot: 0, last: null, fast: false, img: {}, hub: '', wheels: { easy: [1.5, 1.2, 1.2, 0, 1.2, 1.5, 0, 1.2, 0, 1.5, 2, 1.2, 1.2, 1.2, 1.5, 0, 1.2, 0, 1.5, 1.2, 1.2, 0, 1.2, 1.5, 1.2, 0, 0, 1.5, 1.2, 1.2, 2, 1.5, 1.2, 1.2, 0, 0, 1.5, 1.2, 1.2, 0], medium: [0, 0, 2, 1.5, 0, 0, 0, 1.5, 0, 3, 2, 1.5, 0, 0, 0, 1.5, 0, 0, 2, 1.5, 5, 0, 0, 3, 1.5, 0, 2, 1.5, 0, 0, 0, 1.5, 0, 0, 2, 1.5, 3, 0, 0, 1.5], hard: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 5, 0, 0, 0, 0, 0, 0, 20, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 3] },
    col: function (m) { return m >= 20 ? '#f2c14e' : m >= 5 ? '#c41a1a' : m >= 3 ? '#eb6423' : m >= 2 ? '#2f9e5b' : m >= 1.5 ? '#2f6fde' : m > 0 ? '#4a5170' : '#15151b'; },
    face: function (risk) {
      var ok = !document.fonts || document.fonts.check('17px "Bebas Neue"'), key = risk + (ok ? '' : '?'); if (this.img[key]) return this.img[key];
      var c = document.createElement('canvas'); c.width = c.height = 460; var x = c.getContext('2d'), segs = this.wheels[risk], N = segs.length, a = Math.PI * 2 / N, R = 222, i;
      x.translate(230, 230);
      for (i = 0; i < N; i++) {
        var a0 = -Math.PI / 2 + i * a; x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, R, a0, a0 + a); x.closePath(); x.fillStyle = this.col(segs[i]); x.fill(); x.strokeStyle = '#0d0d10'; x.lineWidth = 2; x.stroke();
        if (segs[i]) { x.save(); x.rotate(a0 + a / 2); x.fillStyle = segs[i] >= 20 ? '#111' : '#fff'; x.font = '17px "Bebas Neue",Impact,sans-serif'; x.textAlign = 'right'; x.textBaseline = 'middle'; x.fillText(segs[i] + 'x', R - 9, 1); x.restore(); }
      }
      x.beginPath(); x.arc(0, 0, R, 0, 7); x.strokeStyle = '#f2c14e'; x.lineWidth = 5; x.stroke();
      x.beginPath(); x.arc(0, 0, 84, 0, 7); x.fillStyle = '#0d0d10'; x.fill(); x.lineWidth = 4; x.stroke();
      return (this.img[key] = c);
    },
    at: function () { var a = Math.PI * 2 / 40, r = ((-this.rot) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2); return this.wheels[this.risk][Math.floor(r / a) % 40]; },
    paint: function () {
      var cv = $('whCv'); if (!cv) return; var x = cv.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, 460, 460); x.translate(230, 230); x.rotate(this.rot); x.drawImage(this.face(this.risk), -230, -230); x.setTransform(1, 0, 0, 1, 0, 0);
      if (busy) { var ix = Math.floor((((-this.rot) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2 / 40)); if (ix !== this.ix) { this.ix = ix; Snd.play('tick'); } }
      var h = $('whHub'); if (h) { var t = busy ? this.at() + 'x' : this.hub; if (h.textContent !== t) h.textContent = t; }
    },
    draw: function () {
      var u = this, L = u.last, segs = u.wheels[u.risk], cnt = {}, keys;
      segs.forEach(function (m) { cnt[m] = (cnt[m] || 0) + 1; }); keys = Object.keys(cnt).map(Number).sort(function (a, b) { return b - a; });
      u.hub = L && L.risk === u.risk ? L.mult + 'x' : 'SPIN';
      return '<h1 class="big">Wheel</h1><p class="lead">Pick a wheel and spin. Whatever stops under the pointer multiplies your bet.</p>' + betRow() +
        '<div class="chips">' + ['easy', 'medium', 'hard'].map(function (k) { return '<button class="chip' + (u.risk === k ? ' on' : '') + '" data-c="wr" data-a="' + k + '"' + (busy ? ' disabled' : '') + '>' + k.charAt(0).toUpperCase() + k.slice(1) + ' <small class="mono" style="opacity:.75">up to ' + Math.max.apply(null, u.wheels[k]) + 'x</small></button>'; }).join('') +
        '<button class="chip' + (u.fast ? ' on' : '') + '" data-c="wf"' + (busy ? ' disabled' : '') + '>Fast spins</button></div>' +
        '<div class="wbox"><div class="wptr"></div><canvas id="whCv" width="460" height="460"></canvas><div class="whub' + (L && !busy && L.risk === u.risk ? (L.net > 0 ? ' win' : L.net < 0 ? ' lose' : '') : '') + '" id="whHub"></div></div>' +
        '<div class="wleg">' + keys.map(function (m) { return '<span><i style="background:' + u.col(m) + '"></i>' + (m ? m + 'x' : 'Nothing') + ' <small class="mute">' + cnt[m] + ' of 40</small></span>'; }).join('') + '</div>' +
        (L && !busy ? result(L.net, L.mult + 'x. ' + L.text) : '<div class="msg"></div>') + '<button class="btn" data-c="go"' + (busy ? ' disabled' : '') + '>Spin for ' + bet + ' JBC</button><p class="rules">The wheel has forty equal slices. The list above shows how many of them pay each prize.</p>';
    },
    after: function () { this.paint(); },
    on: function (c, a) {
      var u = this; if (c === 'wr' && u.wheels[a]) u.risk = a; if (c === 'wf') u.fast = !u.fast;
      if (c === 'go') play('wheel', { bet: bet, risk: u.risk }, function (j) {
        var out = j.round.out, a = Math.PI * 2 / 40, full = Math.PI * 2, want = -(out.seg + 0.5) * a + (Math.random() - 0.5) * a * 0.7, from = u.rot;
        var delta = (((want - from) % full) + full) % full + (u.fast ? 2 : 5) * full, dur = u.fast ? 800 : 3200, t0 = performance.now();
        (function loop() {
          var p = Math.min(1, (performance.now() - t0) / dur), e = 1 - Math.pow(1 - p, 4); u.rot = from + delta * e; u.paint();
          if (p < 1) return requestAnimationFrame(loop);
          u.rot = (from + delta) % full; u.last = { mult: out.mult, risk: out.risk, net: j.round.payout - j.round.bet, text: outcome(j.round) }; done(j, 0);
        })();
      });
    }
  };

  /* ---------- Limbo ---------- */
  function X(n) { return n >= 1000 ? Math.round(n).toLocaleString('en-US') : n.toFixed(2); }
  UI.limbo = { target: 2, last: null, hist: [], show: null,
    maxT: function () { return Math.max(1.01, Math.min(1000, Math.floor((S.limits.maxProfit / bet + 1) * 100 + 1e-7) / 100)); },
    setT: function (v) { v = Math.round(Number(v) * 100) / 100; if (isFinite(v) && v > 0) this.target = Math.min(this.maxT(), Math.max(1.01, v)); },
    draw: function () {
      var u = this, mt = u.maxT(), L = u.last, live = u.show !== null; if (u.target > mt) u.target = mt;
      var t = u.target, chance = Math.floor(98000000 / Math.round(t * 100)) / 10000, pay = Math.floor(bet * t * 100 + 1e-7) / 100, dis = busy ? ' disabled' : '';
      return '<h1 class="big">Limbo</h1><p class="lead">Set a target and go. A multiplier is drawn. If it lands on your target or higher, you are paid your target. Low targets hit often, high targets pay big.</p>' + betRow() +
        '<div class="chips">' + [1.5, 2, 3, 5, 10, 21, 50, 100].filter(function (m) { return m <= mt; }).map(function (m) { return '<button class="chip' + (t === m ? ' on' : '') + '" data-c="lt" data-a="' + m + '"' + dis + '>' + m + 'x</button>'; }).join('') + '</div>' +
        '<div class="lbox' + (live || !L ? '' : L.win ? ' win' : ' lose') + '"><div class="lnum" id="lbNum">' + X(live ? u.show : L ? L.result : 1) + 'x</div><div class="ltar">' + (L && !live ? (L.win ? 'Cleared your ' : 'Fell short of your ') + X(L.target) + 'x target' : 'Target ' + X(t) + 'x') + '</div></div>' +
        '<div class="lset"><label>Target multiplier<input type="number" id="lbT" inputmode="decimal" min="1.01" max="' + mt + '" step="0.01" value="' + t.toFixed(2) + '"' + dis + '></label><div><span>Chance to win</span><b>' + chance.toFixed(2) + '%</b></div><div><span>A win pays</span><b>' + F(pay) + ' JBC</b></div></div>' +
        '<div class="lhist">' + u.hist.map(function (h) { return '<span class="' + (h.win ? 'w' : 'l') + '">' + X(h.result) + 'x</span>'; }).join('') + '</div>' +
        (L && !live ? result(L.net, L.text) : '<div class="msg"></div>') + '<button class="btn" data-c="go"' + dis + '>Go for ' + X(t) + 'x</button>' +
        '<p class="rules">Your chance of winning is 98 divided by your target. With a bet of ' + bet + ' JBC the highest target you can set is ' + X(mt) + 'x, because one bet can win at most ' + S.limits.maxProfit + ' JBC.</p>';
    },
    on: function (c, a) {
      var u = this; if (c === 'lt') u.setT(a);
      if (c === 'go') { var el = $('lbT'); if (el) u.setT(el.value); play('limbo', { bet: bet, target: u.target }, function (j) {
        var out = j.round.out, t0 = performance.now(), dur = out.result > 1 ? 520 : 0; u.show = 1; if (dur) Snd.play('rise', dur / 1000);
        (function loop() {
          var p = dur ? Math.min(1, (performance.now() - t0) / dur) : 1, e = 1 - Math.pow(1 - p, 3), el = $('lbNum'); u.show = 1 + (out.result - 1) * e; if (el) el.textContent = X(u.show) + 'x';
          if (p < 1 && cur === 'limbo') return requestAnimationFrame(loop);
          u.show = null; u.last = { result: out.result, target: out.target, win: out.win, net: j.round.payout - j.round.bet, text: outcome(j.round) }; u.hist.unshift({ result: out.result, win: out.win }); u.hist = u.hist.slice(0, 14); done(j, 0);
        })();
      }); }
    }
  };

  /* ---------- Tower ---------- */
  UI.tower = { r: null, diff: 'medium', doors: { easy: 4, medium: 3, hard: 2 },
    ladder: function (doors) { var out = [], m = 0.97, cap = bet + S.limits.maxProfit, k; for (k = 1; k <= 8; k++) { m *= doors / (doors - 1); out.push(Math.min(cap, Math.floor(bet * m * 100 + 1e-7) / 100)); } return out; },
    draw: function () {
      var u = this, r = u.r, live = r && !r.done;
      if (r && u.sync !== r.id) { u.sync = r.id; u.diff = r.view.diff; if (r.view.bet <= S.limits.maxBet) bet = r.view.bet; }   // a climb picked up after a reload brings its own settings
      if (r && r.done && (r.view.diff !== u.diff || r.view.bet !== bet)) r = null;   // settings changed since the last climb: show the new tower
      var v = r && r.view, doors = v ? v.doors : u.doors[u.diff], lad = v ? v.ladder : u.ladder(doors), level = v ? v.path.length : 0, row, t;
      var o = '<h1 class="big">Tower</h1><p class="lead">Climb eight floors. Every floor has one trapped door. Pick a safe one to go up and grow your payout, and cash out before you hit a trap.</p>';
      if (!live) o += betRow() + '<div class="chips">' + ['easy', 'medium', 'hard'].map(function (k) { return '<button class="chip' + (u.diff === k ? ' on' : '') + '" data-c="td" data-a="' + k + '"' + (busy ? ' disabled' : '') + '>' + k.charAt(0).toUpperCase() + k.slice(1) + ' <small class="mono" style="opacity:.75">' + u.doors[k] + ' doors</small></button>'; }).join('') + '</div>';
      o += '<div class="tower' + (r && r.done ? ' over' : '') + '">';
      for (row = 7; row >= 0; row--) {
        o += '<div class="trow' + (live && row === level ? ' cur' : '') + (row < level ? ' past' : '') + '"><span class="tmult">' + F(lad[row]) + '<small>JBC, floor ' + (row + 1) + '</small></span><div class="ttiles">';
        for (t = 0; t < doors; t++) { var picked = v && v.path[row] === t, trap = v && v.traps && v.traps[row] === t, hit = trap && v.hit !== null && row === level; o += '<button class="tt' + (picked ? ' safe' : hit ? ' boom' : trap ? ' boom ghost' : '') + '" data-c="tp" data-a="' + t + '"' + (live && row === level && !busy ? '' : ' disabled') + ' aria-label="Floor ' + (row + 1) + ', door ' + (t + 1) + '">' + (picked ? '&#9670;' : trap ? '&#10005;' : '') + '</button>'; }
        o += '</div></div>';
      }
      o += '</div>';
      if (r && r.done) o += result(r.payout - r.bet, (v.hit !== null ? 'Trapped on floor ' + (level + 1) + '. ' : level === 8 ? 'Top of the tower. ' : 'Cashed out on floor ' + level + '. ') + outcome(r));
      else if (live) o += '<div class="msg">' + (v.cash ? 'Cash out now: ' + F(v.cash) + ' JBC' : 'Pick a door on floor 1') + (level < 8 && v.cash ? ' <small class="mono mute" style="font-size:14px">floor ' + (level + 1) + ' makes it ' + F(lad[level]) + '</small>' : '') + '</div>';
      else o += '<div class="msg"></div>';
      o += live ? '<button class="btn" data-c="cash"' + (busy || !level ? ' disabled' : '') + '>Cash out ' + F(v.cash) + ' JBC</button>' : '<button class="btn" data-c="start"' + (busy ? ' disabled' : '') + '>Start climbing for ' + bet + ' JBC</button>';
      return o + '<p class="rules">Easy has four doors on each floor, medium three and hard two, always with one trap. The amounts on the left are what you walk away with if you cash out on that floor. The most a climb can win is ' + S.limits.maxProfit + ' JBC, and it cashes out by itself when it gets there.</p>';
    },
    on: function (c, a) {
      var u = this; if (c === 'td' && u.doors[a]) u.diff = a;
      if (c === 'start') play('tower', { bet: bet, diff: u.diff }, function (j) { stepped(u, j); });
      if ((c === 'tp' || c === 'cash') && !busy && u.r && !u.r.done) { busy = true; act(u, c === 'tp' ? { type: 'pick', tile: +a } : { type: 'cash' }).then(function (j) { stepped(u, j); }).catch(fail); }
    }
  };

  /* ---------- my stats: the signed-in player's own record ---------- */
  UI.stats = { d: null, game: '', page: 1, key: null, at: 0, err: '',
    fetch: function () {
      var u = this, k = u.game + '|' + u.page; u.key = k; u.at = performance.now();
      get('stats?game=' + encodeURIComponent(u.game) + '&page=' + u.page).then(function (d) { if (u.key !== k) return; if (d.error) throw new Error(d.error); u.d = d; u.err = ''; if (cur === 'stats') draw(); })
        .catch(function (e) { if (e === 0 || u.key !== k) return; u.err = 'Could not load your stats. Try again in a moment.'; if (cur === 'stats') draw(); });
    },
    net: function (n) { n = Math.round(n * 100) / 100; return '<span class="' + (n > 0 ? 'up' : n < 0 ? 'dn' : '') + '">' + (n > 0 ? '+' : '') + F(n) + '</span>'; },
    chart: function (days, last) {
      var by = {}, pts = [], i, t = new Date(last + 'T12:00:00Z'), mx = 1; days.forEach(function (r) { by[r.d] = r; });
      for (i = 29; i >= 0; i--) { var x = new Date(t); x.setUTCDate(x.getUTCDate() - i); var k = x.toISOString().slice(0, 10), r = by[k], n = r ? Math.round((r.paid - r.wagered) * 100) / 100 : 0; pts.push({ k: k, n: n, r: r }); mx = Math.max(mx, Math.abs(n)); }
      return '<svg id="stDays" viewBox="0 0 620 170" role="img" aria-label="Your result per day over the last 30 days"><line x1="0" y1="80" x2="620" y2="80" stroke="#3a3f55"/>' + pts.map(function (p, j) {
        var h = p.n ? Math.max(2, Math.abs(p.n) / mx * 68) : 0, bx = 10 + j * 20;
        return '<g><title>' + p.k + ': ' + (p.r ? p.r.n + ' bets, ' + F(p.r.wagered) + ' wagered, ' + (p.n > 0 ? 'up ' + F(p.n) : p.n < 0 ? 'down ' + F(-p.n) : 'even') : 'no bets') + '</title><rect x="' + bx + '" y="6" width="16" height="148" fill="transparent"/>' + (h ? '<rect x="' + bx + '" y="' + (p.n > 0 ? 80 - h : 80) + '" width="16" height="' + h + '" fill="' + (p.n > 0 ? '#3ecf7a' : '#e5484d') + '"/>' : '<rect x="' + bx + '" y="79" width="16" height="2" fill="#2a2d3a"/>') + (j % 5 === 4 || j === 0 ? '<text x="' + (bx + 8) + '" y="166" text-anchor="middle" fill="#8b8fa3" font-size="10" font-family="monospace">' + p.k.slice(5) + '</text>' : '') + '</g>';
      }).join('') + '</svg>';
    },
    draw: function () {
      var u = this, d = u.d; if (u.key !== u.game + '|' + u.page || performance.now() - u.at > 20000) u.fetch();
      var head = '<h1 class="big">My stats</h1><p class="lead">Every bet you have placed in the casino, added up. Only you can see this page.</p>';
      if (!d) return head + '<p class="mono mute">' + esc(u.err || 'Loading.') + '</p>';
      var T = d.total; if (!T.n) return head + '<div class="msg">No bets yet.</div><p class="rules">Pick a game on the left. Your record shows up here after your first bet.</p>';
      var tile = function (l, v, s) { return '<div><span>' + l + '</span><b>' + v + '</b>' + (s ? '<small>' + s + '</small>' : '') + '</div>'; }, pct = function (a, b) { return b ? (a / b * 100).toFixed(1) + '%' : '0%'; }, fav = d.games.slice().sort(function (a, b) { return b.n - a.n; })[0];
      var span = function (s) { return s.n ? u.net(s.paid - s.wagered) : '0'; }, sub = function (s) { return s.n + (s.n === 1 ? ' bet, ' : ' bets, ') + F(s.wagered) + ' wagered'; };
      return head + (u.err ? '<p class="mono" style="color:var(--red)">' + esc(u.err) + '</p>' : '') + '<div class="stt">' +
        tile('Bets placed', T.n.toLocaleString('en-US'), 'since ' + new Date(T.first).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' })) + tile('JBC wagered', F(T.wagered), F(T.paid) + ' paid back to you') + tile('Overall', u.net(T.paid - T.wagered), 'JBC ' + (T.paid >= T.wagered ? 'ahead' : 'behind')) +
        tile('Bets won', pct(T.wins, T.n), T.wins + ' won, ' + T.pushes + ' bet back, ' + (T.n - T.wins - T.pushes) + ' lost') + tile('Biggest win', '+' + F(T.best), 'JBC profit on one bet') + tile('Best hit', F(T.mult) + 'x', 'highest payout for the bet') +
        tile('Today', span(d.today), sub(d.today)) + tile('Last 7 days', span(d.week), sub(d.week)) + tile('Most played', esc(nameOf(fav.game)), fav.n + (fav.n === 1 ? ' bet' : ' bets')) + '</div>' +
        '<h2 class="sth">Day by day, last 30 days</h2>' + u.chart(d.days, d.day) + '<p class="rules" style="border:0;margin-top:6px;padding-top:0">Green days you finished ahead, red days behind.</p>' +
        '<h2 class="sth">By game</h2><div class="stw"><table class="stb"><thead><tr><th>Game</th><th>Bets</th><th>Wagered</th><th>Paid back</th><th>Result</th><th>Won</th><th>Biggest win</th><th>Best hit</th></tr></thead><tbody>' + d.games.map(function (g) { return '<tr><td>' + esc(nameOf(g.game)) + '</td><td>' + g.n + '</td><td>' + F(g.wagered) + '</td><td>' + F(g.paid) + '</td><td>' + u.net(g.paid - g.wagered) + '</td><td>' + pct(g.wins, g.n) + '</td><td>' + F(g.best) + '</td><td>' + F(g.mult) + 'x</td></tr>'; }).join('') + '</tbody></table></div>' +
        '<h2 class="sth">Every bet</h2><div class="chips"><button class="chip' + (u.game === '' ? ' on' : '') + '" data-c="sg" data-a="">All games</button>' + d.games.map(function (g) { return '<button class="chip' + (u.game === g.game ? ' on' : '') + '" data-c="sg" data-a="' + esc(g.game) + '">' + esc(nameOf(g.game)) + '</button>'; }).join('') + '</div>' +
        '<div class="stw"><table class="stb"><thead><tr><th>Game</th><th>When</th><th>Bet</th><th>Paid</th><th>Result</th><th>Hit</th><th>#</th></tr></thead><tbody>' + (d.rows.map(function (r) { return '<tr><td>' + esc(nameOf(r.game)) + '</td><td>' + new Date(r.at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + '</td><td>' + F(r.bet) + '</td><td>' + F(r.payout) + '</td><td>' + u.net(r.payout - r.bet) + '</td><td>' + (r.bet ? F(Math.floor(r.payout / r.bet * 100) / 100) + 'x' : '') + '</td><td class="mute">' + r.id + '</td></tr>'; }).join('') || '<tr><td colspan="7">No bets on this game.</td></tr>') + '</tbody></table></div>' +
        '<div class="stp"><button class="btn sm ghost" data-c="sp" data-a="' + (d.page - 1) + '"' + (d.page <= 1 ? ' disabled' : '') + '>Newer</button><span>Page ' + d.page + ' of ' + d.pages + ', ' + d.count.toLocaleString('en-US') + (d.count === 1 ? ' bet' : ' bets') + '</span><button class="btn sm ghost" data-c="sp" data-a="' + (d.page + 1) + '"' + (d.page >= d.pages ? ' disabled' : '') + '>Older</button></div>';
    },
    leave: function () { this.at = -1e9; },   // always ask again when the player comes back
    on: function (c, a) { if (c === 'sg') { this.game = a; this.page = 1; } else if (c === 'sp') this.page = Math.max(1, +a || 1); }
  };

  delete UI.slots;   // the old three-reel Slots is retired; Lockdown replaced it
  /* ---------- page ---------- */
  var ORDER = ['roulette', 'blackjack', 'baccarat', 'lockdown', 'scratch', 'plinko', 'keno', 'wheel', 'crash', 'limbo', 'mines', 'tower', 'pump', 'dice', 'highlow', 'coin'];
  function shell() {
    app.innerHTML = '<div class="top"><a class="logo" href="' + HUB + '">CASINO</a><a class="btn sm ghost" href="' + HUB + '">Back to games</a><span class="sp"></span><button class="btn sm ghost" data-c="snd" id="sndBtn" aria-pressed="' + Snd.isOn() + '" title="Turn the casino sounds on or off">' + (Snd.isOn() ? 'Sound on' : 'Sound off') + '</button><span class="bal" id="bal"></span><span class="me"><b>' + esc(S.me.name) + '</b></span></div>' +
      '<div id="banner"></div><div class="cz"><nav class="cnav panel" id="cnav"></nav><main class="cstage panel" id="stage"></main><aside class="cside"><details class="box panel fair bets"><summary><h2>Your last bets</h2></summary><div class="list" id="hist"></div></details>' +
      '<details class="box panel fair"><summary><h2>Provably fair</h2></summary><div id="fair"></div></details></aside></div>';
  }
  function fairUI() {
    var f = S.fair;
    put('fair', '<div class="mono mute" style="font-size:11.500px">Every result is worked out from a secret server seed, your seed and a counter. The fingerprint of the server seed is shown before you bet, so it cannot be changed afterwards.</div><div class="eyebrow" style="margin-top:8px">Server seed fingerprint (SHA-256)</div><code>' + esc(f.serverHash) + '</code><div class="eyebrow">Your seed / bets made with it</div><code>' + esc(f.clientSeed) + ' / ' + f.nonce + '</code>' +
      (f.previous ? '<div class="eyebrow">Last server seed, revealed</div><code>' + esc(f.previous.serverSeed) + '</code><div class="mono mute" style="font-size:11px">Used with seed "' + esc(f.previous.clientSeed) + '" for ' + f.previous.nonces + ' bets. Result = HMAC-SHA256(server seed, "your seed:counter:step").</div>' : '') +
      '<div class="row" style="margin-top:8px;flex-wrap:nowrap"><input class="field" id="cseed" maxlength="40" placeholder="New seed (optional)" style="flex:1;font-size:13px;padding:6px 8px"><button class="btn sm ghost" data-c="rotate">Reveal and renew</button></div>');
  }
  function draw() {
    if (!S) return;
    put('cnav', ORDER.map(function (id) { var g = S.games.filter(function (x) { return x.id === id; })[0]; return g ? '<button class="' + (cur === id ? 'on' : '') + '" data-c="nav" data-a="' + id + '"' + (busy ? ' disabled' : '') + '>' + esc(g.name) + '</button>' : ''; }).join('') + '<button class="' + (cur === 'stats' ? 'on' : '') + '" data-c="nav" data-a="stats"' + (busy ? ' disabled' : '') + '>My stats</button>');
    put('banner', !S.enabled ? '<div class="box panel" style="margin-bottom:12px;border-color:var(--red)"><b style="color:var(--red)">The casino is closed right now.</b> You can look around but bets are off.</div>' : !S.hasAccount ? '<div class="box panel" style="margin-bottom:12px">You do not have a JBC balance yet. Earn JBC on the JBlock servers, then come back.</div>' : !S.houseOk ? '<div class="box panel" style="margin-bottom:12px">The house vault is running low, so some bigger bets may be refused until it fills back up.</div>' : '');
    if (cur !== 'roulette' || !UI.roulette.mounted) { var st = $('stage'); st.__h = null; st.innerHTML = UI[cur].draw(); }
    if (UI[cur].after) UI[cur].after();
    dealMs = window.Cards ? Cards.animate($('stage')) : 0;
  }
  function go(id) { if (busy) return; if (UI[cur].leave) UI[cur].leave(); clearTimers(); cur = id; var st = $('stage'); st.__h = null; st.innerHTML = ''; try { history.replaceState(null, '', '#' + id); } catch (e) {} draw(); }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-c],[data-send],[data-do]'); if (!t || t.disabled || !S) return;
    if (t.dataset.send) { try { UI.roulette.send(JSON.parse(t.dataset.send)); } catch (x) {} return; }
    if (t.dataset.do) { if (cur === 'roulette') Games.roulette.on(t.dataset.do, t.dataset, t, UI.roulette.kit()); return; }
    var c = t.dataset.c, a = t.dataset.a;
    if (c === 'snd') { var sOn = Snd.toggle(); t.textContent = sOn ? 'Sound on' : 'Sound off'; t.setAttribute('aria-pressed', sOn); return; }
    if (c === 'nav') { Snd.play('tick'); return go(a); }
    if (c === 'bet') { bet = +a; Snd.play('chip'); return draw(); }
    if (c === 'kn' || c === 'kq' || c === 'dm' || c === 'mm' || c === 'td' || c === 'wr' || c === 'risk' || c === 'lt') Snd.play('tick');
    if (c === 'rotate') return post('seed', { clientSeed: $('cseed').value }).then(function (f) { S.fair = f; fairUI(); toast('Old seed revealed. A new one is in use.'); }).catch(fail);
    UI[cur].on(c, a); if (cur !== 'roulette') draw();
  });
  document.addEventListener('change', function (e) { if (e.target && e.target.id === 'lbT' && cur === 'limbo' && !busy) { UI.limbo.setT(e.target.value); draw(); } });
  // Holding the Plinko button keeps the balls coming.
  var holdT = 0, holdI = 0;
  function holdStop() { clearTimeout(holdT); clearInterval(holdI); holdT = holdI = 0; }
  document.addEventListener('pointerdown', function (e) {
    var t = e.target.closest && e.target.closest('[data-c="drop"]'); if (!t || cur !== 'plinko' || (e.button && e.button !== 0)) return;
    holdStop(); holdT = setTimeout(function () { holdI = setInterval(function () { if (cur !== 'plinko') return holdStop(); UI.plinko.drop(); }, 160); }, 320);
  });
  ['pointerup', 'pointercancel'].forEach(function (n) { document.addEventListener(n, holdStop); }); window.addEventListener('blur', holdStop);
  document.addEventListener('contextmenu', function (e) { if (holdT && e.target.closest && e.target.closest('[data-c="drop"]')) e.preventDefault(); });
  function load(keep) {
    return get('state').then(function (s) {
      var gone = false;
      STEPPED.forEach(function (g) { var u = UI[g]; if (u.r && !u.r.done && (!s.open || s.open.id !== u.r.id)) { u.r = null; gone = true; if (u.poll) clearInterval(u.poll); } });   // a round this page thought was running is over on the server
      if (gone && keep) toast('That round was already over. It is in your last bets with the result.');
      S = s; if (!keep) { shell(); var h = (location.hash || '').slice(1); if (UI[h]) cur = h; }
      if (s.open && UI[s.open.game]) { cur = s.open.game; UI[cur].r = s.open; if (cur === 'crash') UI.crash.t0 = performance.now() - s.open.view.elapsed; } // resume an unfinished round
      bet = Math.min(bet, s.limits.maxBet); setBal(s.balance); fairUI(); refreshHist(); draw();
    });
  }
  load().catch(function (e) { if (e) app.innerHTML = '<p class="mono">Could not load the casino. Refresh to try again.</p>'; });
  // Safety net: every 15 seconds, and whenever the tab comes back, compare this page with the server. If they disagree about
  // which round is open, or about the balance while nothing is being played, the server wins and the page is redrawn.
  function check() {
    if (!S || busy || document.hidden || performance.now() < quietUntil) return;
    get('state').then(function (s) {
      if (busy || performance.now() < quietUntil) return;
      var mine = liveRound(), theirs = s.open ? s.open.id : 0;
      if ((mine ? mine.id : 0) !== theirs) return resync();
      if (!mine && Math.abs(s.balance - S.balance) > 0.001) { setBal(s.balance); refreshHist(); }
      S.limits = s.limits; S.enabled = s.enabled; S.houseOk = s.houseOk;
    }).catch(function () {});
  }
  setInterval(check, 15000); document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); }); window.addEventListener('online', check);
})();
