Games.wyr = {
  mount: function (el) { el.innerHTML = '<div id="wy"></div>'; },
  update: function (v, k) {
    var g = v.g, rev = g.stage === 'reveal', n = v.players.filter(function (p) { return !p.spec; }).length, o;
    k.head('Round ' + (g.i + 1) + ' of ' + g.n);
    o = '<div class="eyebrow">Would you rather</div><div class="opts" style="margin-top:10px">' + [0, 1].map(function (i) {
      var ids = rev ? (i ? g.res.b : g.res.a) : [], cls = 'opt' + (g.my === i ? ' on' : '') + (rev && g.res.win.indexOf(i) >= 0 ? ' right' : '');
      return '<button class="' + cls + '" style="min-height:150px;font-size:22px"' + (rev || v.you.spec ? ' disabled' : '') + ' data-send=\'{"type":"vote","k":' + i + '}\'>' + k.esc(g.q[i]) +
        (rev ? '<small style="font-size:15px;margin-top:12px"><b style="font-size:30px;color:var(--bone)">' + ids.length + '</b> ' + ids.map(function (id) { return k.av(k.P(id), 'sm'); }).join(' ') + '<br>' + ids.map(k.nm).join(', ') + '</small>' : '') + '</button>';
    }).join('') + '</div>';
    o += rev ? '<p class="lead" style="margin-top:14px">' + (g.res.win.length === 2 ? 'Dead even. Everyone scores.' : 'The room went with <b>' + k.esc(g.q[g.res.win[0]]) + '</b>.') + ' Now defend your choice on Discord.</p>'
      : '<p class="mono mute" style="margin-top:14px">' + g.voted.length + ' of ' + n + ' have picked. You can change your mind until everyone is in.</p>';
    k.put('wy', o);
  }
};
