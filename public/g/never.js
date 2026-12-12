Games.never = {
  mount: function (el) { el.innerHTML = '<div id="nv"></div>'; },
  update: function (v, k) {
    var g = v.g, rev = g.stage === 'reveal', ps = v.players.filter(function (p) { return !p.spec; }), o;
    k.head('Round ' + (g.i + 1) + ' of ' + g.n);
    o = '<div class="eyebrow">Never have I ever</div><h2 class="big" style="margin:6px 0 16px">' + k.esc(g.q) + '</h2><div class="opts">' + [1, 0].map(function (i) {
      var ids = rev ? Object.keys(g.votes).filter(function (id) { return g.votes[id] === i; }) : [];
      return '<button class="opt' + (g.my === i ? ' on' : '') + (rev && i === 1 ? ' wrong' : '') + '" style="min-height:120px;font-size:22px"' + (rev || v.you.spec ? ' disabled' : '') + ' data-send=\'{"type":"vote","k":' + i + '}\'>' + (i ? 'I have' : 'I have not') +
        (rev ? '<small style="font-size:15px;margin-top:10px"><b style="font-size:28px;color:var(--bone)">' + ids.length + '</b> ' + ids.map(function (id) { return k.av(k.P(id), 'sm'); }).join(' ') + '<br>' + ids.map(k.nm).join(', ') + '</small>' : '') + '</button>';
    }).join('') + '</div>';
    o += rev ? '<p class="lead" style="margin-top:14px">Everyone who said "I have" owes the room a story.</p>' : '<p class="mono mute" style="margin-top:14px">' + g.voted.length + ' of ' + ps.length + ' have answered. Be honest. Answers are shown to everyone.</p>';
    k.put('nv', o);
  }
};
