/* JBlock: Snitch. Shared rules engine. Runs in Node (server) and in the browser (practice mode). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SnitchEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var LOCS = ['medic', 'cage', 'vip', 'armory'];
  var LOC_NAMES = { medic: 'Medic', cage: 'Big Cage', vip: 'VIP Room', armory: 'Armory' };
  // players -> snitches (s), crew size (c)
  var TABLE = {
    5: { s: 1, c: 3 }, 6: { s: 2, c: 2 }, 7: { s: 2, c: 2 },
    8: { s: 2, c: 3 }, 9: { s: 3, c: 2 }, 10: { s: 3, c: 3 }
  };
  var GOAL = 3;
  var WARRANTS = 4;
  var MIN_P = 5, MAX_P = 10;
  var T = { roles: 20000, plan: 75000, tips: 35000, reveal: 10500, vote: 50000, voteResult: 7000, guess: 35000 };
  var BOT_NAMES = ['Knuckles', 'Shiv', 'Tiny', 'Smokes', 'Lefty', 'Preacher', 'Ghost', 'Rook', 'Dutch', 'Mouse', 'Viper', 'Brick', 'Sarge', 'Ace'];

  var realClock = {
    now: function () { return Date.now(); },
    set: function (fn, ms) { return setTimeout(fn, ms); },
    clear: function (h) { clearTimeout(h); }
  };

  function createRoom(opts) {
    opts = opts || {};
    var clock = opts.clock || realClock;
    var rng = opts.rng || Math.random;
    var emit = opts.emit || function () {};
    var fast = !!opts.fast;

    var S = {
      code: opts.code || 'LOCAL', players: [], hostId: null, phase: 'lobby', round: 0,
      settings: { talk: 75, lifer: true },
      breakout: 0, burns: 0, warrants: WARRANTS, history: [], chat: [], chatSeq: 0,
      cur: null, deadline: 0, phaseTotal: 0, winner: null, reason: null, guess: null,
      scPtr: -1, pendingReason: null, botSeq: 0
    };
    var timer = null, botTimers = [];

    function P(id) { for (var i = 0; i < S.players.length; i++) if (S.players[i].id === id) return S.players[i]; return null; }
    function alive() { return S.players.filter(function (p) { return p.alive; }); }
    function rand(a) { return a[Math.floor(rng() * a.length)]; }
    function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
    function isAuto(p) { return p.bot || !p.connected; }
    function isSnitch(id) { var p = P(id); return !!p && p.role === 'snitch'; }
    function cfg() { return TABLE[Math.max(MIN_P, Math.min(MAX_P, S.players.length))]; }

    function setPhase(phase, ms, onTimeout) {
      if (timer) { clock.clear(timer); timer = null; }
      botTimers.forEach(function (h) { clock.clear(h); }); botTimers = [];
      S.phase = phase; S.phaseTotal = ms || 0;
      S.deadline = ms ? clock.now() + ms : 0;
      if (ms && onTimeout) timer = clock.set(function () { timer = null; onTimeout(); }, ms);
    }
    function botDo(fn, min, max) {
      var ph = S.phase, rd = S.round;
      botTimers.push(clock.set(function () { if (S.phase === ph && S.round === rd) fn(); }, fast ? 0 : min + rng() * (max - min)));
    }
    function broadcast() {
      S.players.forEach(function (p) { if (!p.bot && p.connected) emit(p.id, viewFor(p.id)); });
    }
    function say(id, text, sys, chan) {
      var p = id ? P(id) : null;
      var ch = chan || ((!p || sys || S.phase === 'lobby' || S.phase === 'end' || p.alive) ? 'all' : 'hole');
      S.chat.push({ n: ++S.chatSeq, from: id || null, name: p ? p.name : '', text: String(text).slice(0, 200), ch: ch, sys: !!sys });
      if (S.chat.length > 150) S.chat.shift();
    }
    function botSay(id, text, min, max) {
      if (fast) return;
      botDo(function () { var p = P(id); if (p && isAuto(p) && p.bot) { say(id, text); broadcast(); } }, min, max);
    }

    /* ---------- lobby ---------- */
    function uniqueName(name) {
      name = String(name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 20) || 'Inmate';
      var base = name, k = 2;
      while (S.players.some(function (p) { return p.name.toLowerCase() === name.toLowerCase(); })) name = base.slice(0, 14) + ' ' + (k++);
      return name;
    }
    function join(id, name, o) {
      var p = P(id);
      if (p) { p.connected = true; broadcast(); return { ok: true }; }
      if (S.phase !== 'lobby') return { ok: false, error: 'That game already started.' };
      if (S.players.length >= MAX_P) return { ok: false, error: 'Room is full.' };
      p = { id: id, name: uniqueName(name), avatar: (o && o.avatar) || '', bot: !!(o && o.bot), connected: true, role: null, alive: true };
      S.players.push(p);
      if (!S.hostId && !p.bot) S.hostId = id;
      broadcast();
      return { ok: true };
    }
    function fixHost() {
      var h = P(S.hostId);
      if (h && h.connected && !h.bot) return;
      var n = S.players.filter(function (p) { return !p.bot && p.connected; })[0];
      S.hostId = n ? n.id : null;
    }
    function leave(id) {
      var p = P(id); if (!p) return;
      if (S.phase === 'lobby') S.players = S.players.filter(function (x) { return x.id !== id; });
      else p.connected = false;
      fixHost(); broadcast();
    }
    function setConnected(id, on) {
      var p = P(id); if (!p) return;
      if (!on && S.phase === 'lobby') return leave(id);
      p.connected = !!on; fixHost(); broadcast();
    }
    function humansConnected() { return S.players.filter(function (p) { return !p.bot && p.connected; }).length; }

    /* ---------- flow ---------- */
    function start() {
      var n = S.players.length, c = cfg();
      var order = shuffle(S.players.map(function (p) { return p.id; }));
      S.players.forEach(function (p) { p.role = 'inmate'; p.alive = true; });
      for (var i = 0; i < c.s; i++) P(order[i]).role = 'snitch';
      if (S.settings.lifer && n >= 7) P(order[c.s]).role = 'lifer';
      S.round = 0; S.breakout = 0; S.burns = 0; S.warrants = WARRANTS; S.history = [];
      S.winner = null; S.reason = null; S.guess = null; S.pendingReason = null;
      S.scPtr = Math.floor(rng() * n) - 1;
      S.cur = { ready: {} };
      say(null, 'Roles are dealt. ' + (c.s === 1 ? 'One snitch is' : c.s + ' snitches are') + ' in the block.', true);
      setPhase('roles', fast ? 1 : T.roles, startRound);
      broadcast();
    }
    function startRound() {
      S.round++;
      var n = S.players.length, guard = 0;
      do { S.scPtr = (S.scPtr + 1) % n; } while (!S.players[S.scPtr].alive && ++guard < n * 2);
      var sc = S.players[S.scPtr].id;
      S.cur = {
        sc: sc, crewSize: Math.min(cfg().c, alive().length - 1), loc: null, crew: [], briefs: {}, decoy: null,
        tips: {}, ready: {}, votes: {}, guesses: {}, raid: null, outcome: null, hive: null, claims: {}, scClaim: null
      };
      setPhase('plan', T.plan, function () { applyPlan(botPlan(sc)); });
      if (isAuto(P(sc))) botDo(function () { applyPlan(botPlan(sc)); }, 2500, 5500);
      broadcast();
    }
    function validPlan(a) {
      var c = S.cur;
      if (!a || LOCS.indexOf(a.loc) < 0 || !Array.isArray(a.crew) || a.crew.length !== c.crewSize) return false;
      var seen = {};
      for (var i = 0; i < a.crew.length; i++) {
        var p = P(a.crew[i]);
        if (!p || !p.alive || p.id === c.sc || seen[p.id]) return false;
        seen[p.id] = 1;
      }
      if (a.decoy) {
        if (!seen[a.decoy.id] || LOCS.indexOf(a.decoy.loc) < 0 || a.decoy.loc === a.loc) return false;
      }
      return true;
    }
    function applyPlan(a) {
      var c = S.cur;
      c.loc = a.loc; c.crew = a.crew.slice();
      c.decoy = a.decoy ? { id: a.decoy.id, loc: a.decoy.loc } : null;
      c.crew.forEach(function (id) { c.briefs[id] = (c.decoy && c.decoy.id === id) ? c.decoy.loc : c.loc; });
      var live = alive().filter(function (p) { return !isAuto(p); }).length;
      setPhase('talk', fast ? 1 : (live ? S.settings.talk * 1000 : 3500), enterTips);
      var scp = P(c.sc);
      if (scp.bot) botSay(c.sc, rand(['Crew is briefed. Keep it quiet.', 'You know where to go. Nobody talks.', 'If this one burns, I know exactly who to look at.']), 1200, 3000);
      if (!fast) {
        c.crew.forEach(function (id) {
          if (P(id).bot && rng() < 0.5) botDo(function () { if (P(id).alive && doClaim(id, c.briefs[id])) broadcast(); }, 2500, 9000);
        });
        if (humanSnitch()) alive().forEach(function (p) {
          if (p.role !== 'snitch' || !p.bot) return;
          if (p.id === c.sc) say(p.id, 'I am calling this one. The stash is in the ' + LOC_NAMES[c.loc] + '.', false, 'snitch');
          else if (c.briefs[p.id]) say(p.id, 'I was told ' + LOC_NAMES[c.briefs[p.id]] + '. Could be bait.', false, 'snitch');
          else say(p.id, 'No intel for me this round.', false, 'snitch');
        });
      }
      broadcast();
    }
    function humanSnitch() { return alive().some(function (p) { return p.role === 'snitch' && !isAuto(p); }); }
    function doClaim(id, loc) {
      var c = S.cur;
      if (!c || !c.crew || c.crew.indexOf(id) < 0 || c.claims[id]) return false;
      if (['talk', 'tips', 'reveal', 'vote'].indexOf(S.phase) < 0) return false;
      c.claims[id] = { loc: loc, pre: S.phase === 'talk' || S.phase === 'tips' };
      say(null, P(id).name + ' goes on record: told ' + LOC_NAMES[loc] + '.', true);
      return true;
    }
    function doScClaim(id, target, loc) {
      var c = S.cur, h = S.history[S.history.length - 1];
      if (!c || c.sc !== id || c.scClaim || !h || h.round !== S.round) return false;
      if (S.phase !== 'reveal' && S.phase !== 'vote') return false;
      if (target) {
        if (c.crew.indexOf(target) < 0 || LOCS.indexOf(loc) < 0) return false;
        c.scClaim = { id: target, loc: loc };
        say(null, P(id).name + ' goes on record: fed ' + P(target).name + ' a fake room, ' + LOC_NAMES[loc] + '.', true);
        if (h.outcome === 'empty' && h.raid === loc) h.accuse = target;
      } else {
        c.scClaim = { none: true };
        say(null, P(id).name + ' goes on record: no decoy, the whole crew heard the truth.', true);
      }
      h.scClaim = c.scClaim;
      return true;
    }
    function enterTips() {
      var c = S.cur;
      setPhase('tips', T.tips, resolve);
      c.hive = hive();
      if (!fast && humanSnitch()) {
        var lead = alive().filter(function (p) { return p.role === 'snitch' && p.bot; })[0];
        if (lead) say(lead.id, c.hive === 'quiet' ? 'I am staying quiet this round.' : 'I am tipping the ' + LOC_NAMES[c.hive] + '.', false, 'snitch');
      }
      // only snitches act at lights out; inmates just wait
      c.tipsMin = clock.now() + (fast ? 0 : 8000);
      alive().forEach(function (p) {
        if (!isAuto(p) || p.role !== 'snitch') return;
        botDo(function () {
          if (c.tips[p.id]) return;
          c.tips[p.id] = c.hive;
          checkTips();
        }, 1500, 6500);
      });
      broadcast();
    }
    function checkTips() {
      var c = S.cur, rd = S.round;
      var allIn = alive().every(function (p) { return p.role !== 'snitch' || c.tips[p.id]; });
      if (allIn) {
        // never end before the minimum, so the length of the night says nothing about who acted
        var wait = c.tipsMin - clock.now();
        if (wait <= 0) return resolve();
        if (!c.tipsWait) { c.tipsWait = 1; botTimers.push(clock.set(function () { if (S.phase === 'tips' && S.round === rd) resolve(); }, wait)); }
      }
      broadcast();
    }
    function resolve() {
      var c = S.cur, cnt = {}, best = 0, picks = [];
      alive().forEach(function (p) {
        var t = c.tips[p.id];
        if (p.role === 'snitch' && t && t !== 'quiet') cnt[t] = (cnt[t] || 0) + 1;
      });
      Object.keys(cnt).forEach(function (k) { if (cnt[k] > best) { best = cnt[k]; picks = [k]; } else if (cnt[k] === best) picks.push(k); });
      c.raid = (picks.length && S.warrants > 0) ? rand(picks) : null;
      if (c.raid) S.warrants--;
      if (c.raid && c.raid === c.loc) { c.outcome = 'burn'; S.burns++; }
      else { c.outcome = c.raid ? 'empty' : 'clean'; S.breakout++; }
      var h = {
        round: S.round, sc: c.sc, crew: c.crew.slice(), real: c.loc, raid: c.raid, outcome: c.outcome,
        briefs: c.briefs, decoy: c.decoy ? c.decoy.id : null, tips: c.tips, shanked: null, votes: null, accuse: null, claims: c.claims, scClaim: null
      };
      S.history.push(h);
      setPhase('reveal', fast ? 1 : T.reveal, afterReveal);
      var scp = P(c.sc);
      if (scp.bot && scp.alive && c.decoy && c.raid === c.decoy.loc) h.accuse = c.decoy.id;
      if (!fast) {
        if (scp.bot && scp.alive) botDo(function () {
          // loyal callers tell the truth about their decoy; snitch callers only admit one they planted on an inmate
          var d = c.decoy && (scp.role !== 'snitch' || !isSnitch(c.decoy.id)) ? c.decoy : null;
          if (doScClaim(c.sc, d ? d.id : null, d ? d.loc : null)) broadcast();
        }, 6500, 8200);
        c.crew.forEach(function (id) {
          var p = P(id); if (!p.bot || !p.alive) return;
          var told = c.briefs[id];
          if (p.role === 'snitch' && told !== c.loc) told = c.loc; // a snitch covers a decoy, unless already on record
          botDo(function () { if (doClaim(id, told)) broadcast(); }, 6800, 9800);
        });
      }
      broadcast();
    }
    function afterReveal() {
      if (S.burns >= GOAL) return end('snitches', 'burns');
      if (S.breakout >= GOAL) return inmateWin('breakout');
      if (S.burns + S.warrants < GOAL) return inmateWin('warrants');
      if (S.cur.raid) return enterVote();
      startRound();
    }
    function enterVote() {
      var c = S.cur; c.votes = {};
      setPhase('vote', T.vote, tally);
      alive().forEach(function (p) {
        if (!isAuto(p)) return;
        botDo(function () {
          if (c.votes[p.id]) return;
          var v = botVote(p.id);
          c.votes[p.id] = v;
          if (v !== 'skip' && p.bot && !fast && rng() < 0.5) say(p.id, rand(['My vote is on ', 'I say we shank ', 'It has to be ']) + P(v).name + '.');
          checkVotes();
        }, 3000, 9000);
      });
      broadcast();
    }
    function checkVotes() {
      if (alive().every(function (p) { return S.cur.votes[p.id]; })) tally(); else broadcast();
    }
    function tally() {
      var c = S.cur, cnt = {}, n = alive().length, target = null;
      alive().forEach(function (p) { var v = c.votes[p.id]; if (v && v !== 'skip') cnt[v] = (cnt[v] || 0) + 1; });
      Object.keys(cnt).forEach(function (k) { if (cnt[k] > n / 2) target = k; });
      var h = S.history[S.history.length - 1];
      h.votes = c.votes;
      if (target) {
        var p = P(target); p.alive = false;
        h.shanked = { id: target, role: p.role };
        say(null, p.name + ' goes to Isolation. ' + (p.role === 'snitch' ? 'They were a SNITCH.' : 'They were loyal.'), true);
      } else say(null, 'No majority. Nobody goes to Isolation.', true);
      setPhase('voteResult', fast ? 1 : T.voteResult, afterVote);
      broadcast();
    }
    function afterVote() {
      var a = alive();
      if (!a.some(function (p) { return p.role === 'snitch'; })) return inmateWin('caught');
      if (!a.some(function (p) { return p.role !== 'snitch'; }) || a.length < 2) return end('snitches', 'wipeout');
      startRound();
    }
    function inmateWin(reason) {
      var hasLifer = S.players.some(function (p) { return p.role === 'lifer'; });
      if (!hasLifer) return end('inmates', reason);
      S.pendingReason = reason; S.cur.guesses = {};
      setPhase('guess', fast ? 1 : T.guess, tallyGuess);
      S.players.forEach(function (p) {
        if (p.role !== 'snitch' || !isAuto(p)) return;
        botDo(function () { if (!S.cur.guesses[p.id]) { S.cur.guesses[p.id] = botGuess(); checkGuess(); } }, 3000, 8000);
      });
      if (fast) { S.players.forEach(function (p) { if (p.role === 'snitch') S.cur.guesses[p.id] = botGuess(); }); return tallyGuess(); }
      broadcast();
    }
    function checkGuess() {
      var sn = S.players.filter(function (p) { return p.role === 'snitch' && (p.bot || p.connected); });
      if (sn.every(function (p) { return S.cur.guesses[p.id]; })) tallyGuess(); else broadcast();
    }
    function tallyGuess() {
      var cnt = {}, best = 0, picks = [], g = S.cur.guesses;
      Object.keys(g).forEach(function (k) { cnt[g[k]] = (cnt[g[k]] || 0) + 1; });
      Object.keys(cnt).forEach(function (k) { if (cnt[k] > best) { best = cnt[k]; picks = [k]; } else if (cnt[k] === best) picks.push(k); });
      var target = picks.length ? rand(picks) : null;
      var ok = !!target && P(target).role === 'lifer';
      S.guess = { target: target, correct: ok };
      if (ok) end('snitches', 'lifer'); else end('inmates', S.pendingReason);
    }
    function end(winner, reason) {
      S.winner = winner; S.reason = reason;
      setPhase('end', 0);
      broadcast();
      if (opts.onEnd) opts.onEnd(S);
    }
    function again() {
      setPhase('lobby', 0);
      S.players = S.players.filter(function (p) { return p.bot || p.connected; });
      S.players.forEach(function (p) { p.role = null; p.alive = true; });
      S.round = 0; S.history = []; S.cur = null; S.winner = null; S.breakout = 0; S.burns = 0; S.warrants = WARRANTS; S.guess = null;
      fixHost(); broadcast();
    }

    /* ---------- bots ---------- */
    function susp(v) {
      var me = P(v), sc = {};
      S.players.forEach(function (p) { sc[p.id] = 0; });
      S.history.forEach(function (h) {
        if (h.outcome === 'burn') {
          [h.sc].concat(h.crew).forEach(function (id) {
            var w = id === h.sc ? 0.8 : 1;
            if (h.sc === v && h.decoy === id) w = 0;
            sc[id] += w;
          });
        } else if (h.outcome === 'empty') {
          if (h.sc === v && h.decoy && h.briefs[h.decoy] === h.raid) sc[h.decoy] += 3;
          else if (h.accuse && h.sc !== v) { if (h.accuse !== v) sc[h.accuse] += 1.8; sc[h.sc] += (h.accuse === v ? 1.5 : 0.4); }
          else h.crew.forEach(function (id) { sc[id] += 0.15; });
        } else {
          h.crew.forEach(function (id) { sc[id] -= 0.35; }); sc[h.sc] -= 0.2;
        }
        if (h.scClaim && h.sc !== v) {
          h.crew.forEach(function (id) {
            var cl = h.claims[id]; if (!cl || id === v) return;
            var said = h.scClaim.id === id ? h.scClaim.loc : h.real;
            if (cl.loc !== said) { sc[id] += 0.6; sc[h.sc] += 0.6; } // caller and crew member contradict each other
          });
        }
        if (h.votes && h.shanked && h.shanked.role !== 'snitch') {
          Object.keys(h.votes).forEach(function (voter) { if (h.votes[voter] === h.shanked.id) sc[voter] += 0.3; });
        }
      });
      if (me && me.role === 'lifer') S.players.forEach(function (p) { if (p.role === 'snitch') sc[p.id] += 1.2; });
      return sc;
    }
    function botPlan(scId) {
      var me = P(scId), c = S.cur, sc = susp(scId);
      var others = alive().filter(function (p) { return p.id !== scId; });
      var loc = rand(LOCS), decoy = null, crew;
      var keyed = others.map(function (p) {
        var k = sc[p.id] + rng() * 0.5;
        if (me.role === 'snitch') k = sc[p.id] * 0.5 + rng() * 1.2;
        return { id: p.id, k: k };
      }).sort(function (a, b) { return a.k - b.k; });
      crew = keyed.slice(0, c.crewSize).map(function (x) { return x.id; });
      var fake = rand(LOCS.filter(function (l) { return l !== loc; }));
      if (me.role === 'snitch') {
        var inm = crew.filter(function (id) { return !isSnitch(id); });
        if (inm.length && rng() < 0.3) decoy = { id: rand(inm), loc: fake };
      } else if (crew.length) {
        var worst = crew.slice().sort(function (a, b) { return sc[b] - sc[a]; })[0];
        if (rng() < (sc[worst] >= 0.9 ? 0.85 : 0.45)) decoy = { id: sc[worst] >= 0.9 ? worst : rand(crew), loc: fake };
      }
      return { loc: loc, crew: crew, decoy: decoy };
    }
    function hive() {
      var c = S.cur;
      var sn = alive().filter(function (p) { return p.role === 'snitch'; });
      if (!sn.length || S.warrants <= 0) return 'quiet';
      var need = GOAL - S.burns, desperate = S.breakout >= GOAL - 1, noSlack = S.warrants <= need;
      var certain = null, briefs = [];
      sn.forEach(function (p) { if (p.id === c.sc) certain = c.loc; else if (c.briefs[p.id]) briefs.push(c.briefs[p.id]); });
      if (!certain && briefs.length >= 2) {
        var cnt = {}; briefs.forEach(function (b) { cnt[b] = (cnt[b] || 0) + 1; });
        Object.keys(cnt).forEach(function (k) { if (cnt[k] >= 2) certain = k; });
      }
      if (certain) return (desperate || rng() < (S.burns === 2 ? 0.95 : 0.72)) ? certain : 'quiet';
      if (briefs.length) return (desperate || rng() < (noSlack ? 0.45 : 0.62)) ? rand(briefs) : 'quiet';
      return desperate ? rand(LOCS) : 'quiet';
    }
    function botVote(id) {
      var me = P(id), sc = susp(id);
      var others = alive().filter(function (p) { return p.id !== id; });
      var ranked = others.map(function (p) { return { id: p.id, k: sc[p.id] + rng() * 0.2, sn: p.role === 'snitch' }; }).sort(function (a, b) { return b.k - a.k; });
      if (!ranked.length) return 'skip';
      if (me.role === 'snitch') {
        var top = ranked[0];
        if (top.sn && top.k >= 2.5 && rng() < 0.5) return top.id;
        var inm = ranked.filter(function (r) { return !r.sn; })[0];
        return inm && inm.k >= 0.9 ? inm.id : 'skip';
      }
      return ranked[0].k >= 1.7 ? ranked[0].id : 'skip';
    }
    function botGuess() {
      var pool = [];
      S.players.forEach(function (p) {
        if (p.role === 'snitch') return;
        var w = 1;
        S.history.forEach(function (h) {
          if (h.sc === p.id && h.outcome === 'clean' && !h.crew.some(isSnitch)) w += 2;
          if (h.votes && h.shanked && h.shanked.role === 'snitch' && h.votes[p.id] === h.shanked.id) w += 1;
        });
        for (var i = 0; i < w; i++) pool.push(p.id);
      });
      return rand(pool);
    }

    /* ---------- actions ---------- */
    function act(id, a) {
      var p = P(id), c = S.cur;
      if (!p || !a || typeof a.type !== 'string') return;
      var host = id === S.hostId;
      switch (a.type) {
        case 'chat':
          var txt = String(a.text || '').replace(/[\u0000-\u001f]/g, ' ').trim();
          if (!txt) return;
          if (a.ch === 'snitch') {
            if (S.phase === 'lobby' || S.phase === 'end' || p.role !== 'snitch' || !p.alive) return;
            say(id, txt, false, 'snitch');
          } else say(id, txt);
          broadcast();
          return;
        case 'claim':
          if (p.alive && LOCS.indexOf(a.loc) >= 0 && doClaim(id, a.loc)) broadcast();
          return;
        case 'scClaim':
          if (p.alive && doScClaim(id, a.id || null, a.loc)) broadcast();
          return;
        case 'addBot':
          if (host && S.phase === 'lobby' && S.players.length < MAX_P) {
            var free = BOT_NAMES.filter(function (n) { return !S.players.some(function (x) { return x.name === n; }); });
            join('bot' + (++S.botSeq) + '_' + Math.floor(rng() * 1e6), rand(free.length ? free : BOT_NAMES), { bot: true });
          }
          return;
        case 'kick':
          if (host && S.phase === 'lobby' && a.id !== id && P(a.id)) {
            if (opts.onKick && !P(a.id).bot) opts.onKick(a.id);
            S.players = S.players.filter(function (x) { return x.id !== a.id; }); broadcast();
          }
          return;
        case 'settings':
          if (host && S.phase === 'lobby') {
            if ([45, 75, 120, 180].indexOf(a.talk) >= 0) S.settings.talk = a.talk;
            if (typeof a.lifer === 'boolean') S.settings.lifer = a.lifer;
            broadcast();
          }
          return;
        case 'start':
          if (host && S.phase === 'lobby' && S.players.length >= MIN_P && S.players.length <= MAX_P) start();
          return;
        case 'again':
          if (host && S.phase === 'end') again();
          return;
        case 'ready':
          if (S.phase === 'roles') {
            c.ready[id] = 1;
            if (S.players.every(function (x) { return isAuto(x) || c.ready[x.id]; })) startRound(); else broadcast();
          } else if (S.phase === 'talk' && p.alive) {
            c.ready[id] = 1;
            if (alive().every(function (x) { return isAuto(x) || c.ready[x.id]; })) enterTips(); else broadcast();
          }
          return;
        case 'plan':
          if (S.phase === 'plan' && id === c.sc && validPlan(a)) applyPlan(a);
          return;
        case 'tip':
          if (S.phase === 'tips' && p.alive && p.role === 'snitch' && (LOCS.indexOf(a.choice) >= 0 || a.choice === 'quiet')) { c.tips[id] = a.choice; checkTips(); }
          return;
        case 'vote':
          if (S.phase === 'vote' && p.alive && !c.votes[id]) {
            var t = a.target === 'skip' ? null : P(a.target);
            if (a.target === 'skip' || (t && t.alive && t.id !== id)) { c.votes[id] = a.target; checkVotes(); }
          }
          return;
        case 'guess':
          if (S.phase === 'guess' && p.role === 'snitch') {
            var g = P(a.target);
            if (g && g.role !== 'snitch') { c.guesses[id] = g.id; checkGuess(); }
          }
          return;
      }
    }

    /* ---------- views ---------- */
    function viewFor(id) {
      var me = P(id) || {}, c = S.cur, over = S.phase === 'end';
      var seesSnitches = me.role === 'snitch' || me.role === 'lifer';
      var conf = cfg();
      var v = {
        code: S.code, phase: S.phase, round: S.round, hostId: S.hostId, settings: S.settings,
        breakout: S.breakout, burns: S.burns, warrants: S.warrants, goal: GOAL, warrantsMax: WARRANTS,
        remaining: S.deadline ? Math.max(0, S.deadline - clock.now()) : 0, phaseTotal: S.phaseTotal,
        config: { snitches: conf.s, crew: conf.c, lifer: S.settings.lifer && S.players.length >= 7, min: MIN_P, max: MAX_P },
        winner: S.winner, reason: S.reason, guess: over ? S.guess : null
      };
      v.players = S.players.map(function (p) {
        var role = null;
        if (over || p.id === id || !p.alive && S.phase !== 'lobby') role = p.role;
        else if (seesSnitches && p.role === 'snitch') role = 'snitch';
        var done = false;
        if (c) {
          if (S.phase === 'roles' || S.phase === 'talk') done = !!(c.ready && c.ready[p.id]);
          else if (S.phase === 'vote') done = !!c.votes[p.id];
          else if (S.phase === 'guess') done = !!(c.guesses && c.guesses[p.id]);
        }
        return { id: p.id, name: p.name, avatar: p.avatar || '', bot: p.bot, connected: p.connected, alive: p.alive, role: role, done: done };
      });
      v.you = { id: id, role: me.role || null, alive: !!me.alive, host: id === S.hostId };
      if (c && c.sc) {
        var planned = S.phase !== 'plan';
        v.cur = { sc: c.sc, crewSize: c.crewSize, crew: planned ? c.crew : [], claims: c.claims || {}, scClaim: c.scClaim || null };
        if (planned) {
          if (c.briefs[id]) v.you.brief = c.briefs[id];
          if (c.sc === id) v.you.plan = { loc: c.loc, decoy: c.decoy };
        }
        if (S.phase === 'tips') {
          v.you.tip = c.tips[id] || null;
          if (me.role === 'snitch') {
            v.you.mateTips = {};
            S.players.forEach(function (p) { if (p.role === 'snitch' && p.alive && p.id !== id) v.you.mateTips[p.id] = c.tips[p.id] || null; });
          }
        }
        if (S.phase === 'vote') v.you.vote = c.votes[id] || null;
        if (S.phase === 'guess') v.you.guess = (c.guesses && c.guesses[id]) || null;
      }
      v.history = S.history.map(function (h) {
        var o = { round: h.round, sc: h.sc, crew: h.crew, real: h.real, raid: h.raid, outcome: h.outcome, shanked: h.shanked, accuse: h.accuse, claims: h.claims, scClaim: h.scClaim, votes: h.shanked !== null || h.votes ? h.votes : null };
        if (h.briefs[id]) o.myBrief = h.briefs[id];
        if (h.sc === id || over) { o.briefs = h.briefs; o.decoy = h.decoy; }
        if (over) o.tips = h.tips;
        return o;
      });
      var inHole = me.alive === false || over;
      var seesLine = me.role === 'snitch' || over;
      v.chat = S.chat.filter(function (m) { return m.ch === 'all' || (m.ch === 'hole' && inHole) || (m.ch === 'snitch' && seesLine); }).slice(-80);
      return v;
    }

    return {
      state: S, join: join, leave: leave, setConnected: setConnected, act: act, viewFor: viewFor,
      humansConnected: humansConnected,
      destroy: function () { if (timer) clock.clear(timer); botTimers.forEach(function (h) { clock.clear(h); }); emit = function () {}; },
      has: function (id) { return !!P(id); }
    };
  }

  return { createRoom: createRoom, LOCS: LOCS, LOC_NAMES: LOC_NAMES, TABLE: TABLE, GOAL: GOAL, WARRANTS: WARRANTS, MIN_P: MIN_P, MAX_P: MAX_P };
});
