// Casino money flow. Every bet and payout runs inside one database transaction with the player's balance row,
// the house vault row and the round row locked, so nothing can be spent twice, paid twice or paid from thin air.
//
// Invariants (checked by test/casino-bank.js):
//   1. JBC is never created or destroyed by play: player balances + vault + escrow of open rounds is constant.
//   2. The vault never goes below zero. A bet is refused unless the vault can already cover its largest possible payout.
//   3. A round is settled exactly once. A player has at most one open round.
'use strict';
const fair = require('./fair');
const { G, E } = require('./games');

function sidOf(steam64) { // 7656119xxxxxxxxxx -> STEAM_0:Y:Z, the format the JBC tables use
  if (!/^\d{17}$/.test(steam64)) return null;
  const v = BigInt(steam64) - 76561197960265728n; if (v < 0n) return null;
  return 'STEAM_0:' + (v % 2n) + ':' + (v / 2n);
}
// Money is handled as whole hundredths of a JBC ("cents") everywhere in this file, so there is no floating point drift.
const toC = (x) => { const c = Math.round(x * 100); if (!Number.isFinite(x) || Math.abs(x * 100 - c) > 1e-6) throw new Error('not a 0.01 JBC amount: ' + x); return c; };
const whole = (n, max) => { if (!Number.isInteger(n) || n < 0 || n > max) throw new Error('payout out of range: ' + n + ' / ' + max); return n; };

async function limits(t) { return { maxBet: Math.max(1, Math.min(100, +(await t.setting('max_bet', '5')) || 5)), maxProfit: Math.max(1, Math.min(1000, +(await t.setting('max_profit', '100')) || 100)) }; }

async function settle(t, user, game, id, r, payout, bal, stateObj, view) {
  whole(payout, r.escrow);
  await t.addVault(r.escrow - payout);            // release the reserve, keep what was not won
  if (payout > 0) { bal = await t.addCoins(user.sid, payout); await t.ledger(user.sid, user.name, 'casino_win', payout, bal, game.name + ' win', 'casino:' + id); }
  await t.updateRound(id, { state: 'settled', payout, bet: r.bet, detail: stateObj || null, result: view });
  return bal;
}

async function play(bank, user, gameId, raw, now) {
  const game = G[gameId]; if (!game) throw E('Unknown game.');
  return bank.tx(async (t) => {
    if ((await t.setting('enabled', '1')) !== '1') throw E('The casino is closed right now.');
    const c = game.check(raw && typeof raw === 'object' ? raw : {}, await limits(t));
    if (await t.blacklisted(user.sid)) throw E('This account is not allowed to use JBC.');
    const p = await t.player(user.sid);
    if (!p) throw E('You do not have a JBC balance yet. Earn some on the servers first.');
    const betC = toC(c.bet), maxC = toC(c.maxPayout);
    if (p.coins < betC) throw E('Not enough JBC. You have ' + p.coins / 100 + '.');
    const vault = await t.vault();
    if (await t.openRound(user.sid)) throw E('Finish your open round first.');
    if (vault + betC < maxC) throw E('The house cannot cover that bet right now. Try a smaller one.');
    const seed = await t.seed(user.sid), rng = fair.stream(seed.serverSeed, seed.clientSeed, seed.nonce);
    await t.bumpNonce(user.sid);
    let bal = await t.addCoins(user.sid, -betC);
    await t.addVault(betC - maxC);        // stake goes in, the largest possible payout is set aside
    const row = { sid: user.sid, name: user.name, game: gameId, bet: betC, escrow: maxC, nonce: seed.nonce, serverHash: fair.sha(seed.serverSeed), clientSeed: seed.clientSeed, input: c.input };
    const first = game.stepped ? game.start(c.input, rng, now) : null;
    const id = await t.insertRound(Object.assign({}, row, { state: 'open', detail: first ? first.state : null }));
    await t.ledger(user.sid, user.name, 'casino_bet', -betC, bal, game.name + ' bet', 'casino:' + id);
    if (!game.stepped) {
      const r = game.play(c.input, rng);
      bal = await settle(t, user, game, id, row, toC(r.payout), bal, null, r.out);
      return { balance: bal / 100, round: { id, game: gameId, bet: c.bet, payout: r.payout, done: true, out: r.out, nonce: seed.nonce } };
    }
    if (first.done) {
      const v = game.view(first.state, now, true);
      bal = await settle(t, user, game, id, row, toC(first.payout), bal, first.state, v);
      return { balance: bal / 100, round: { id, game: gameId, bet: c.bet, payout: first.payout, done: true, view: v, nonce: seed.nonce } };
    }
    return { balance: bal / 100, round: { id, game: gameId, bet: c.bet, done: false, view: game.view(first.state, now, false), nonce: seed.nonce } };
  });
}

