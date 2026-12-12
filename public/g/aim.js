Games.aim = (function () {
  var K = null;
  return {
    mount: function (el, k) {
      K = k;
      el.innerHTML = '<div class="arena" id="amA"><div class="target" id="amT" hidden></div></div><div id="amM" class="lead" style="margin-top:12px"></div>';
      document.getElementById('amT').addEventListener('pointerdown', function (e) { e.preventDefault(); var g = K && K.V && K.V.g; if (g && g.t && !K.V.you.spec) K.send({ type: 'hit', id: g.t.id }); });
    },
    unmount: function () { K = null; },
    update: function (v, k) {
      var g = v.g, t = document.getElementById('amT');
      k.head('Target ' + Math.max(1, g.i) + ' of ' + g.n);
      if (g.t) { t.hidden = false; t.style.left = (g.t.x * 100) + '%'; t.style.top = (g.t.y * 100) + '%'; t.className = 'target' + (g.t.big ? '' : ' sm'); } else t.hidden = true;
      k.put('amM', g.stage === 'go' ? '<b style="color:var(--orange-hi)">Shoot it!</b>' : (g.last ? (g.last.by ? '<b>' + k.nm(g.last.by) + '</b> got that one.' : 'Nobody hit it in time.') + ' Next target incoming.' : 'Get ready. First click on each target takes the point.'));
    }
  };
})();
