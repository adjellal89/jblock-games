Games.dilemma = {
  mount: function (el) { el.innerHTML = '<div id="dl"></div>'; },
  update: function (v, k) {
    var g = v.g, me = v.you.id, mine = null, o, rev = g.stage === 'rev';
    g.pairs.forEach(function (p) { if (p.indexOf(me) >= 0) mine = p[0] === me ? p[1] : p[0]; });
    k.head('Round ' + g.r + ' of ' + g.n);
    if (!rev) {
      o = mine ? '<div class="row" style="margin-bottom:12px">' + k.av(k.P(mine), 'lg') + '<div><div class="eyebrow">Your cellmate this round</div><h2 class="big">' + k.nm(mine) + '</h2></div></div>' +
        '<div class="opts"><button class="opt' + (g.my === 'loyal' ? ' on' : '') + '" data-send=\'{"type":"pick","k":"loyal"}\'>Stay loyal<small>Both loyal: 3 each. If they rat, you get nothing.</small></button>' +
        '<button class="opt' + (g.my === 'rat' ? ' on' : '') + '" data-send=\'{"type":"pick","k":"rat"}\'>Rat them out<small>They stay loyal: you take 5. Both rat: 1 each.</small></button></div>'
        : '<h2 class="big">' + (g.solo === me ? 'You are on yard duty' : 'You are watching') + '</h2><p class="lead">' + (g.solo === me ? 'Odd number this round, so you sit out and collect 2 points.' : '') + '</p>';
      o += '<p class="mono mute" style="margin-top:14px">' + g.picked.length + ' of ' + (g.pairs.length * 2) + ' have chosen. Talk to your cellmate on Discord. You can change your pick until everyone is in.</p>';
    } else o = '<h2 class="big" style="margin-bottom:12px">The verdicts</h2>';
    o += '<div class="stack" style="gap:6px;margin-top:10px">' + g.pairs.map(function (p) {
      function side(id) { var pk = rev ? (g.res.picks[id] === 'rat' ? 'rat' : 'loyal') : null; return '<span class="row" style="gap:8px;flex:1;min-width:0">' + k.av(k.P(id), 'sm') + '<b>' + k.nm(id) + '</b>' + (rev ? '<span class="pill ' + (pk === 'rat' ? 'r' : 'g') + '">' + (pk === 'rat' ? 'RATTED' : 'LOYAL') + '</span><span class="n">+' + (g.res.gain[id] || 0) + '</span>' : (g.picked.indexOf(id) >= 0 ? '<span class="pill g">CHOSEN</span>' : '')) + '</span>'; }
      return '<div class="li">' + side(p[0]) + '<span class="mono mute">with</span>' + side(p[1]) + '</div>';
    }).join('') + (g.solo ? '<div class="li">' + k.av(k.P(g.solo), 'sm') + '<b>' + k.nm(g.solo) + '</b><span class="mono mute">yard duty</span><span class="sp"></span><span class="n">+2</span></div>' : '') + '</div>';
    k.put('dl', o);
  }
};
