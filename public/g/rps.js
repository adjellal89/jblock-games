Games.rps = (function () {
  var G = { rock: '✊', paper: '✋', scissors: '✌' };
  return {
    mount: function (el) { el.innerHTML = '<div id="rp"></div>'; },
    update: function (v, k) {
      var g = v.g, me = v.you.id, alive = g.alive.indexOf(me) >= 0, rev = g.stage === 'rev', o;
      k.head('Round ' + g.r + '. ' + g.alive.length + ' still in');
      if (rev) o = '<h2 class="big" style="text-transform:uppercase">' + k.esc(g.last.note) + '</h2>' + (g.last.out.length ? '<p class="lead"><b style="color:var(--red)">Out: ' + g.last.out.map(k.nm).join(', ') + '</b></p>' : '');
      else o = alive ? '<h2 class="big">Throw</h2><div class="row" style="margin-top:10px">' + ['rock', 'paper', 'scissors'].map(function (x) { return '<button class="opt' + (g.my === x ? ' on' : '') + '" style="min-height:0;text-align:center;font-size:54px;padding:10px 26px;line-height:1.1" data-send=\'{"type":"throw","k":"' + x + '"}\'>' + G[x] + '<small style="text-transform:uppercase">' + x + '</small></button>'; }).join('') + '</div><p class="mono mute" style="margin-top:12px">' + g.picked.length + ' of ' + g.alive.length + ' have thrown. No throw means you are out.</p>'
        : '<h2 class="big">You are out</h2><p class="lead">Heckle the survivors on Discord.</p>';
      var ids = rev ? Object.keys(g.last.picks).concat(g.last.out.filter(function (x) { return !g.last.picks[x]; })) : g.alive;
      o += '<div class="chips" style="margin-top:14px">' + ids.map(function (id) { var th = rev ? g.last.picks[id] : null, out = rev && g.last.out.indexOf(id) >= 0; return '<span class="pl' + (out ? ' off' : '') + '" style="flex:none">' + k.av(k.P(id), 'sm') + '<span class="nm">' + k.nm(id) + '</span>' + (rev ? '<span style="font-size:24px">' + (th ? G[th] : '') + '</span>' + (out ? '<span class="pill r">OUT</span>' : '') : (g.picked.indexOf(id) >= 0 ? '<span class="pill g">IN</span>' : '')) + '</span>'; }).join('') + '</div>';
      k.put('rp', o);
    }
  };
})();
