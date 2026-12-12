// JBlock Games: hub server. Steam sign-in, room codes, WebSocket rooms for every game.
// Runs behind nginx at /games/ (nginx strips the prefix). PORT=3050 node server.js
'use strict';
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { Room } = require('./lib/room');
const SnitchEngine = require('./snitch/engine.js');
const Steam = require('./lib/steam');

const PORT = +process.env.PORT || 3050;
const HOST = process.env.HOST || '127.0.0.1';
const ORIGIN = (process.env.PUBLIC_ORIGIN || 'https://jblock.gg').replace(/\/$/, '');
const BASE = process.env.BASE_PATH === undefined ? '/games/' : process.env.BASE_PATH; // public path prefix
const DEV_AUTH = process.env.DEV_AUTH === '1';
const SECURE = ORIGIN.startsWith('https://');
const MAX_ROOMS = 300, IDLE_MS = 10 * 60 * 1000, SESSION_DAYS = 30;
const DATA = path.join(__dirname, 'data');
fs.mkdirSync(DATA, { recursive: true });

/* ---------- games ---------- */
const GAMES = {};
['sketch', 'punchline', 'bluff', 'imposter', 'liars', 'lineup', 'wyr', 'truths', 'never', 'dilemma', 'trivia', 'ballpark', 'math', 'scramble', 'codebreaker', 'pig', 'rps', 'aim', 'quickdraw', 'typer', 'connect4', 'warden', 'contraband', 'fence'].forEach((id) => { GAMES[id] = require('./games/' + id); GAMES[id].id = id; });
const SNITCH = { id: 'snitch', name: 'Snitch', tag: 'Social deduction', min: 5, max: 10, url: 'snitch/', how: 'The block is planning a breakout and somebody is talking to the warden. Hide the stash, brief your crew and work out who knew too much. Bots can fill empty seats.' };
const CAT_ORDER = ['Party and talking', 'Bluffing and deduction', 'Speed and reflexes', 'Brain games', 'Luck and nerve', 'Head to head'];
const CAT_OF = { punchline: 0, sketch: 0, lineup: 0, wyr: 0, truths: 0, never: 0, snitch: 1, bluff: 1, imposter: 1, liars: 1, dilemma: 1, warden: 2, contraband: 2, fence: 2, quickdraw: 2, aim: 2, typer: 2, math: 2, scramble: 2, trivia: 3, ballpark: 3, codebreaker: 3, roulette: 4, blackjack: 4, highlow: 4, pig: 4, rps: 4, connect4: 5 };
SNITCH.cat = CAT_ORDER[CAT_OF.snitch];
const CATALOG = [SNITCH].concat(Object.keys(GAMES).map((id) => { const g = GAMES[id]; return { id, name: g.name, tag: g.tag, min: g.min, max: g.max, how: g.how, cat: CAT_ORDER[CAT_OF[id] === undefined ? 0 : CAT_OF[id]] }; }));
CATALOG.sort((a, b) => CAT_ORDER.indexOf(a.cat) - CAT_ORDER.indexOf(b.cat)); // stable: keeps each category's own order

/* ---------- presence ---------- */
const SEEN = new Map(); // id -> { u, t }: signed-in players with a games page open
function touch(u) { SEEN.set(u.id, { u, t: Date.now() }); }
function roomList() {
  const out = [];
  rooms.forEach((e, code) => {
    if (!e.socks.size) return;
    const i = e.api.info(), g = CATALOG.find((c) => c.id === e.game);
    out.push({ code, game: e.game, title: g.name, url: g.url || '', host: i.host, n: i.n, max: i.max, phase: i.phase, players: Array.from(e.socks.keys()).map((id) => { const u = resolved(e.users[id] || { id, name: '?', avatar: '' }); return { id, name: u.name, avatar: u.avatar }; }) });
  });
  return out.sort((a, b) => (a.phase === 'lobby' ? 0 : 1) - (b.phase === 'lobby' ? 0 : 1));
}
function onlineList(list) {
  const on = new Map(), now = Date.now();
  SEEN.forEach((v, id) => { if (now - v.t < 16000) { const u = resolved(v.u); on.set(id, { id, name: u.name, avatar: u.avatar, room: null }); } });
  list.forEach((r) => r.players.forEach((p) => on.set(p.id, { id: p.id, name: p.name, avatar: p.avatar, room: { code: r.code, title: r.title, phase: r.phase, url: r.url } })));
  return Array.from(on.values()).sort((a, b) => (a.room ? 0 : 1) - (b.room ? 0 : 1) || a.name.localeCompare(b.name));
}
function topStats() {
  return Object.keys(STATS.players).map((id) => { const s = STATS.players[id]; if (!s.avatar && !DEV_AUTH) lookup(id).catch(() => {}); return { id, name: s.name, avatar: s.avatar, wins: s.wins, plays: s.plays }; })
    .sort((a, b) => b.wins - a.wins || b.plays - a.plays).slice(0, 10);
}


