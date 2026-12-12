Games.connect4 = {
  mount: function (el) { el.innerHTML = '<div id="c4"></div>'; },
  update: function (v, k) {
    var g = v.g, me = v.you.id, mine = g.cur === me, win = {}, o;
    (g.win || []).forEach(function (c) { win[c[0] + '-' + c[1]] = 1; });
    k.head(k.P(g.pl[0]).name + ' (orange) against ' + k.P(g.pl[1]).name + ' (blue)');
    o = '<h2 class="big" style="margin-bottom:12px">' + (g.stage === 'over' ? (g.winner ? k.nm(g.winner) + ' connects four' : 'Board is full. Draw') : mine ? 'Your move' : k.nm(g.cur) + ' is thinking') + '</h2><div class="c4">';
    for (var r = 0; r < 6; r++) for (var c = 0; c < 7; c++) {
      var x = g.b[r][c];
      o += '<button class="cell' + (x ? ' p' + x : '') + (win[r + '-' + c] ? ' win' : '') + (g.last && g.last[0] === r && g.last[1] === c ? ' last' : '') + '"' + (mine && !g.b[0][c] ? '' : ' disabled') + ' data-send=\'{"type":"drop","c":' + c + '}\' aria-label="Column ' + (c + 1) + '"></button>';
    }
    k.put('c4', o + '</div><p class="mono mute" style="margin-top:10px">Click any cell in a column to drop your disc there.</p>');
  }
};
