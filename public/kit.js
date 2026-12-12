/* JBlock Games client kit: sign-in gate, hub, room chrome, sockets. Game modules register on window.Games. */
(function () {
  'use strict';
  var BASE = location.pathname.replace(/[^/]*$/, '');
  var app = document.getElementById('app');
  var me = null, CAT = [], V = null, ws = null, closed = true, tries = 0, mod = null, modEl = null, screen = '', hubTimer = null;
  var Games = window.Games = {};

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(id) { return document.getElementById(id); }
  function toast(m) { var t = $('toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(function () { t.style.display = 'none'; }, 3500); }
  function put(id, html) {
    var el = typeof id === 'string' ? $(id) : id;
    if (!el || el.__h === html) return false;
    // keep whatever someone is typing when the rest of the panel refreshes (for example a "3 of 5 answered" counter)
    var old = el.querySelectorAll('input'), vals = [], focus = -1, sel = 0, i;
    for (i = 0; i < old.length; i++) { vals.push(old[i].value); if (old[i] === document.activeElement) { focus = i; try { sel = old[i].selectionStart; } catch (e) {} } }
    el.__h = html; el.innerHTML = html;
    var now = el.querySelectorAll('input');
    if (now.length === old.length) for (i = 0; i < now.length; i++) { if (vals[i]) now[i].value = vals[i]; if (i === focus) { now[i].focus(); try { now[i].setSelectionRange(sel, sel); } catch (e) {} } }
    return true;
  }
  function av(p, cls) {
    cls = cls ? ' ' + cls : '';
    return p && p.avatar ? '<img class="av' + cls + '" src="' + esc(p.avatar) + '" alt="" referrerpolicy="no-referrer">' : '<span class="av' + cls + '">' + esc(((p && p.name) || '?').charAt(0).toUpperCase()) + '</span>';
  }
  function api(p) { return fetch(BASE + 'api/' + p, { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); }); }
  function P(id) { if (!V) return null; for (var i = 0; i < V.players.length; i++) if (V.players[i].id === id) return V.players[i]; return null; }
  function nm(id) { var p = P(id); return p ? esc(p.name) : '?'; }
  function hashCode() { var h = (location.hash || '').slice(1).toUpperCase(); return /^[A-Z0-9]{4,5}$/.test(h) ? h : ''; }

  var ICO = {
    warden: '<path d="M8 20v8l6 2 4 10h5l-3-10 18 6V10L14 18z"/><path d="M43 19v10"/>',
    contraband: '<path d="M6 16l18-8 18 8v18l-18 8-18-8z"/><path d="M6 16l18 8 18-8M24 24v18M15 12l18 8"/>',
    fence: '<path d="M6 40V14h14v20h12V8h8"/><circle cx="42" cy="8" r="3"/>',
    snitch: '<path d="M4 24s7-12 20-12 20 12 20 12-7 12-20 12S4 24 4 24z"/><circle cx="24" cy="24" r="6"/>',
    sketch: '<path d="M8 40l4-12L32 8l8 8-20 20z"/><path d="M28 12l8 8M8 40l12-4"/>',
    liars: '<rect x="6" y="14" width="22" height="22" rx="4"/><circle cx="12.500" cy="20.500" r="1.800"/><circle cx="21.500" cy="29.500" r="1.800"/><circle cx="17" cy="25" r="1.800"/><path d="M30 12l10 4-5 20-7-2"/>',
    imposter: '<circle cx="24" cy="16" r="8"/><path d="M8 42c0-9 7-14 16-14s16 5 16 14"/><path d="M20 15h.100M28 15h.100" stroke-width="4"/><path d="M21 21q3 2 6 0"/>',
    lineup: '<path d="M6 40V20M18 40V10M30 40V26M42 40V16"/><path d="M4 40h40"/>',
    trivia: '<circle cx="24" cy="24" r="18"/><path d="M18 19a6 6 0 1 1 9 5c-2 1-3 2-3 5M24 34v.500"/>',
    quickdraw: '<circle cx="24" cy="24" r="16"/><circle cx="24" cy="24" r="6"/><path d="M24 2v10M24 36v10M2 24h10M36 24h10"/>',
    wyr: '<path d="M24 44V26M24 26L10 8M24 26L38 8"/><path d="M4 12l6-4 2 7M44 12l-6-4-2 7"/>',
    punchline: '<path d="M6 10h36v22H22l-10 8v-8H6z"/><path d="M16 19h.100M32 19h.100" stroke-width="4"/><path d="M17 24q7 6 14 0"/>',
    bluff: '<path d="M8 14h32v20H8z"/><path d="M14 22h8M14 28h14"/><path d="M34 8l8 8M42 8l-8 8" stroke="#ff4343"/>',
    truths: '<path d="M8 12l4 4 8-8M8 26l4 4 8-8"/><path d="M9 38l8 8M17 38l-8 8" transform="translate(0 -6)"/><path d="M26 12h16M26 26h16M26 38h16"/>',
    highlow: '<rect x="12" y="6" width="24" height="36" rx="3"/><path d="M24 14l-6 8h12zM24 34l-6-8h12z"/>',
    pig: '<rect x="8" y="8" width="32" height="32" rx="6"/><circle cx="24" cy="24" r="3" fill="currentColor"/>',
    aim: '<circle cx="24" cy="24" r="18"/><circle cx="24" cy="24" r="11"/><circle cx="24" cy="24" r="3" fill="currentColor"/>',
    connect4: '<rect x="4" y="8" width="40" height="32" rx="3"/><circle cx="13" cy="17" r="3.500"/><circle cx="24" cy="17" r="3.500"/><circle cx="35" cy="17" r="3.500"/><circle cx="13" cy="31" r="3.500" fill="currentColor"/><circle cx="24" cy="31" r="3.500" fill="currentColor"/><circle cx="35" cy="31" r="3.500"/>',
    math: '<path d="M8 14h12M14 8v12M28 14h12M10 30l8 8M18 30l-8 8M28 31h12M28 37h12"/>',
    scramble: '<rect x="4" y="16" width="12" height="16" rx="2"/><rect x="18" y="12" width="12" height="16" rx="2"/><rect x="32" y="18" width="12" height="16" rx="2"/><path d="M8 40c6 4 26 4 32 0M36 38l4 2-2 4"/>',
    codebreaker: '<rect x="10" y="22" width="28" height="20" rx="3"/><path d="M16 22v-6a8 8 0 0 1 16 0v6"/><circle cx="24" cy="31" r="2.500" fill="currentColor"/><path d="M24 33v4"/>',
    dilemma: '<path d="M14 6v36M24 6v36M34 6v36M6 12h36M6 36h36"/><path d="M4 24h8M36 24h8" stroke="#ff4343"/>',
    never: '<path d="M24 42c-10-7-18-13-18-22a9 9 0 0 1 18-3 9 9 0 0 1 18 3c0 9-8 15-18 22z"/><path d="M12 12l24 24" stroke="#ff4343"/>',
    blackjack: '<rect x="6" y="10" width="20" height="28" rx="3"/><rect x="22" y="10" width="20" height="28" rx="3" transform="rotate(12 32 24)"/><path d="M13 18h.100M13 30h.100" stroke-width="4"/>',
    rps: '<circle cx="14" cy="18" r="8"/><rect x="26" y="8" width="14" height="18" rx="2"/><path d="M12 44l12-14M24 44L12 30"/><circle cx="30" cy="40" r="3"/><circle cx="38" cy="34" r="3"/>',
    ballpark: '<path d="M6 38a18 18 0 0 1 36 0"/><path d="M24 38l9-14"/><path d="M6 38h36M12 26l2 2M36 26l-2 2M24 20v3"/>',
    roulette: '<circle cx="24" cy="24" r="19"/><circle cx="24" cy="24" r="11"/><circle cx="24" cy="24" r="3" fill="currentColor"/><path d="M24 5v8M24 35v8M5 24h8M35 24h8M10.600 10.600l5.600 5.600M31.800 31.800l5.600 5.600M37.400 10.600l-5.600 5.600M16.200 31.800l-5.600 5.600"/><circle cx="33" cy="12" r="2.200" fill="#fff" stroke="none"/>',
    typer: '<rect x="4" y="12" width="40" height="24" rx="3"/><path d="M10 19h2M17 19h2M24 19h2M31 19h2M38 19h.500M10 25h2M17 25h2M24 25h2M31 25h2M38 25h.500M14 31h20"/>'
  };
  function icon(id) { return '<svg class="ico" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round">' + (ICO[id] || ICO.trivia) + '</svg>'; }

  /* ---------- screens ---------- */
  function top(extra, room) {   // inside a room there is a way back to the list; the hub itself needs no logo, the site bar above has it
    return '<div class="top">' + (room ? '<a class="btn sm ghost" href="' + BASE + '" data-kit="home">All games</a>' : '') + '<span class="sp"></span>' + (extra || '') +
      (me ? '<span class="me">' + av(me) + '<b>' + esc(me.name) + '</b><a class="btn sm ghost" href="' + BASE + 'auth/logout">Sign out</a></span>' : '') + '</div>';
  }
  function gate() {
    screen = 'gate'; stopHub();
    var err = /[?&]err=/.test(location.search) ? '<p class="mono" style="color:var(--red)">Steam sign-in did not go through. Try again.</p>' : '';
    var h = hashCode();
    app.innerHTML = top() + '<div class="gate panel"><div class="eyebrow">JBlock Gaming Network</div><h1>GAME NIGHT</h1>' +
      '<p>Party games for the crew. Sign in through Steam so everyone sees your name and picture, then share a room code and hop in voice on Discord.</p>' + err +
      '<a class="btn steam" href="' + BASE + 'auth/login' + (h ? '?h=' + h : '') + '">Sign in through Steam</a>' +
      '<p class="mute" style="font-size:13px;margin-bottom:0">Steam only tells us your public profile: your SteamID, name and picture. We never see your password.</p></div>';
  }
  function stopHub() { if (hubTimer) clearInterval(hubTimer); hubTimer = null; }
  var fcat = 'all', fq = '';
  function hub() {
    screen = 'hub'; V = null;
    var cats = []; CAT.forEach(function (g) { if (cats.indexOf(g.cat) < 0) cats.push(g.cat); });
    app.innerHTML = top() +
      '<div class="hub-head"><div><div class="eyebrow">Pick a game, share the code, hop in voice</div><h1>GAME NIGHT</h1></div>' +
      '<form class="joinbox panel" data-kit-form="join"><label class="mono mute" for="codeIn">HAVE A CODE?</label><input class="field" id="codeIn" maxlength="5" autocomplete="off" placeholder="CODE"><button class="btn sm" type="submit">Join</button></form></div>' +
      '<a class="czlink panel" href="' + BASE + 'casino/"><div><h2>CASINO</h2><p>Roulette, blackjack, baccarat, slots, plinko, crash, mines, dice and more. Played with your real JBC, 1 JBC minimum.</p></div><span class="sp"></span><span class="btn sm">Enter the casino</span></a>' +
      '<div class="live"><section class="box panel"><h2>Open lobbies <span class="cnt" id="roomCnt"></span></h2><div class="rooms" id="openRooms"><span class="mute">Looking for lobbies</span></div></section>' +
      '<section class="box panel"><h2>Online now <span class="cnt" id="onCnt"></span></h2><div class="list" id="online"><span class="mute">Checking who is around</span></div></section></div>' +
      '<div class="filters"><h2>Games <span class="cnt">' + CAT.length + '</span></h2><div class="chips" id="catChips">' + ['all'].concat(cats).map(function (c) { return '<button class="chip' + (fcat === c ? ' on' : '') + '" data-kit="cat" data-cat="' + esc(c) + '">' + (c === 'all' ? 'All games' : esc(c)) + '</button>'; }).join('') + '</div>' +
      '<span class="sp"></span><input class="field" id="gSearch" autocomplete="off" placeholder="Search games" value="' + esc(fq) + '" aria-label="Search games"></div>' +
      '<div id="gamesWrap"></div>' +
      '<section class="box panel" style="margin-top:18px"><h2>Most wins</h2><div class="list board" id="board"><span class="mute">No games played yet</span></div></section>';
    renderGames(); stopHub(); pollHub(); hubTimer = setInterval(pollHub, 4000);
  }
  function renderGames() {
    var q = fq.trim().toLowerCase(), cats = [], o = '';
    var list = CAT.filter(function (g) { return (fcat === 'all' || g.cat === fcat) && (!q || (g.name + ' ' + g.tag + ' ' + g.how).toLowerCase().indexOf(q) >= 0); });
    list.forEach(function (g) { if (cats.indexOf(g.cat) < 0) cats.push(g.cat); });
    cats.forEach(function (c) {
      var gs = list.filter(function (g) { return g.cat === c; });
      o += '<h3 class="cat">' + esc(c) + ' <span class="cnt">' + gs.length + '</span></h3><div class="grid">' + gs.map(function (g) {
        return '<button class="game panel" data-kit="create" data-game="' + g.id + '" data-url="' + (g.url || '') + '" title="' + esc(g.how) + '"><span class="ghead">' + icon(g.id) + '<span><h3>' + esc(g.name) + '</h3><span class="mono mute gtag">' + esc(g.tag) + '</span></span></span><p>' + esc(g.how) + '</p>' +
          '<span class="meta"><span class="pill">' + (g.min === g.max ? g.min : g.min + ' TO ' + g.max) + ' PLAYERS</span><span class="pill o">START A ROOM</span></span></button>';
      }).join('') + '</div>';
    });
    put('gamesWrap', o || '<p class="mute" style="padding:18px 0">No game matches that search.</p>');
    var chips = document.querySelectorAll('#catChips .chip'); for (var i = 0; i < chips.length; i++) chips[i].classList.toggle('on', chips[i].dataset.cat === fcat);
  }
  function pollHub() {
    if (screen !== 'hub') return;
    api('hub').then(function (h) {
      if (screen !== 'hub') return;
      put('roomCnt', String(h.rooms.length)); put('onCnt', String(h.online.length));
      put('openRooms', h.rooms.length ? h.rooms.map(function (r) {
        var lobby = r.phase === 'lobby';
        return '<div class="roomc' + (lobby ? ' open' : '') + '">' + icon(r.game) + '<div class="rinfo"><b>' + esc(r.title) + '</b><span class="mono mute">ROOM ' + r.code + ' / HOST ' + esc(r.host || '?') + '</span>' +
          '<span class="avs">' + r.players.slice(0, 8).map(function (p) { return av(p, 'sm'); }).join('') + '<span class="mono mute">' + r.n + ' of ' + r.max + '</span></span></div>' +
          '<div class="ract"><span class="pill' + (lobby ? ' g' : '') + '">' + (lobby ? 'IN LOBBY' : r.phase === 'end' ? 'FINISHED' : 'PLAYING') + '</span><button class="btn sm' + (lobby ? '' : ' ghost') + '" data-kit="joinroom" data-code="' + r.code + '" data-url="' + esc(r.url) + '">' + (lobby ? 'Join' : 'Watch') + '</button></div></div>';
      }).join('') : '<p class="mute" style="margin:0">No lobbies open right now. Pick a game below to start one, then post the code in Discord.</p>');
      put('online', h.online.length ? h.online.map(function (p) {
        var r = p.room;
        return '<div class="li">' + av(p) + '<span class="who2"><b>' + esc(p.name) + (me && p.id === me.id ? ' (you)' : '') + '</b><span class="mono mute">' + (r ? esc(r.title) + (r.phase === 'lobby' ? ', in the lobby' : r.phase === 'end' ? ', game over' : ', playing') : 'Browsing games') + '</span></span><span class="sp"></span>' +
          (r ? '<button class="btn sm ghost" data-kit="joinroom" data-code="' + r.code + '" data-url="' + esc(r.url) + '">' + (r.phase === 'lobby' ? 'Join' : 'Watch') + '</button>' : '<span class="dot"></span>') + '</div>';
      }).join('') : '<span class="mute">Nobody else is on right now.</span>');
      if (h.stats.length) put('board', h.stats.map(function (p, i) { return '<div class="li"><span class="mono mute">' + (i + 1) + '</span>' + av(p, 'sm') + '<b>' + esc(p.name) + '</b><span class="sp"></span><span class="n">' + p.wins + ' wins</span><span class="mono mute">' + p.plays + ' played</span></div>'; }).join(''));
    }).catch(function () {});
  }

  /* ---------- socket ---------- */
  function connect(first) {
    closed = false;
    function open(msg) {
      ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + BASE + 'ws');
      ws.onopen = function () { tries = 0; ws.send(JSON.stringify(msg)); };
      ws.onmessage = function (e) {
        var m; try { m = JSON.parse(e.data); } catch (x) { return; }
        if (m.t === 'state') onState(m.v);
        else if (m.t === 'ev') { if (m.e && m.e.type === 'kit-toast') toast(m.e.m); else if (mod && modEl && mod.event) mod.event(m.e, kit); }
        else if (m.t === 'err') {
          if (m.game === 'snitch') { location.href = BASE + 'snitch/#' + hashCode(); return; }
          toast(m.m);
          if (m.fatal) { closed = true; try { ws.close(); } catch (x) {} if (m.auth) { me = null; gate(); } else toHub(); }
        }
      };
      ws.onclose = function () {
        if (closed) return;
        if (V && tries++ < 10) setTimeout(function () { if (!closed) open({ t: 'join', code: V.code }); }, 1000 + tries * 500);
        else { toast('Lost the connection to the server.'); toHub(); }
      };
    }
    open(first);
  }
  function send(a) { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'act', a: a })); }
  function unmount() { if (modEl && mod && mod.unmount) { try { mod.unmount(); } catch (e) {} } modEl = null; }
  function toHub() {
    closed = true; unmount();
    try { if (ws) { if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'leave' })); ws.close(); } } catch (e) {}
    ws = null; V = null;
    try { history.replaceState(null, '', location.pathname); } catch (e) {}
    hub();
  }
  function onState(v) {
    V = v; v._dl = Date.now() + v.remaining; stopHub();
    if (hashCode() !== v.code) { try { history.replaceState(null, '', '#' + v.code); } catch (e) {} }
    if (Games[v.game]) return renderRoom();
    if (onState.loading === v.game) return;
    onState.loading = v.game;
    var s = document.createElement('script'); s.src = BASE + 'static/g/' + v.game + '.js';
    s.onload = function () { onState.loading = null; if (V) renderRoom(); };
    s.onerror = function () { onState.loading = null; toast('Could not load that game.'); };
    document.head.appendChild(s);
  }

  /* ---------- room ---------- */
  function timer() { return '<span class="kt"><span class="bar"><i></i></span><span class="s"></span></span>'; }
  function tick() {
    if (!V) return;
    var left = Math.max(0, V._dl - Date.now()), els = document.querySelectorAll('.kt');
    for (var i = 0; i < els.length; i++) {
      var on = V.total > 0; els[i].style.visibility = on ? 'visible' : 'hidden';
      els[i].querySelector('.s').textContent = Math.ceil(left / 1000) + 's';
      els[i].querySelector('i').style.width = (on ? 100 * left / V.total : 0) + '%';
      els[i].classList.toggle('low', left < 6000);
    }
  }
  setInterval(tick, 200);
  function roster() {
    var ps = V.players.slice();
    if (V.phase !== 'lobby') ps.sort(function (a, b) { return (a.spec - b.spec) || (b.score - a.score); });
    return '<div class="eyebrow">' + esc(V.title) + '</div><div class="row"><span class="code">' + esc(V.code) + '</span></div>' +
      '<div class="row"><button class="btn sm ghost" data-kit="copy">Copy invite</button><button class="btn sm ghost" data-kit="leave">Leave</button></div>' +
      (V.seats === undefined ? '' : '<div class="row"><button class="btn sm ghost" data-kit="watch" title="' + (V.you.watch ? 'Take a seat and play' : 'Stay in the room and watch without playing') + '">' + (V.you.watch ? (V.phase === 'lobby' ? 'Join the game' : 'Play next game') : (V.phase === 'play' && !V.you.spec ? 'Sit out and watch' : 'Just watch')) + '</button></div>') +
      ps.map(function (p) {
        return '<div class="pl' + (p.id === V.you.id ? ' me' : '') + (p.connected ? '' : ' off') + (V.phase === 'end' && V.winners.indexOf(p.id) >= 0 ? ' win' : '') + '">' + av(p) + '<span class="nm">' + esc(p.name) + '</span>' +
          (p.id === V.hostId ? '<span class="pill o">HOST</span>' : '') + (p.spec || (p.watch && V.phase !== 'play') ? '<span class="pill">WATCHING</span>' : '') + (!p.connected ? '<span class="pill">AWAY</span>' : '') +
          (V.phase !== 'lobby' && !p.spec ? '<span class="sc">' + p.score + '</span>' : '') +
          (V.phase === 'lobby' && V.you.host && p.id !== V.you.id ? '<button class="x" data-kit="kick" data-id="' + p.id + '" aria-label="Remove ' + esc(p.name) + '">&times;</button>' : '') + '</div>';
      }).join('');
  }
  function renderRoom() {
    if (screen !== 'room') {
      screen = 'room'; modEl = null;
      app.innerHTML = top('', true) + '<div class="room"><aside class="roster panel" id="roster"></aside><main class="stage panel" id="stage"></main></div>';
    }
    put('roster', roster());
    var info = CAT.filter(function (c) { return c.id === V.game; })[0] || { how: '' }, all = V.players.length, n = V.seats === undefined ? all : V.seats, st = $('stage');
    if (V.phase !== 'play') st.classList.remove('is-spec');
    if (V.phase === 'lobby') {
      unmount();
      put(st, '<div class="stack"><div><div class="eyebrow">Room ' + esc(V.code) + ' is open</div><h1 class="big">' + esc(V.title) + '</h1></div><p class="lead">' + esc(info.how) + '</p>' +
        '<p class="mono mute">' + n + ' playing' + (all > n ? ', ' + (all - n) + ' watching' : '') + '. ' + (n < V.min ? 'Need ' + (V.min - n) + ' more to start.' : 'Ready when you are.') + ' Up to ' + V.max + ' can play.</p>' +
        '<div class="row">' + (V.you.host ? '<button class="btn" data-send=\'{"type":"start"}\'' + (n < V.min ? ' disabled' : '') + '>Start the game</button>' : '<span class="mono mute">Waiting for the host to start</span>') +
        '<button class="btn ghost" data-kit="copy">Copy Discord invite</button></div></div>');
    } else if (V.phase === 'end') {
      unmount();
      var rank = V.players.filter(function (p) { return !p.spec; }).sort(function (a, b) { return (V.winners.indexOf(b.id) >= 0) - (V.winners.indexOf(a.id) >= 0) || b.score - a.score; });
      var w = V.winners.map(nm);
      put(st, '<div class="stack"><div><div class="eyebrow">Game over</div><h1 class="big">' + (w.length ? w.join(' and ') + (w.length > 1 ? ' win' : ' wins') : 'Nobody wins') + '</h1></div>' +
        '<div class="podium">' + rank.map(function (p, i) { return '<div class="li"><span class="mono mute">' + (i + 1) + '</span>' + av(p) + '<b>' + esc(p.name) + '</b><span class="sp"></span><span class="n">' + p.score + '</span></div>'; }).join('') + '</div>' +
        '<div class="row">' + (V.you.host ? '<button class="btn" data-send=\'{"type":"again"}\'>Back to the lobby</button>' : '<span class="mono mute">Waiting for the host</span>') + '<button class="btn ghost" data-kit="leave">Leave</button></div></div>');
    } else {
      if (!modEl) {
        st.__h = null; st.innerHTML = '<div class="row" style="margin-bottom:14px"><div class="eyebrow" id="ghead"></div><span class="sp"></span>' + timer() + '</div><div id="specnote" class="specnote" hidden>You are watching this one. Nothing you click here counts.</div><div id="gbody"></div>';
        mod = Games[V.game]; modEl = $('gbody'); mod.mount(modEl, kit);
        if (!document.getElementById('specCss')) { var sc = document.createElement('style'); sc.id = 'specCss'; sc.textContent = '.specnote{margin:0 0 14px;padding:10px 14px;border-left:3px solid #7fd4ff;background:rgba(127,212,255,.08);color:#cfe9ff;font-size:14px}#stage.is-spec #gbody button,#stage.is-spec #gbody [data-do],#stage.is-spec #gbody [data-send],#stage.is-spec #gbody input,#stage.is-spec #gbody canvas{pointer-events:none}#stage.is-spec #gbody button,#stage.is-spec #gbody [data-do]{opacity:.45}'; document.head.appendChild(sc); }
      }
      mod.update(V, kit);
      st.classList.toggle('is-spec', !!V.you.spec); var sn = $('specnote'); if (sn) sn.hidden = !V.you.spec;
    }
    tick();
  }
  var kit = {
    send: send, esc: esc, av: av, P: P, nm: nm, put: put, toast: toast, timer: timer,
    head: function (t) { put('ghead', esc(t)); },
    get V() { return V; }, get me() { return me; },
    rerender: function () { if (V && modEl) mod.update(V, kit); }
  };

  /* ---------- input ---------- */
  function goRoom(code, url) { if (url) location.href = BASE + url + '#' + code; else { try { history.replaceState(null, '', '#' + code); } catch (e) {} connect({ t: 'join', code: code }); } }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-send],[data-kit],[data-do]'); if (!t || t.disabled) return;
    if (t.dataset.send) { try { send(JSON.parse(t.dataset.send)); } catch (x) {} return; }
    if (t.dataset.do) { if (mod && mod.on) mod.on(t.dataset.do, t.dataset, t, kit); return; }
    var k = t.dataset.kit;
    if (k === 'home') { e.preventDefault(); if (me) toHub(); }
    else if (k === 'create') { if (t.dataset.url) location.href = BASE + t.dataset.url; else connect({ t: 'create', game: t.dataset.game }); }
    else if (k === 'joinroom') goRoom(t.dataset.code, t.dataset.url);
    else if (k === 'cat') { fcat = t.dataset.cat; renderGames(); }
    else if (k === 'leave') toHub();
    else if (k === 'kick') send({ type: 'kick', id: t.dataset.id });
    else if (k === 'watch') send({ type: 'watch', on: !V.you.watch });
    else if (k === 'copy') {
      var link = location.origin + BASE + '#' + V.code, inv = 'Game night on JBlock. Hop in voice and join my ' + V.title + ' room ' + V.code + ': ' + link;
      try { navigator.clipboard.writeText(inv).then(function () { toast('Invite copied. Paste it in Discord.'); }, function () { toast(link); }); } catch (x) { toast(link); }
    }
  });
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (f.dataset.kitForm === 'join') {
      e.preventDefault();
      var c = (f.querySelector('input').value || '').trim().toUpperCase();
      if (!/^[A-Z0-9]{4,5}$/.test(c)) return toast('Enter the four letter room code.');
      api('room?code=' + c).then(function (r) { goRoom(c, r.url); }).catch(function () { toast('No room with that code.'); });
    } else if (f.dataset.form) {
      e.preventDefault();
      var i = f.querySelector('input'), v = (i.value || '').trim();
      if (v) { send({ type: f.dataset.form, text: v }); i.value = ''; }
    }
  });
  document.addEventListener('input', function (e) { if (e.target.id === 'gSearch') { fq = e.target.value; renderGames(); } });
  window.addEventListener('hashchange', function () { var c = hashCode(); if (me && c && (!V || V.code !== c)) route(); });

  function route() {
    var c = hashCode();
    if (!c) return hub();
    api('room?code=' + c).then(function (r) { if (r.url) location.href = BASE + r.url + '#' + c; else connect({ t: 'join', code: c }); })
      .catch(function () { toast('That room is gone.'); try { history.replaceState(null, '', location.pathname); } catch (e) {} hub(); });
  }
  api('me').then(function (u) { me = u; return api('games'); }).then(function (c) { CAT = c; route(); }).catch(function () { gate(); });
})();
