Games.lineup = {
  mount: function (el) { el.innerHTML = '<div id="lu"></div>'; },
  update: function (v, k) {
    var g = v.g, ps = v.players.filter(function (p) { return !p.spec; }), o;
    k.head('Prompt ' + (g.i + 1) + ' of ' + g.n);
    o = '<div class="eyebrow">Who is most likely to</div><h2 class="big" style="margin:6px 0 16px">' + k.esc(g.q) + '?</h2>';
    if (g.stage === 'vote') {
      o += v.you.spec ? '<p class="lead">You are watching this one.</p>' : '<div class="vote">' + ps.map(function (p) {
        return '<button class="vbtn' + (g.my === p.id ? ' on' : '') + '" data-send=\'{"type":"vote","id":"' + p.id + '"}\'>' + k.av(p) + '<span>' + k.esc(p.name) + '</span></button>';
      }).join('') + '</div>';
      o += '<p class="mono mute" style="margin-top:14px">' + g.voted.length + ' of ' + ps.length + ' have voted. You can change your vote until everyone is in.</p>';
    } else {
      var max = Math.max.apply(null, ps.map(function (p) { return g.res.tally[p.id] || 0; }).concat([1]));
      o += '<div class="bars">' + ps.slice().sort(function (a, b) { return (g.res.tally[b.id] || 0) - (g.res.tally[a.id] || 0); }).map(function (p) {
        var n = g.res.tally[p.id] || 0, voters = Object.keys(g.res.votes).filter(function (x) { return g.res.votes[x] === p.id; });
        return '<div class="barrow' + (g.res.top.indexOf(p.id) >= 0 ? ' top' : '') + '"><div class="who">' + k.av(p, 'sm') + '<span>' + k.esc(p.name) + '</span></div><div class="track"><div class="fill" style="width:' + (100 * n / max) + '%"></div></div><span class="n">' + n + '</span></div>' +
          (voters.length ? '<div class="mono mute" style="font-size:12.5px;margin:-4px 0 4px 180px">from ' + voters.map(k.nm).join(', ') + '</div>' : '');
      }).join('') + '</div>';
      o += '<p class="lead" style="margin-top:12px">' + (g.res.top.length ? 'The block has spoken: <b>' + g.res.top.map(k.nm).join(' and ') + '</b>. Everyone who voted with the majority scores a point.' : 'Nobody voted.') + '</p>';
    }
    k.put('lu', o);
  }
};
