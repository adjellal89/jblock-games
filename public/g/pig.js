Games.pig = (function () {
  var D = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
  return {
    mount: function (el) { el.innerHTML = '<div id="pg"></div>'; },
    update: function (v, k) {
      var g = v.g, mine = g.cur === v.you.id, L = g.last, o, msg = '';
      k.head('First to bank ' + g.goal + ' wins');
      if (L) msg = L.bust !== undefined ? '<b style="color:var(--red)">' + k.nm(L.id) + ' rolled a 1 and lost ' + L.bust + '.</b>' : L.hold ? '<b style="color:var(--green)">' + k.nm(L.id) + ' banked ' + L.hold + '.</b>' : L.skip ? k.nm(L.id) + ' ran out of time.' : k.nm(L.id) + ' rolled a ' + L.roll + '.';
      o = '<div class="row" style="gap:18px;align-items:center"><span class="die" style="width:96px;height:96px;font-size:84px;border-radius:14px">' + (L && L.roll && L.id === g.cur ? D[L.roll] : (L && L.bust !== undefined ? D[1] : '?')) + '</span><div><div class="eyebrow">' + (mine ? 'Your turn' : k.nm(g.cur) + ' is rolling') + '</div><h2 class="big">' + g.turn + ' on the table</h2><p class="lead" style="margin:4px 0 0">' + msg + '</p></div></div>';
      if (mine) o += '<div class="row" style="margin-top:14px"><button class="btn" data-send=\'{"type":"roll"}\'>Roll</button><button class="btn ghost" data-send=\'{"type":"hold"}\'' + (g.turn > 0 ? '' : ' disabled') + '>Bank ' + g.turn + '</button></div>';
      o += '<div class="bars" style="margin-top:18px">' + g.order.map(function (id) { var p = k.P(id) || { score: 0, name: '?' }; return '<div class="barrow' + (id === g.cur ? ' top' : '') + '"><div class="who">' + k.av(p, 'sm') + '<span>' + k.esc(p.name) + '</span></div><div class="track"><div class="fill" style="width:' + Math.min(100, 100 * p.score / g.goal) + '%"></div></div><span class="n">' + p.score + '</span></div>'; }).join('') + '</div>';
      k.put('pg', o);
    }
  };
})();