async function act(bank, user, action, now) {
  return bank.tx(async (t) => {
    const p = await t.player(user.sid); if (!p) throw E('No open round.');
    await t.vault();
    const r = await t.openRound(user.sid); if (!r) throw E('No open round.');
    const game = G[r.game];
    const res = game.act(r.state, action && typeof action === 'object' ? action : {}, now);
    let bal = p.coins;
    if (res.extraBet) {                           // doubling down, splitting or insuring: the extra stake is taken now
      const xC = toC(res.extraBet);               // insurance is half a bet, so this can be x.50
      if (!Number.isInteger(xC) || xC < 1) throw new Error('bad extra bet');
      if (p.coins < xC) throw E('Not enough JBC to ' + (res.extraLabel || 'double') + '.');
      bal = await t.addCoins(user.sid, -xC); await t.addVault(xC); r.bet += xC;
      await t.ledger(user.sid, user.name, 'casino_bet', -xC, bal, game.name + ' ' + (res.extraLabel || 'double'), 'casino:' + r.id);
    }
    if (res.done) {
      const v = game.view(res.state, now, true);
      bal = await settle(t, user, game, r.id, r, toC(res.payout), bal, res.state, v);
      return { balance: bal / 100, round: { id: r.id, game: r.game, bet: r.bet / 100, payout: res.payout, done: true, view: v } };
    }
    if (action.type !== 'tick') await t.updateRound(r.id, { detail: res.state, bet: r.bet });
    return { balance: bal / 100, round: { id: r.id, game: r.game, bet: r.bet / 100, done: false, view: game.view(res.state, now, false) } };
  });
}

async function status(bank, user, now) {
  return bank.tx(async (t) => {
    const p = await t.player(user.sid), L = await limits(t), vault = await t.vault(), r = await t.openRound(user.sid), seed = await t.seed(user.sid);
    return {
      enabled: (await t.setting('enabled', '1')) === '1', balance: p ? p.coins / 100 : 0, hasAccount: !!p, limits: L, houseOk: vault >= L.maxProfit * 100,
      open: r ? { id: r.id, game: r.game, bet: r.bet / 100, done: false, view: G[r.game].view(r.state, now, false) } : null,
      fair: { serverHash: fair.sha(seed.serverSeed), clientSeed: seed.clientSeed, nonce: seed.nonce, previous: seed.prev || null },
      games: Object.keys(G).map((id) => ({ id, name: G[id].name }))
    };
  });
}