/* ---------- sessions ---------- */
let SECRET;
try { SECRET = fs.readFileSync(path.join(DATA, 'secret')); } catch (e) { SECRET = crypto.randomBytes(48); fs.writeFileSync(path.join(DATA, 'secret'), SECRET, { mode: 0o600 }); }
const b64u = (b) => Buffer.from(b).toString('base64url');
function sign(obj) { const p = b64u(JSON.stringify(obj)); return p + '.' + crypto.createHmac('sha256', SECRET).update(p).digest('base64url'); }
function unsign(tok) {
  if (typeof tok !== 'string') return null;
  const i = tok.lastIndexOf('.'); if (i < 1) return null;
  const p = tok.slice(0, i), mac = Buffer.from(tok.slice(i + 1)), want = Buffer.from(crypto.createHmac('sha256', SECRET).update(p).digest('base64url'));
  if (mac.length !== want.length || !crypto.timingSafeEqual(mac, want)) return null;
  try { const o = JSON.parse(Buffer.from(p, 'base64url').toString()); return o.exp && o.exp > Date.now() ? o : null; } catch (e) { return null; }
}
function cookies(req) { const o = {}; (req.headers.cookie || '').split(';').forEach((c) => { const i = c.indexOf('='); if (i > 0) o[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim()); }); return o; }
function setCookie(name, val, maxAge) { return name + '=' + encodeURIComponent(val) + '; Path=' + (BASE || '/') + '; HttpOnly; SameSite=Lax; Max-Age=' + maxAge + (SECURE ? '; Secure' : ''); }
function userOf(req) { const s = unsign(cookies(req).jbg); return s && /^\d{17}$/.test(s.id) ? resolved({ id: s.id, name: s.name, avatar: s.avatar }) : null; }
const cleanName = (n) => Steam.cleanName(n) || 'Player';

/* ---------- steam profiles ---------- */
// Steam sometimes fails to answer the profile lookup at sign-in. Those sessions get a placeholder name,
// so keep the good answers here and retry the missing ones until Steam responds.
const PROFILES = new Map(); // id -> { name, avatar, ok, t }
const STEAM_OP = Steam.STEAM_OP;
async function lookup(id) {
  const c = PROFILES.get(id), now = Date.now();
  if (c && c.ok) return c;
  if (c && c.busy) return c.busy;
  if (c && now - c.t < 20000) return c;
  const busy = Steam.profile(id).then((p) => {
    const v = { name: p.name, avatar: p.avatar, ok: p.ok, t: Date.now() }; PROFILES.set(id, v);
    const st = v.ok && STATS.players[id]; if (st && (st.name !== v.name || st.avatar !== v.avatar)) { st.name = v.name; st.avatar = v.avatar; statsDirty = true; } // repair the leaderboard too
    return v;
  });
  PROFILES.set(id, { ok: false, t: now, busy });
  return busy;
}
function resolved(u) { if (DEV_AUTH) return u; const c = PROFILES.get(u.id); if (c && c.ok) return { id: u.id, name: c.name, avatar: c.avatar }; if (!u.avatar) lookup(u.id).catch(() => {}); return u; }

