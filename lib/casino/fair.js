// Provably fair randomness. Every outcome comes from HMAC-SHA256(serverSeed, clientSeed:nonce:cursor).
// The server seed is committed (its SHA-256 is shown) before any bet and revealed when the player rotates it.
'use strict';
const crypto = require('crypto');
const newSeed = () => crypto.randomBytes(32).toString('hex');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
function stream(serverSeed, clientSeed, nonce) {
  let cursor = 0, buf = Buffer.alloc(0), pos = 0;
  function bytes(n) {
    while (buf.length - pos < n) { const h = crypto.createHmac('sha256', serverSeed).update(clientSeed + ':' + nonce + ':' + (cursor++)).digest(); buf = Buffer.concat([buf.slice(pos), h]); pos = 0; }
    const out = buf.slice(pos, pos + n); pos += n; return out;
  }
  function int(n) { // uniform integer in [0, n), rejection sampling so there is no modulo bias
    if (!(n >= 1 && n <= 0x100000000)) throw new Error('bad range');
    const lim = Math.floor(0x100000000 / n) * n;
    for (;;) { const v = bytes(4).readUInt32BE(0); if (v < lim) return v % n; }
  }
  function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = int(i + 1); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  return { int, shuffle };
}
module.exports = { newSeed, sha, stream };