// Rotating reveals the old server seed so past rounds can be verified, and commits to a fresh one.
async function rotate(bank, user, clientSeed) {
  return bank.tx(async (t) => {
    await t.player(user.sid); await t.vault();
    if (await t.openRound(user.sid)) throw E('Finish your open round first.');
    const cs = String(clientSeed || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
    const old = await t.seed(user.sid);
    await t.newSeed(user.sid, fair.newSeed(), cs || old.clientSeed, { serverSeed: old.serverSeed, clientSeed: old.clientSeed, nonces: old.nonce });
    const s = await t.seed(user.sid);
    return { serverHash: fair.sha(s.serverSeed), clientSeed: s.clientSeed, nonce: s.nonce, previous: s.prev };
  });
}

// Finishes rounds a player walked away from: blackjack stands, mines cashes out, crash resolves by the clock.
async function sweep(bank, now) {
  const open = await bank.listOpen(); let n = 0;
  for (const r of open) {
    const game = G[r.game]; if (!game) continue;
    try {
      const a = game.ttl ? (now - r.createdAt > game.ttl ? game.expire(r.state, now) : null) : game.expire(r.state, now);
      if (a) { await act(bank, { sid: r.sid, name: r.name }, a, now); n++; }
    } catch (e) { if (!e.user) console.error('[casino sweep]', e); }
  }
  return n;
}

/* ---------- a player's own record: totals, per game, last 30 days, one page of bets ---------- */
function statsShape(games, days, today, rows, page, per, count) {
  const N = (v) => Math.round(Number(v || 0) * 100) / 100, sum = (a, k) => N(a.reduce((n, r) => n + Number(r[k] || 0), 0));
  const g = games.map((r) => ({ game: r.game, n: Number(r.n), wagered: N(r.w), paid: N(r.p), wins: Number(r.wins), pushes: Number(r.pushes), best: N(r.best), mult: N(r.mult), first: Number(r.first) })).sort((a, b) => b.wagered - a.wagered);
  const d = days.map((r) => ({ d: r.d, n: Number(r.n), wagered: N(r.w), paid: N(r.p) }));
  const span = (list) => ({ n: list.reduce((n, r) => n + r.n, 0), wagered: sum(list, 'wagered'), paid: sum(list, 'paid') });
  const total = Object.assign(span(g), { wins: g.reduce((n, r) => n + r.wins, 0), pushes: g.reduce((n, r) => n + r.pushes, 0), best: g.reduce((n, r) => Math.max(n, r.best), 0), mult: g.reduce((n, r) => Math.max(n, r.mult), 0), first: g.reduce((n, r) => (r.first && (!n || r.first < n) ? r.first : n), 0) });
  return { total, games: g, days: d, today: span(d.filter((r) => r.d === today)), week: span(d.slice().filter((r) => r.d > weekAgo(today))), day: today,
    rows: rows.map((r) => ({ id: Number(r.id), game: r.game, bet: N(r.bet), payout: N(r.payout), at: Number(r.at) })), page, pages: Math.max(1, Math.ceil(count / per)), count };
}
function weekAgo(day) { const t = new Date(day + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - 7); return t.toISOString().slice(0, 10); }

/* ---------- in-memory bank: local development and tests only ---------- */
function MemBank(init) {
  let S = Object.assign({ balances: {}, vault: 0, settings: {}, seeds: {}, rounds: [], ledger: [], vaultLog: [], blacklist: [], nextId: 1 }, init || {});
  let chain = Promise.resolve();
  const t = {
    setting: async (k, d) => (S.settings[k] === undefined ? d : S.settings[k]),
    blacklisted: async (sid) => S.blacklist.indexOf(sid) >= 0,
    player: async (sid) => (S.balances[sid] ? { coins: toC(S.balances[sid].coins), name: S.balances[sid].name } : null),
    addCoins: async (sid, d) => { const b = S.balances[sid]; if (!b || toC(b.coins) + d < 0) throw new Error('balance would go negative'); const n = toC(b.coins) + d; b.coins = n / 100; return n; },
    vault: async () => toC(S.vault),
    addVault: async (d) => { const n = toC(S.vault) + d; if (n < 0) throw new Error('vault would go negative'); S.vault = n / 100; return n; },
    seed: async (sid) => Object.assign({}, S.seeds[sid] || (S.seeds[sid] = { serverSeed: fair.newSeed(), clientSeed: 'jblock', nonce: 0, prev: null })),
    bumpNonce: async (sid) => { S.seeds[sid].nonce++; },
    newSeed: async (sid, ss, cs, prev) => { S.seeds[sid] = { serverSeed: ss, clientSeed: cs, nonce: 0, prev }; },
    openRound: async (sid) => { const r = S.rounds.find((x) => x.sid === sid && x.state === 'open'); return r ? { id: r.id, game: r.game, bet: toC(r.bet), escrow: toC(r.escrow), state: JSON.parse(JSON.stringify(r.detail)), createdAt: r.createdAt } : null; },
    insertRound: async (row) => { const id = S.nextId++; S.rounds.push(Object.assign({ id, payout: 0, createdAt: Date.now() }, JSON.parse(JSON.stringify(row)), { bet: row.bet / 100, escrow: row.escrow / 100 })); return id; },
    updateRound: async (id, f) => { const g = JSON.parse(JSON.stringify(f)); if (g.bet !== undefined) g.bet /= 100; if (g.payout !== undefined) g.payout /= 100; Object.assign(S.rounds.find((x) => x.id === id), g); },
    ledger: async (sid, name, type, amount, after, desc, ref) => { S.ledger.push({ sid, type, amount: amount / 100, after: after / 100, desc, ref }); }
  };
  return {
    kind: 'memory', state: () => S,
    stats: async (sid, game, page, per) => {
      const mine = S.rounds.filter((r) => r.sid === sid && r.state === 'settled'), day = (ms) => new Date(ms).toISOString().slice(0, 10), today = day(Date.now()), by = {}, dd = {};
      mine.forEach((r) => { const g = by[r.game] || (by[r.game] = { game: r.game, n: 0, w: 0, p: 0, wins: 0, pushes: 0, best: 0, mult: 0, first: r.createdAt }); g.n++; g.w += r.bet; g.p += r.payout; if (r.payout > r.bet) g.wins++; if (r.payout === r.bet) g.pushes++; g.best = Math.max(g.best, r.payout - r.bet); g.mult = Math.max(g.mult, r.payout / r.bet);
        const k = day(r.createdAt), d = dd[k] || (dd[k] = { d: k, n: 0, w: 0, p: 0 }); d.n++; d.w += r.bet; d.p += r.payout; });
      const list = mine.filter((r) => !game || r.game === game).reverse();
      return statsShape(Object.values(by), Object.values(dd).sort((a, b) => (a.d < b.d ? -1 : 1)).slice(-30), today, list.slice((page - 1) * per, page * per).map((r) => ({ id: r.id, game: r.game, bet: r.bet, payout: r.payout, at: r.createdAt })), page, per, list.length);
    },
    tx(fn) { const run = async () => { const snap = JSON.stringify(S); try { return await fn(t); } catch (e) { S = JSON.parse(snap); throw e; } }; const p = chain.then(run, run); chain = p.catch(() => {}); return p; },
    listOpen: async () => S.rounds.filter((r) => r.state === 'open').map((r) => ({ sid: r.sid, name: r.name, game: r.game, state: r.detail, createdAt: r.createdAt })),
    lastRound: async (sid) => { const r = S.rounds.filter((x) => x.sid === sid && x.state === 'settled').slice(-1)[0]; return r ? { id: r.id, game: r.game, bet: r.bet, payout: r.payout, done: true, view: r.result } : null; },
    history: async (sid, n) => S.rounds.filter((r) => r.sid === sid && r.state === 'settled').slice(-n).reverse().map((r) => ({ id: r.id, game: r.game, bet: r.bet, payout: r.payout, nonce: r.nonce, at: r.createdAt })),
    admin: async () => ({ vault: S.vault, enabled: S.settings.enabled !== '0', today: { rounds: S.rounds.length, wagered: S.rounds.reduce((n, r) => n + r.bet, 0), paid: S.rounds.reduce((n, r) => n + r.payout, 0) }, all: { rounds: S.rounds.length, wagered: 0, paid: 0 }, recent: S.rounds.slice(-30).reverse().map((r) => ({ id: r.id, name: r.name, game: r.game, bet: r.bet, payout: r.payout, state: r.state, at: r.createdAt })), top: [], log: S.vaultLog.slice(-10).reverse() }),
    setSetting: async (k, v) => { S.settings[k] = String(v); },
    vaultAdjust(delta, by, reason) { return this.tx(async () => { const n = toC(S.vault) + toC(delta); if (n < 0) throw E('The vault does not hold that much.'); S.vault = n / 100; S.vaultLog.push({ delta, by, reason, after: S.vault, at: Date.now() }); return S.vault; }); }
  };
}

/* ---------- MariaDB bank: the real thing ---------- */
function SqlBank(cfg) {
  const mysql = require('mysql2/promise');
  const pool = mysql.createPool(Object.assign({ connectionLimit: 6, waitForConnections: true, queueLimit: 200, dateStrings: false, supportBigNumbers: true }, cfg.db));
  const COIN = '`' + cfg.coinDb + '`', CAS = '`' + cfg.casinoDb + '`';
  const J = (x) => (x === null || x === undefined ? null : JSON.stringify(x));
  const D = (c) => (c / 100).toFixed(2), P = (v) => Math.round(Number(v) * 100); // cents <-> DECIMAL(n,2)
  function T(c) {
    const q = async (sql, args) => (await c.query(sql, args))[0];
    return {
      setting: async (k, d) => { const r = await q('SELECT v FROM ' + CAS + '.settings WHERE k=?', [k]); return r.length ? r[0].v : d; },
      blacklisted: async (sid) => (await q('SELECT 1 FROM ' + COIN + '.jbc_blacklist WHERE steam_id=? LIMIT 1', [sid])).length > 0,
      player: async (sid) => { const r = await q('SELECT coins, name FROM ' + COIN + '.balances WHERE steam_id=? FOR UPDATE', [sid]); return r.length ? { coins: P(r[0].coins), name: r[0].name } : null; },
      addCoins: async (sid, d) => {
        const r = await q('UPDATE ' + COIN + '.balances SET coins = coins + ? WHERE steam_id=? AND coins + ? >= 0', [D(d), sid, D(d)]);
        if (r.affectedRows !== 1) throw new Error('balance would go negative');
        return P((await q('SELECT coins FROM ' + COIN + '.balances WHERE steam_id=?', [sid]))[0].coins);
      },
      vault: async () => P((await q('SELECT balance FROM ' + CAS + '.vault WHERE id=1 FOR UPDATE'))[0].balance),
      addVault: async (d) => { const r = await q('UPDATE ' + CAS + '.vault SET balance = balance + ? WHERE id=1 AND balance + ? >= 0', [D(d), D(d)]); if (r.affectedRows !== 1) throw new Error('vault would go negative'); },
      seed: async (sid) => {
        let r = await q('SELECT * FROM ' + CAS + '.seeds WHERE steam_id=? FOR UPDATE', [sid]);
        if (!r.length) { await q('INSERT INTO ' + CAS + '.seeds (steam_id, server_seed, client_seed, nonce) VALUES (?,?,?,0)', [sid, fair.newSeed(), 'jblock']); r = await q('SELECT * FROM ' + CAS + '.seeds WHERE steam_id=? FOR UPDATE', [sid]); }
        return { serverSeed: r[0].server_seed, clientSeed: r[0].client_seed, nonce: r[0].nonce, prev: r[0].prev ? JSON.parse(r[0].prev) : null };
      },
      bumpNonce: async (sid) => { await q('UPDATE ' + CAS + '.seeds SET nonce = nonce + 1 WHERE steam_id=?', [sid]); },
      newSeed: async (sid, ss, cs, prev) => { await q('UPDATE ' + CAS + '.seeds SET server_seed=?, client_seed=?, nonce=0, prev=? WHERE steam_id=?', [ss, cs, J(prev), sid]); },
      openRound: async (sid) => { const r = await q("SELECT id, game, bet, escrow, detail, UNIX_TIMESTAMP(created_at)*1000 at FROM " + CAS + ".rounds WHERE steam_id=? AND state='open' ORDER BY id LIMIT 1 FOR UPDATE", [sid]); return r.length ? { id: r[0].id, game: r[0].game, bet: P(r[0].bet), escrow: P(r[0].escrow), state: JSON.parse(r[0].detail), createdAt: Number(r[0].at) } : null; },
      insertRound: async (row) => (await q('INSERT INTO ' + CAS + '.rounds (steam_id, name, game, bet, escrow, state, nonce, server_hash, client_seed, input, detail) VALUES (?,?,?,?,?,?,?,?,?,?,?)', [row.sid, String(row.name || '').slice(0, 64), row.game, D(row.bet), D(row.escrow), row.state, row.nonce, row.serverHash, row.clientSeed, J(row.input), J(row.detail)])).insertId,
      updateRound: async (id, f) => {
        if (f.state === 'settled') { const r = await q("UPDATE " + CAS + ".rounds SET state='settled', payout=?, bet=?, detail=?, result=?, settled_at=NOW() WHERE id=? AND state='open'", [D(f.payout), D(f.bet), J(f.detail), J(f.result), id]); if (r.affectedRows !== 1) throw new Error('round already settled'); }
        else await q("UPDATE " + CAS + ".rounds SET detail=?, bet=? WHERE id=? AND state='open'", [J(f.detail), D(f.bet), id]);
      },
      vaultLog: async (delta, by, reason, after) => { await q('INSERT INTO ' + CAS + '.vault_log (delta, by_name, reason, balance_after) VALUES (?,?,?,?)', [D(delta), String(by).slice(0, 64), String(reason || '').slice(0, 200), D(after)]); },
      ledger: async (sid, name, type, amount, after, desc, ref) => { await q('INSERT INTO ' + COIN + '.transactions (steam_id, player_name, type, amount, balance_after, description, reference_id) VALUES (?,?,?,?,?,?,?)', [sid, String(name || '').slice(0, 64), type, D(amount), D(after), desc, ref]); }
    };
  }
  async function tx(fn, tries) {
    const c = await pool.getConnection();
    try {
      await c.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED'); await c.beginTransaction();
      const out = await fn(T(c)); await c.commit(); return out;
    } catch (e) {
      try { await c.rollback(); } catch (x) {}
      if ((e.code === 'ER_LOCK_DEADLOCK' || e.code === 'ER_LOCK_WAIT_TIMEOUT') && (tries || 0) < 3) { c.release(); return tx(fn, (tries || 0) + 1); }
      throw e;
    } finally { try { c.release(); } catch (x) {} }
  }
  const one = async (sql, args) => (await pool.query(sql, args))[0];
  return {
    kind: 'mariadb', tx, pool,
    stats: async (sid, game, page, per) => {
      const R = CAS + ".rounds WHERE steam_id=? AND state='settled'";
      const games = await one("SELECT game, COUNT(*) n, SUM(bet) w, SUM(payout) p, SUM(payout>bet) wins, SUM(payout=bet) pushes, MAX(payout-bet) best, MAX(payout/bet) mult, UNIX_TIMESTAMP(MIN(created_at))*1000 first FROM " + R + " GROUP BY game", [sid]);
      const days = await one("SELECT DATE_FORMAT(created_at,'%Y-%m-%d') d, COUNT(*) n, SUM(bet) w, SUM(payout) p FROM " + R + " AND created_at >= CURDATE() - INTERVAL 29 DAY GROUP BY d ORDER BY d", [sid]);
      const today = (await one("SELECT DATE_FORMAT(CURDATE(),'%Y-%m-%d') t"))[0].t;
      const count = games.reduce((n, r) => n + (!game || r.game === game ? Number(r.n) : 0), 0);
      const rows = await one("SELECT id, game, bet, payout, UNIX_TIMESTAMP(created_at)*1000 at FROM " + R + (game ? " AND game=?" : "") + " ORDER BY id DESC LIMIT ? OFFSET ?", (game ? [sid, game] : [sid]).concat([per, (page - 1) * per]));
      return statsShape(games, days, today, rows, page, per, count);
    },
    listOpen: async () => (await one("SELECT steam_id sid, name, game, detail, UNIX_TIMESTAMP(created_at)*1000 at FROM " + CAS + ".rounds WHERE state='open'")).map((r) => ({ sid: r.sid, name: r.name, game: r.game, state: JSON.parse(r.detail), createdAt: Number(r.at) })),
    lastRound: async (sid) => { const r = await one("SELECT id, game, bet, payout, result FROM " + CAS + ".rounds WHERE steam_id=? AND state='settled' ORDER BY id DESC LIMIT 1", [sid]); return r.length && r[0].result ? { id: Number(r[0].id), game: r[0].game, bet: Number(r[0].bet), payout: Number(r[0].payout), done: true, view: JSON.parse(r[0].result) } : null; },
    history: async (sid, n) => (await one("SELECT id, game, bet, payout, nonce, UNIX_TIMESTAMP(created_at)*1000 at FROM " + CAS + ".rounds WHERE steam_id=? AND state='settled' ORDER BY id DESC LIMIT ?", [sid, n])).map((r) => Object.assign({}, r, { bet: Number(r.bet), payout: Number(r.payout), at: Number(r.at) })),
    admin: async () => {
      const agg = async (where) => { const r = (await one("SELECT COUNT(*) rounds, COALESCE(SUM(bet),0) wagered, COALESCE(SUM(payout),0) paid FROM " + CAS + ".rounds WHERE state='settled'" + where))[0]; return { rounds: Number(r.rounds), wagered: Number(r.wagered), paid: Number(r.paid) }; };
      return {
        vault: Number((await one('SELECT balance FROM ' + CAS + '.vault WHERE id=1'))[0].balance), enabled: ((await one("SELECT v FROM " + CAS + ".settings WHERE k='enabled'"))[0] || { v: '1' }).v === '1',
        today: await agg(' AND created_at >= CURDATE()'), all: await agg(''),
        recent: (await one('SELECT id, name, game, bet, payout, state, UNIX_TIMESTAMP(created_at)*1000 at FROM ' + CAS + '.rounds ORDER BY id DESC LIMIT 40')).map((r) => Object.assign({}, r, { bet: Number(r.bet), payout: Number(r.payout), at: Number(r.at) })),
        top: (await one("SELECT name, COUNT(*) rounds, SUM(bet) wagered, SUM(payout) - SUM(bet) net FROM " + CAS + ".rounds WHERE state='settled' GROUP BY steam_id, name ORDER BY net DESC LIMIT 10")).map((r) => ({ name: r.name, rounds: Number(r.rounds), wagered: Number(r.wagered), net: Number(r.net) })),
        log: (await one('SELECT delta, by_name `by`, reason, balance_after after, UNIX_TIMESTAMP(created_at)*1000 at FROM ' + CAS + '.vault_log ORDER BY id DESC LIMIT 10')).map((r) => Object.assign({}, r, { delta: Number(r.delta), after: Number(r.after), at: Number(r.at) }))
      };
    },
    setSetting: async (k, v) => { await one('INSERT INTO ' + CAS + '.settings (k, v) VALUES (?,?) ON DUPLICATE KEY UPDATE v=VALUES(v)', [k, String(v)]); },
    vaultAdjust: (delta, by, reason) => tx(async (t) => {
      const v = await t.vault(), d = toC(delta); if (v + d < 0) throw E('The vault does not hold that much.');
      await t.addVault(d); await t.vaultLog(d, by, reason, v + d); return (v + d) / 100;
    }),
    close: () => pool.end()
  };
}

const SCHEMA = (cas) => [
  'CREATE DATABASE IF NOT EXISTS `' + cas + '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',
  'CREATE TABLE IF NOT EXISTS `' + cas + '`.vault (id TINYINT NOT NULL PRIMARY KEY, balance DECIMAL(12,2) NOT NULL, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, CONSTRAINT vault_not_negative CHECK (balance >= 0)) ENGINE=InnoDB',
  'CREATE TABLE IF NOT EXISTS `' + cas + '`.settings (k VARCHAR(40) NOT NULL PRIMARY KEY, v VARCHAR(200) NOT NULL) ENGINE=InnoDB',
  'CREATE TABLE IF NOT EXISTS `' + cas + '`.seeds (steam_id VARCHAR(32) NOT NULL PRIMARY KEY, server_seed CHAR(64) NOT NULL, client_seed VARCHAR(64) NOT NULL, nonce INT NOT NULL DEFAULT 0, prev TEXT NULL) ENGINE=InnoDB',
  "CREATE TABLE IF NOT EXISTS `" + cas + "`.rounds (id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY, steam_id VARCHAR(32) NOT NULL, name VARCHAR(64) NOT NULL DEFAULT '', game VARCHAR(20) NOT NULL, bet DECIMAL(12,2) NOT NULL, escrow DECIMAL(12,2) NOT NULL, payout DECIMAL(12,2) NOT NULL DEFAULT 0, state ENUM('open','settled') NOT NULL, nonce INT NOT NULL, server_hash CHAR(64) NOT NULL, client_seed VARCHAR(64) NOT NULL, input TEXT NULL, detail MEDIUMTEXT NULL, result MEDIUMTEXT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, settled_at DATETIME NULL, KEY by_player (steam_id, state), KEY by_time (created_at)) ENGINE=InnoDB",
  "CREATE TABLE IF NOT EXISTS `" + cas + "`.vault_log (id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, delta DECIMAL(12,2) NOT NULL, by_name VARCHAR(64) NOT NULL, reason VARCHAR(200) NOT NULL DEFAULT '', balance_after DECIMAL(12,2) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB"
];

module.exports = { play, act, status, rotate, sweep, sidOf, MemBank, SqlBank, SCHEMA };
