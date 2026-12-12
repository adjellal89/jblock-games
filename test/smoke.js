// Boots the server on a spare port and checks the pages people actually land on.
'use strict';
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');

const PORT = 39000 + Math.floor(Math.random() * 500);
const root = path.join(__dirname, '..');
const env = Object.assign({}, process.env, { PORT: String(PORT), HOST: '127.0.0.1', DEV_AUTH: '1', PUBLIC_ORIGIN: 'http://127.0.0.1:' + PORT, BASE_PATH: '/' });
const srv = spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
srv.stdout.on('data', (d) => { log += d; });
srv.stderr.on('data', (d) => { log += d; });

function get(p) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (res) => {
      let body = ''; res.on('data', (c) => { body += c; }); res.on('end', () => resolve({ code: res.statusCode, body }));
    }).on('error', reject);
  });
}
function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

(async () => {
  let bad = 0;
  const check = (name, ok) => { console.log((ok ? 'ok  ' : 'BAD ') + name); if (!ok) bad++; };
  try {
    for (let i = 0; i < 40; i++) { try { await get('/healthz'); break; } catch (e) { await wait(100); } }
    const h = await get('/healthz');
    check('healthz answers', h.code === 200 && JSON.parse(h.body).ok === true);
    check('hub page', (await get('/')).code === 200);
    check('snitch page', (await get('/snitch/')).code === 200);
    check('casino page', (await get('/casino/')).code === 200);
    check('api needs a sign-in', (await get('/api/me')).code === 401);
    check('unknown path is not served', (await get('/../server.js')).code !== 200);
  } catch (e) { console.log(log); console.log('TEST CRASH', e.message); bad++; }
  srv.kill();
  console.log(bad ? bad + ' CHECKS FAILED' : 'all good');
  process.exit(bad ? 1 : 0);
})();
