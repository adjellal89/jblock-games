Games.fence = (function () {
  var K = null, cv = null, x = null, trails = [], lastTick = -1, lastRound = 0, sent = '', C = 14, sw = null;
  var COL = ['#eb6423', '#7fd4ff', '#ffcf3f', '#6fe08a', '#ff6fb1', '#b693ff', '#ff5a4d', '#e8ecf4'];
  var KEYS = { ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r' };
  function turn(dir) { var v = K && K.V, g = v && v.g; if (!g || v.you.spec || (g.stage !== 'run' && g.stage !== 'count') || dir === sent) return; sent = dir; K.send({ type: 'turn', dir: dir }); }
  function key(e) { var d = KEYS[e.code]; if (!d || /^(INPUT|TEXTAREA)$/.test(e.target.tagName || '')) return; e.preventDefault(); turn(d); }
  function draw(g, me) {
    var W = g.W, H = g.H; x.fillStyle = '#070a12'; x.fillRect(0, 0, W * C, H * C);
    x.strokeStyle = 'rgba(127,160,255,.07)'; x.lineWidth = 1; x.beginPath(); for (var i = 0; i <= W; i += 4) { x.moveTo(i * C + .5, 0); x.lineTo(i * C + .5, H * C); } for (i = 0; i <= H; i += 4) { x.moveTo(0, i * C + .5); x.lineTo(W * C, i * C + .5); } x.stroke();
    g.bikes.forEach(function (b) { var t = trails[b.n] || []; x.fillStyle = COL[b.n % 8]; x.globalAlpha = b.alive ? .82 : .28; for (var j = 0; j < t.length; j++) x.fillRect((t[j] % W) * C + 1, Math.floor(t[j] / W) * C + 1, C - 2, C - 2); });
    x.globalAlpha = 1;
    g.bikes.forEach(function (b) { if (!b.alive) return; x.fillStyle = '#fff'; x.fillRect(b.x * C, b.y * C, C, C); x.fillStyle = COL[b.n % 8]; x.fillRect(b.x * C + 3, b.y * C + 3, C - 6, C - 6);
      if (b.id === me) { x.strokeStyle = '#fff'; x.lineWidth = 2; x.strokeRect(b.x * C - 4, b.y * C - 4, C + 8, C + 8); if (g.stage === 'count') { x.fillStyle = '#fff'; x.font = '700 16px sans-serif'; x.textAlign = 'center'; x.fillText('YOU', b.x * C + C / 2, b.y * C - 10 < 16 ? b.y * C + C + 22 : b.y * C - 10); } } });
  }
  return {
    mount: function (el, k) {
      K = k; trails = []; lastTick = -1; lastRound = 0; sent = '';
      el.innerHTML = '<div class="fn-wrap"><canvas id="fnC" width="784" height="476"></canvas></div><div class="fn-under"><div id="fnM" class="lead"></div><div class="fn-keys">' + [['u', '▲'], ['l', '◀'], ['d', '▼'], ['r', '▶']].map(function (b) { return '<button class="btn ghost fn-' + b[0] + '" data-do="fn" data-dir="' + b[0] + '" aria-label="' + { u: 'Up', l: 'Left', d: 'Down', r: 'Right' }[b[0]] + '">' + b[1] + '</button>'; }).join('') + '</div></div><div id="fnL" class="chips" style="margin-top:12px"></div>';
      cv = document.getElementById('fnC'); x = cv.getContext('2d');
      cv.addEventListener('pointerdown', function (e) { sw = [e.clientX, e.clientY]; });
      cv.addEventListener('pointerup', function (e) { if (!sw) return; var dx = e.clientX - sw[0], dy = e.clientY - sw[1]; sw = null; if (Math.abs(dx) + Math.abs(dy) < 16) return; turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'r' : 'l') : (dy > 0 ? 'd' : 'u')); });
      document.addEventListener('keydown', key);
    },
    unmount: function () { document.removeEventListener('keydown', key); K = null; cv = null; },
    on: function (d, ds) { if (d === 'fn') turn(ds.dir); },
    update: function (v, k) {
      var g = v.g, me = v.you.id; if (!cv) return;
      if (cv.width !== g.W * C) { cv.width = g.W * C; cv.height = g.H * C; }
      if (g.round !== lastRound) { lastRound = g.round; trails = []; lastTick = -1; sent = ''; }
      if (g.trails) { trails = g.trails.map(function (t) { return t.slice(); }); lastTick = g.tick; }
      else if (g.tick === lastTick + 1) { g.bikes.forEach(function (b) { if (b.alive) (trails[b.n] = trails[b.n] || []).push(b.y * g.W + b.x); }); lastTick = g.tick; }
      else if (g.tick > lastTick + 1) lastTick = -9; // missed a step: wait for the next full picture
      draw(g, me);
      k.head('Round ' + g.round + ', first to ' + g.goal);
      var mine = g.bikes.filter(function (b) { return b.id === me; })[0], m;
      if (g.stage === 'count') m = '<b style="color:var(--orange-hi)">Get ready.</b> You are the square with the white box around it.';
      else if (g.stage === 'res') m = g.winner ? '<b>' + k.nm(g.winner) + '</b> takes the round.' : 'Everybody crashed. Nobody scores.';
      else m = mine && !mine.alive ? 'You hit a fence. Watch the rest.' : v.you.spec ? 'Watching this one.' : 'Stay off the fences. Arrow keys, WASD or swipe.';
      k.put('fnM', m);
      k.put('fnL', g.bikes.map(function (b) { var p = k.P(b.id) || {}; return '<span class="chip fn-who' + (b.alive ? '' : ' out') + '"><i style="background:' + COL[b.n % 8] + '"></i>' + k.esc(p.name || '?') + ' <span class="n">' + (p.score || 0) + '</span></span>'; }).join(''));
    }
  };
})();