/* ---------- stats ---------- */
const STATS_FILE = path.join(DATA, 'stats.json');
let STATS = { players: {} };
try { STATS = JSON.parse(fs.readFileSync(STATS_FILE, 'utf8')); } catch (e) {}
let statsDirty = false;
function record(game, ids, winners, users) {
  ids.forEach((id) => {
    if (!/^\d{17}$/.test(id)) return;
    const u = users[id] || {}, s = STATS.players[id] || (STATS.players[id] = { name: '', avatar: '', wins: 0, plays: 0, games: {} });
    if (u.name) { s.name = u.name; s.avatar = u.avatar || ''; }
    s.plays++; const g = s.games[game] || (s.games[game] = { wins: 0, plays: 0 }); g.plays++;
    if (winners.indexOf(id) >= 0) { s.wins++; g.wins++; }
  });
  statsDirty = true;
}
setInterval(() => { if (!statsDirty) return; statsDirty = false; fs.writeFile(STATS_FILE + '.tmp', JSON.stringify(STATS), (e) => { if (!e) fs.rename(STATS_FILE + '.tmp', STATS_FILE, () => {}); }); }, 5000);

/* ---------- match log (read by /admin/games.php) ---------- */
const LOG_FILE = path.join(DATA, 'matches.jsonl'), LIVE_FILE = path.join(DATA, 'live.json');
function logEv(o) { o.t = Date.now(); fs.appendFile(LOG_FILE, JSON.stringify(o) + '\n', () => {}); }

