// Steam OpenID verification and public profile lookup (name + avatar). No API key needed.
'use strict';
const https = require('https');
const STEAM_OP = 'https://steamcommunity.com/openid/login';
function request(method, url, body, headers, hops) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, { method, headers: Object.assign({ 'User-Agent': 'Mozilla/5.0 (compatible; jblock-games/1.0)', 'Accept-Language': 'en' }, headers || {}), timeout: 8000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && method === 'GET' && (hops || 0) < 4) {
        res.resume(); return resolve(request('GET', new URL(res.headers.location, url).toString(), null, headers, (hops || 0) + 1));
      }
      let d = ''; res.setEncoding('utf8'); res.on('data', (c) => { d += c; if (d.length > 3e6) req.destroy(); }); res.on('end', () => resolve({ status: res.statusCode, body: d }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout'))); req.on('error', reject);
    if (body) req.write(body); req.end();
  });
}
const unent = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');
function cleanName(n) { return String(n || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24); }
function parseXml(b) {
  const name = /<steamID>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/steamID>/.exec(b);
  const head = b.split('<groups>')[0]; // group avatars come later in the file; only the profile's own counts
  const av = /<avatarMedium>\s*(?:<!\[CDATA\[)?(https:\/\/[^\]<\s]+)/.exec(head) || /<avatarFull>\s*(?:<!\[CDATA\[)?(https:\/\/[^\]<\s]+)/.exec(head);
  return name && cleanName(unent(name[1])) && av ? { name: cleanName(unent(name[1])), avatar: av[1] } : null;
}
function parseHtml(b) {
  const name = /<meta property="og:title" content="Steam Community :: ([^"]*)"/.exec(b) || /class="actual_persona_name">([^<]*)</.exec(b);
  const av = /<meta property="og:image" content="(https:\/\/avatars[^"]+)"/.exec(b);
  return name && cleanName(unent(name[1])) && av ? { name: cleanName(unent(name[1])), avatar: av[1].replace(/_full\./, '_medium.') } : null;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Returns { id, name, avatar, ok }. ok=false means Steam did not answer and the name is a placeholder.
async function profile(id) {
  const tries = [['xml', 'https://steamcommunity.com/profiles/' + id + '/?xml=1', parseXml], ['html', 'https://steamcommunity.com/profiles/' + id, parseHtml], ['xml', 'https://steamcommunity.com/profiles/' + id + '/?xml=1', parseXml]];
  for (let i = 0; i < tries.length; i++) {
    try {
      const r = await request('GET', tries[i][1]);
      const p = r.status === 200 ? tries[i][2](r.body) : null;
      if (p) return { id, name: p.name, avatar: p.avatar, ok: true };
      console.error('steam profile ' + id + ': ' + tries[i][0] + ' gave status ' + r.status + ', ' + r.body.length + ' bytes, no name');
    } catch (e) { console.error('steam profile ' + id + ': ' + tries[i][0] + ' failed, ' + e.message); }
    await sleep(400 * (i + 1));
  }
  return { id, name: 'Player ' + id.slice(-4), avatar: '', ok: false };
}
async function verify(q, returnPrefix) {
  if (q.get('openid.mode') !== 'id_res' || q.get('openid.op_endpoint') !== STEAM_OP) return null;
  const m = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/.exec(q.get('openid.claimed_id') || '');
  if (!m || !(q.get('openid.return_to') || '').startsWith(returnPrefix)) return null;
  const body = new URLSearchParams();
  q.forEach((v, k) => { if (k.startsWith('openid.')) body.set(k, v); });
  body.set('openid.mode', 'check_authentication');
  const r = await request('POST', STEAM_OP, body.toString(), { 'Content-Type': 'application/x-www-form-urlencoded' });
  return r.status === 200 && /(^|\n)is_valid\s*:\s*true/.test(r.body) ? m[1] : null;
}
module.exports = { STEAM_OP, profile, verify, parseXml, parseHtml, cleanName };
