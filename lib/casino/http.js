// Casino HTTP API. Mounted by server.js under /casino. All money logic lives in bank.js.
'use strict';
const fs = require('fs');
const path = require('path');
const B = require('./bank');

module.exports = function casino(opts) { // { dataDir, origin, base, dev, userOf, appHtml, sendFile, pubDir }
  let bank = null, cfg = null, note = '';
  const cfgFile = path.join(opts.dataDir, 'casino.json');
  try { cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8')); bank = B.SqlBank(cfg); }
  catch (e) {
    if (opts.dev) { // local development: fake balances, never real JBC
      const bal = {}; for (let n = 1; n <= 9; n++) bal[B.sidOf('765611979603' + (10000 + n))] = { coins: 100, name: 'Dev ' + n };
      bank = B.MemBank({ balances: bal, vault: 500 }); cfg = { admins: ['76561197960310001'] }; note = 'dev';
    } else note = e.code === 'ENOENT' ? 'not configured' : 'config error: ' + e.message;
  }
  if (!bank) console.log('Casino is off (' + note + ').'); else console.log('Casino is on (' + bank.kind + ').');
  const admins = (cfg && cfg.admins) || [];
  const page = fs.readFileSync(path.join(opts.pubDir, 'casino.html'), 'utf8').replace('/*APPCSS*/', (/<style>([\s\S]*?)<\/style>/.exec(opts.appHtml) || [])[1] || '');
  const queues = new Map(), lastHit = new Map(), lastTick = new Map();
  function serial(key, fn) { const prev = queues.get(key) || Promise.resolve(); const p = prev.then(fn, fn); queues.set(key, p.catch(() => {})); p.finally(() => { if (queues.get(key) === p) queues.delete(key); }).catch(() => {}); return p; }
  function json(res, code, o) { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); }
  function body(req) {
    return new Promise((resolve, reject) => {
      let d = '', big = false; req.setEncoding('utf8');
      req.on('data', (c) => { if (big) return; d += c; if (d.length > 4096) { big = true; d = ''; } }); // keep reading so the reply can be sent, but store nothing
      req.on('end', () => { if (big) { const e = new Error('That request is too large.'); e.user = true; return reject(e); } try { const o = JSON.parse(d || '{}'); resolve(o && typeof o === 'object' ? o : {}); } catch (e) { const x = new Error('Bad request.'); x.user = true; reject(x); } });
      req.on('error', reject);
    });
  }
  if (bank) setInterval(() => { B.sweep(bank, Date.now()).catch((e) => console.error('[casino sweep]', e.message)); }, 4000).unref();

  async function handle(req, res, p) {
    if (p === '/casino') { const qi = (req.url || '').indexOf('?'); res.writeHead(302, { Location: opts.base + 'casino/' + (qi >= 0 ? req.url.slice(qi) : '') }); return res.end(); }   // keep the query string
    if (p === '/casino/' && req.method === 'GET') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }); return res.end(page); }
    if (p.startsWith('/casino/static/') && req.method === 'GET') { const f = path.normalize(path.join(opts.pubDir, p.slice(15))); if (!f.startsWith(opts.pubDir + path.sep)) { res.writeHead(403); return res.end(); } return opts.sendFile(res, f); }
    if (!p.startsWith('/casino/api/')) { res.writeHead(404); return res.end('Not found'); }
    const me = opts.userOf(req);
    if (!me) return json(res, 401, { error: 'Sign in with Steam first.' });
    if (!bank) return json(res, 503, { error: 'The casino is not set up on this server yet.' });
    const user = { sid: B.sidOf(me.id), name: me.name }, isAdmin = admins.indexOf(me.id) >= 0;
    if (!user.sid) return json(res, 400, { error: 'Bad account.' });
    const ep = p.slice(12);
    try {
      if (req.method === 'GET') {
        if (ep === 'state') { const s = await B.status(bank, user, Date.now()); s.me = { id: me.id, name: me.name, avatar: me.avatar, admin: isAdmin }; return json(res, 200, s); }
        if (ep === 'history') return json(res, 200, await bank.history(user.sid, 100));
        if (ep === 'stats') { // the signed-in player's own record, nobody else's
          const u = new URL(req.url || '', 'http://x').searchParams, g = String(u.get('game') || ''), pg = parseInt(u.get('page'), 10);
          return json(res, 200, await bank.stats(user.sid, /^[a-z]{1,20}$/.test(g) ? g : '', pg >= 1 && pg <= 100000 ? pg : 1, 25));
        }
        if (ep === 'admin' && isAdmin) return json(res, 200, await bank.admin());
        return json(res, 404, { error: 'Not found' });
      }
      if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
      // Cross-site request protection: browsers will not send this header or JSON body from another site without permission.
      if (req.headers['x-jb-casino'] !== '1' || !/^application\/json/.test(req.headers['content-type'] || '') || (req.headers.origin && req.headers.origin !== opts.origin)) return json(res, 403, { error: 'Request blocked.' });
      const b = await body(req), now = Date.now();
      // Clicks are limited to one every 120 ms. The page's own background check on a running round ("tick") has its own
      // limit, so it can never make a real click, like cashing out, bounce with "Slow down".
      const isTick = ep === 'act' && b.action && b.action.type === 'tick', hits = isTick ? lastTick : lastHit, gap = isTick ? 80 : 120;
      if (now - (hits.get(me.id) || 0) < gap) return json(res, 429, { error: 'Slow down a little.' });
      hits.set(me.id, now); if (hits.size > 5000) hits.clear();
      if (ep === 'play') return json(res, 200, await serial(me.id, () => B.play(bank, user, String(b.game || ''), b.input, Date.now())));
      if (ep === 'act') {
        try { return json(res, 200, await serial(me.id, () => B.act(bank, user, b.action, Date.now()))); }
        catch (e) {
          // The round this page is asking about was already finished by the server (a crash that passed its point, a hand left too long).
          // Send that finished round back so the page shows what happened instead of carrying on as if it were still open.
          if (!e.user || !/No open round/.test(e.message) || !b.id) throw e;
          const lr = await bank.lastRound(user.sid); if (!lr || String(lr.id) !== String(b.id)) throw e;
          const st = await B.status(bank, user, Date.now()); return json(res, 200, { balance: st.balance, round: lr, late: true });
        }
      }
      if (ep === 'seed') return json(res, 200, await serial(me.id, () => B.rotate(bank, user, b.clientSeed)));
      if (ep === 'admin' && isAdmin) {
        if (typeof b.enabled === 'boolean') await bank.setSetting('enabled', b.enabled ? '1' : '0');
        if (Number.isInteger(b.maxBet) && b.maxBet >= 1 && b.maxBet <= 100) await bank.setSetting('max_bet', b.maxBet);
        if (Number.isInteger(b.maxProfit) && b.maxProfit >= 1 && b.maxProfit <= 1000) await bank.setSetting('max_profit', b.maxProfit);
        if (Number.isInteger(b.vaultDelta) && b.vaultDelta !== 0 && Math.abs(b.vaultDelta) <= 100000) await bank.vaultAdjust(b.vaultDelta, me.name + ' (' + me.id + ')', String(b.reason || 'admin adjustment'));
        return json(res, 200, await bank.admin());
      }
      return json(res, 404, { error: 'Not found' });
    } catch (e) {
      if (e && e.user) return json(res, 400, { error: e.message });
      console.error('[casino]', ep, e);
      return json(res, 500, { error: 'Something went wrong on our side. If a bet was in progress it was cancelled and nothing was taken.' });
    }
  }
  return { handle, on: !!bank, kind: bank ? bank.kind : note };
};