/* ---------- rooms ---------- */
const rooms = new Map(); // code -> { game, api, socks: Map<id, ws>, users: {id:user}, emptySince }
function newCode() { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; for (;;) { let c = ''; for (let i = 0; i < 4; i++) c += A[crypto.randomInt(A.length)]; if (!rooms.has(c)) return c; } }
function tx(ws, m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
function makeRoom(gameId) {
  const code = newCode(), entry = { game: gameId, socks: new Map(), users: {}, emptySince: 0 };
  const send = (id, msg) => tx(entry.socks.get(id), msg);
  const kick = (id) => { const ws = entry.socks.get(id); if (ws) { tx(ws, { t: 'err', m: 'The host removed you from the room.', fatal: true }); ws.sn = null; entry.socks.delete(id); } };
  const start = (ids, watchers) => { entry.started = Date.now(); logEv({ e: 'start', game: gameId, code, n: ids.length, w: watchers || 0 }); };
  const finish = (ids, winners) => {
    record(gameId, ids, winners, entry.users);
    const names = {}; ids.forEach((id) => { names[id] = (entry.users[id] || {}).name || ''; });
    logEv({ e: 'end', game: gameId, code, ids, winners, names, dur: entry.started ? Date.now() - entry.started : null }); entry.started = 0;
  };
  if (gameId === 'snitch') {
    const r = SnitchEngine.createRoom({
      code, emit: (id, view) => send(id, { t: 'state', v: view }), onKick: kick,
      onEnd: (S) => { const hum = S.players.filter((p) => !p.bot); finish(hum.map((p) => p.id), hum.filter((p) => (p.role === 'snitch') === (S.winner === 'snitches')).map((p) => p.id)); }
    });
    entry.api = {
      join: (u) => r.join(u.id, u.name, { avatar: u.avatar }), leave: (id) => r.leave(id), setConnected: (id, on) => r.setConnected(id, on),
      act: (id, a) => r.act(id, a), destroy: () => r.destroy(), view: (id) => r.viewFor(id),
      info: () => { const h = r.state.players.find((p) => p.id === r.state.hostId); return { phase: r.state.phase === 'lobby' ? 'lobby' : r.state.phase === 'end' ? 'end' : 'play', n: r.state.players.length, max: 10, host: h ? h.name : '' }; }
    };
  } else {
    const r = new Room(code, GAMES[gameId], send, { kick, finish, start });
    entry.api = { join: (u) => r.join(u), leave: (id) => r.leave(id), setConnected: (id, on) => r.setConnected(id, on), act: (id, a) => r.act(id, a), destroy: () => r.destroy(), view: (id) => r.view(id), info: () => r.info() };
  }
  rooms.set(code, entry);
  return { code, entry };
}
function attach(ws, code, entry) {
  const u = ws.user, old = entry.socks.get(u.id);
  if (old && old !== ws) { old.sn = null; tx(old, { t: 'err', m: 'You opened this room in another tab.', fatal: true }); try { old.close(); } catch (e) {} }
  entry.socks.set(u.id, ws); entry.users[u.id] = u;
  const r = entry.api.join(u);
  if (!r.ok) { entry.socks.delete(u.id); return tx(ws, { t: 'err', m: r.error, fatal: true }); }
  ws.sn = { code, id: u.id }; entry.emptySince = 0;
  tx(ws, { t: 'state', v: entry.api.view(u.id) });
}
function detach(ws, leaving) {
  if (!ws.sn) return;
  const entry = rooms.get(ws.sn.code), id = ws.sn.id; ws.sn = null;
  if (!entry || entry.socks.get(id) !== ws) return;
  entry.socks.delete(id);
  if (leaving) entry.api.leave(id); else entry.api.setConnected(id, false);
  if (!entry.socks.size) entry.emptySince = Date.now();
}

/* ---------- http ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const PUB = path.join(__dirname, 'public');
const OG = (title, desc, url, img) => '<meta property="og:type" content="website"><meta property="og:site_name" content="JBlock Gaming Network"><meta property="og:title" content="' + title + '"><meta property="og:description" content="' + desc + '"><meta property="og:url" content="' + url + '">' + (img ? '<meta property="og:image" content="' + img + '"><meta name="twitter:card" content="summary_large_image">' : '');
const SNITCH_INDEX = fs.readFileSync(path.join(__dirname, 'snitch/index.html'), 'utf8').replace('<!--ONLINE-->', '<script>window.SNITCH_ONLINE=1</script>')
  .replace('<!--OG-->', OG('SNITCH: a JBlock social deduction game', 'The block is planning a breakout. Somebody is talking to the warden. 5 to 10 players, built for Discord nights.', ORIGIN + BASE + 'snitch/', ORIGIN + BASE + 'snitch/og.png'));
const APP_INDEX = fs.readFileSync(path.join(PUB, 'app.html'), 'utf8').replace('<!--OG-->', OG('JBlock Games', 'Party games for the JBlock crew. Sign in with Steam, share a room code, hop in voice.', ORIGIN + BASE, ORIGIN + BASE + 'snitch/og.png'));
function sendFile(res, file) {
  fs.readFile(file, (e, d) => {
    if (e) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(d);
  });
}
function json(res, code, o) { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); }
function redirect(res, to, cookie) { const h = { Location: to, 'Cache-Control': 'no-store' }; if (cookie) h['Set-Cookie'] = cookie; res.writeHead(302, h); res.end(); }
function safeNext(q) {
  const n = q.get('next') || '', h = (q.get('h') || '').toUpperCase();
  return BASE + (/^[a-z0-9]+\/$/.test(n) ? n : '') + (/^[A-Z0-9]{4,5}$/.test(h) ? '#' + h : '');
}
const sessionCookie = (u) => setCookie('jbg', sign({ id: u.id, name: u.name, avatar: u.avatar, exp: Date.now() + SESSION_DAYS * 864e5 }), SESSION_DAYS * 86400);
function login(res, u, to) { redirect(res, to, [sessionCookie(u), setCookie('jbg_st', '', 0)]); }

const casino = require('./lib/casino/http')({ dataDir: DATA, origin: ORIGIN, base: BASE, dev: DEV_AUTH, userOf, appHtml: fs.readFileSync(path.join(PUB, 'app.html'), 'utf8'), sendFile, pubDir: PUB });
const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x'), p = u.pathname, q = u.searchParams;
    if (p === '/casino' || p.startsWith('/casino/')) return await casino.handle(req, res, p);
    if (req.method !== 'GET') { res.writeHead(405); return res.end(); }
    if (p === '/' || p === '/index.html') { res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-cache' }); return res.end(APP_INDEX); }
    if (p === '/healthz') return json(res, 200, { ok: true, rooms: rooms.size, sockets: wss.clients.size, casino: casino.kind });
    if (p.startsWith('/static/')) {
      const f = path.normalize(path.join(PUB, p.slice(8)));
      if (!f.startsWith(PUB + path.sep)) { res.writeHead(403); return res.end(); }
      return sendFile(res, f);
    }
    if (p === '/snitch') return redirect(res, BASE + 'snitch/');
    if (p === '/snitch/' || p === '/snitch/index.html') { res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-cache' }); return res.end(SNITCH_INDEX); }
    if (p === '/snitch/engine.js') return sendFile(res, path.join(__dirname, 'snitch/engine.js'));
    if (p === '/snitch/og.png') return sendFile(res, path.join(__dirname, 'snitch/og.png'));

    if (p === '/auth/login') {
      const st = crypto.randomBytes(12).toString('hex');
      const back = ORIGIN + BASE + 'auth/return?' + new URLSearchParams({ next: q.get('next') || '', h: q.get('h') || '', st }).toString();
      const to = STEAM_OP + '?' + new URLSearchParams({
        'openid.ns': 'http://specs.openid.net/auth/2.0', 'openid.mode': 'checkid_setup', 'openid.return_to': back, 'openid.realm': ORIGIN,
        'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select', 'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select'
      }).toString();
      return redirect(res, to, setCookie('jbg_st', st, 600));
    }
    if (p === '/auth/return') {
      if (!q.get('st') || q.get('st') !== cookies(req).jbg_st) return redirect(res, BASE + '?err=state');
      const id = await Steam.verify(q, ORIGIN + BASE + 'auth/return').catch(() => null);
      if (!id) return redirect(res, BASE + '?err=steam');
      PROFILES.delete(id); // always take a fresh name and picture at sign-in
      const pr = await lookup(id);
      return login(res, { id, name: pr.name, avatar: pr.avatar }, safeNext(q));
    }
    if (p === '/auth/logout') return redirect(res, BASE, setCookie('jbg', '', 0));
    if (p === '/auth/dev' && DEV_AUTH) {
      const n = Math.max(1, Math.min(99, +q.get('n') || 1));
      return login(res, { id: '765611979603' + String(10000 + n), name: cleanName(q.get('name') || 'Dev ' + n), avatar: '' }, safeNext(q));
    }

    let me = userOf(req);
    if (p === '/api/me') {
      if (!me) return json(res, 401, { error: 'signin' });
      const raw = unsign(cookies(req).jbg);
      if (!me.avatar && !DEV_AUTH) { const pr = await lookup(me.id).catch(() => null); if (pr && pr.ok) me = { id: me.id, name: pr.name, avatar: pr.avatar }; } // placeholder session: try Steam again now
      if (raw.name !== me.name || raw.avatar !== me.avatar) { res.setHeader('Set-Cookie', sessionCookie(me)); } // store the repaired name in the session
      return json(res, 200, me);
    }
    if (p === '/api/games') return json(res, 200, CATALOG);
    if (!me) return json(res, 401, { error: 'signin' });
    if (p === '/api/ping') { touch(me); return json(res, 200, { ok: true }); }
    if (p === '/api/hub') { touch(me); const list = roomList(); return json(res, 200, { rooms: list, online: onlineList(list), stats: topStats() }); }
    if (p === '/api/rooms') {
      const out = [];
      rooms.forEach((e, code) => { if (!e.socks.size) return; const i = e.api.info(), g = CATALOG.find((c) => c.id === e.game); out.push({ code, game: e.game, title: g.name, url: g.url || '', host: i.host, n: i.n, max: i.max, phase: i.phase }); });
      return json(res, 200, out);
    }
    if (p === '/api/room') {
      const e = rooms.get((q.get('code') || '').toUpperCase());
      return e ? json(res, 200, { game: e.game, url: (CATALOG.find((c) => c.id === e.game) || {}).url || '' }) : json(res, 404, { error: 'No room with that code.' });
    }
    if (p === '/api/stats') {
      const top = Object.keys(STATS.players).map((id) => { const s = STATS.players[id]; if (!s.avatar && !DEV_AUTH) lookup(id).catch(() => {}); return { id, name: s.name, avatar: s.avatar, wins: s.wins, plays: s.plays }; })
        .sort((a, b) => b.wins - a.wins || b.plays - a.plays).slice(0, 10);
      return json(res, 200, top);
    }
    res.writeHead(404); res.end('Not found');
  } catch (e) { console.error(e); try { res.writeHead(500); res.end('Server error'); } catch (x) {} }
});

/* ---------- websocket ---------- */
const wss = new WebSocketServer({ noServer: true, maxPayload: 16384 });
server.on('upgrade', (req, socket, head) => {
  const p = req.url.split('?')[0];
  if (p !== '/ws' && p !== '/snitch/ws') return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => { ws.user = userOf(req); ws.defaultGame = p === '/snitch/ws' ? 'snitch' : null; wss.emit('connection', ws); });
});
wss.on('connection', (ws) => {
  ws.alive = true; ws.count = 0; ws.since = Date.now();
  if (!ws.user) { tx(ws, { t: 'err', m: 'Sign in with Steam to play.', fatal: true, auth: true }); return ws.close(); }
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', (raw) => {
    const now = Date.now();
    if (now - ws.since > 5000) { ws.since = now; ws.count = 0; }
    if (++ws.count > 200) return; // rate limit: 200 messages per 5s (drawing sends a lot)
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'create') {
      const gid = ws.defaultGame || m.game;
      if (gid !== 'snitch' && !GAMES[gid]) return tx(ws, { t: 'err', m: 'Unknown game.', fatal: true });
      if (ws.defaultGame && gid !== ws.defaultGame) return;
      if (rooms.size >= MAX_ROOMS) return tx(ws, { t: 'err', m: 'Server is full. Try again later.', fatal: true });
      detach(ws, true);
      const r = makeRoom(gid);
      logEv({ e: 'room', game: gid, code: r.code, by: ws.user.id, name: ws.user.name });
      return attach(ws, r.code, r.entry);
    }
    if (m.t === 'join') {
      const code = String(m.code || '').toUpperCase(), entry = rooms.get(code);
      if (!entry) return tx(ws, { t: 'err', m: 'No room with that code.', fatal: true });
      if ((entry.game === 'snitch') !== (ws.defaultGame === 'snitch')) return tx(ws, { t: 'err', m: 'That room is a different game.', fatal: true, game: entry.game });
      if (ws.sn && ws.sn.code !== code) detach(ws, true);
      return attach(ws, code, entry);
    }
    if (!ws.sn) return;
    const entry = rooms.get(ws.sn.code);
    if (!entry) return;
    if (m.t === 'act') { try { entry.api.act(ws.sn.id, m.a); } catch (e) { console.error(e); } }
    else if (m.t === 'leave') detach(ws, true);
  });
  ws.on('close', () => detach(ws, false));
  ws.on('error', () => {});
});
setInterval(() => {
  wss.clients.forEach((ws) => { if (!ws.alive) return ws.terminate(); ws.alive = false; try { ws.ping(); } catch (e) {} });
  const now = Date.now();
  rooms.forEach((e, code) => { if (!e.socks.size && e.emptySince && now - e.emptySince > IDLE_MS) { e.api.destroy(); rooms.delete(code); } });
  SEEN.forEach((v, id) => { if (now - v.t > 60000) SEEN.delete(id); });
}, 30000);

// what is happening right now, for the admin page; and a sample every 10 minutes while anyone is around
let liveN = 0;
function writeLive() {
  const list = roomList(), online = onlineList(list).length;
  const o = { t: Date.now(), online, sockets: wss.clients.size, rooms: list.map((r) => ({ code: r.code, game: r.game, title: r.title, host: r.host, n: r.n, max: r.max, phase: r.phase })), catalog: CATALOG.map((c) => ({ id: c.id, name: c.name, cat: c.cat })) };
  fs.writeFile(LIVE_FILE + '.tmp', JSON.stringify(o), (e) => { if (!e) fs.rename(LIVE_FILE + '.tmp', LIVE_FILE, () => {}); });
  if (++liveN % 40 === 0 && online > 0) logEv({ e: 'tick', online, rooms: list.length, playing: list.filter((r) => r.phase === 'play').reduce((a, r) => a + r.n, 0) });
}
setInterval(writeLive, 15000); setTimeout(writeLive, 1500);

server.listen(PORT, HOST, () => console.log('JBlock Games on http://' + HOST + ':' + PORT + ' public ' + ORIGIN + BASE + (DEV_AUTH ? ' (DEV_AUTH on)' : '')));
