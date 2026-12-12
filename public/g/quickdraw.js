Games.quickdraw = (function () {
  var fireAt = 0, last = '', K = null;
  function shoot() {
    if (!K || !K.V || !K.V.g || K.V.you.spec) return; var g = K.V.g;
    if (g.stage === 'wait' && !g.foul) K.send({ type: 'shot' });
    else if (g.stage === 'fire' && !g.shot && !g.foul) K.send({ type: 'shot', ms: Math.round(performance.now() - fireAt) });
  }
  function key(e) { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); shoot(); } }
  return {
    mount: function (el, k) {
      K = k; last = '';
      el.innerHTML = '<div class="pad" id="qd" tabindex="0"></div><div id="qr" style="margin-top:14px"></div>';
      document.getElementById('qd').addEventListener('pointerdown', function (e) { e.preventDefault(); shoot(); });
      document.addEventListener('keydown', key);
    },
    unmount: function () { document.removeEventListener('keydown', key); K = null; },
    update: function (v, k) {
      var g = v.g, pad = document.getElementById('qd'), st = g.stage + g.r;
      if (st !== last) { last = st; if (g.stage === 'fire') fireAt = performance.now(); }
      k.head('Round ' + g.r + ' of ' + g.n);
      var cls = 'pad', txt = 'WAIT FOR IT';
      if (g.foul) { cls += ' foul'; txt = 'TOO EARLY'; }
      else if (g.stage === 'fire') { if (g.shot) { cls += ' done'; txt = 'SHOT FIRED'; } else { cls += ' fire'; txt = 'FIRE!'; } }
      else if (g.stage === 'res') { var mine = g.res.times[v.you.id]; if (mine) { cls += ' done'; txt = mine + ' MS'; } else if (!g.res.foul[v.you.id]) txt = 'TOO SLOW'; }
      if (pad.className !== cls) pad.className = cls;
      if (pad.textContent !== txt) pad.textContent = txt;
      var o = '';
      if (g.stage === 'res') {
        o = '<div class="podium">' + g.res.rank.map(function (id, i) { return '<div class="li"><span class="mono mute">' + (i + 1) + '</span>' + k.av(k.P(id), 'sm') + '<b>' + k.nm(id) + '</b><span class="sp"></span><span class="n">' + g.res.times[id] + ' ms</span>' + (i < 3 ? '<span class="pill g">+' + (3 - i) + '</span>' : '') + '</div>'; }).join('') +
          Object.keys(g.res.foul).map(function (id) { return '<div class="li"><span class="mono mute">x</span>' + k.av(k.P(id), 'sm') + '<b>' + k.nm(id) + '</b><span class="sp"></span><span class="pill r">SHOT EARLY</span></div>'; }).join('') + '</div>';
      } else o = '<p class="lead">Click the box or press space the moment it says FIRE. Shoot early and you are out for the round.' + (g.fouls.length ? ' Jumped the gun: <b>' + g.fouls.map(k.nm).join(', ') + '</b>.' : '') + '</p>';
      k.put('qr', o);
    }
  };
})();
