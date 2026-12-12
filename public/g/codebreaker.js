Games.codebreaker = (function () {
  var cur = [], round = -1;
  function peg(d, sm) { return '<span class="peg d' + d + (sm ? ' sm' : '') + '">' + (d || '') + '</span>'; }
  return {
    mount: function (el) { el.innerHTML = '<div id="cb"></div>'; cur = []; round = -1; },
    on: function (n, d, el, k) {
      if (n === 'd' && cur.length < 4) cur.push(+d.d); else if (n === 'del') cur.pop();
      else if (n === 'go' && cur.length === 4) { k.send({ type: 'try', d: cur }); cur = []; }
      k.rerender();
    },
    update: function (v, k) {
      var g = v.g, me = v.you.id, solved = g.solved[me], out = g.mine.length >= g.max && !solved, o;
      if (g.r !== round) { round = g.r; cur = []; }
      k.head('Lock ' + g.r + ' of ' + g.n);
      o = '<div class="sk" style="grid-template-columns:minmax(0,1fr) 260px"><div>';
      if (g.stage === 'rev') o += '<div class="eyebrow">The code was</div><div class="row" style="margin:8px 0 14px">' + g.code.map(function (d) { return peg(d); }).join('') + '</div>';
      else if (solved) o += '<h2 class="big" style="color:var(--green)">Cracked in ' + solved + '</h2><p class="lead">Waiting for the others.</p>';
      else if (out) o += '<h2 class="big" style="color:var(--red)">Out of guesses</h2>';
      else if (!v.you.spec) {
        o += '<div class="eyebrow">Your guess ' + (g.mine.length + 1) + ' of ' + g.max + '</div><div class="row" style="margin:8px 0">' + [0, 1, 2, 3].map(function (i) { return peg(cur[i] || 0); }).join('') + '</div>' +
          '<div class="row">' + [1, 2, 3, 4, 5, 6].map(function (d) { return '<button class="peg d' + d + '" data-do="d" data-d="' + d + '"' + (cur.length >= 4 ? ' disabled' : '') + '>' + d + '</button>'; }).join('') + '</div>' +
          '<div class="row" style="margin:10px 0 16px"><button class="btn" data-do="go"' + (cur.length === 4 ? '' : ' disabled') + '>Try it</button><button class="btn ghost" data-do="del"' + (cur.length ? '' : ' disabled') + '>Undo</button></div>';
      }
      o += '<div class="stack" style="gap:6px">' + g.mine.slice().reverse().map(function (t, i) {
        return '<div class="row" style="gap:6px"><span class="mono mute" style="width:1.6em">' + (g.mine.length - i) + '</span>' + t.d.map(function (d) { return peg(d, 1); }).join('') + '<span class="pill g">' + t.e + ' RIGHT SPOT</span><span class="pill" style="color:var(--gold);border-color:var(--gold)">' + t.n + ' WRONG SPOT</span></div>';
      }).join('') + '</div></div><div><div class="eyebrow">The race</div><div class="list" style="margin-top:8px">' + v.players.filter(function (p) { return !p.spec; }).map(function (p) {
        return '<div class="li">' + k.av(p, 'sm') + '<b>' + k.esc(p.name) + '</b><span class="sp"></span>' + (g.solved[p.id] ? '<span class="pill g">CRACKED IN ' + g.solved[p.id] + '</span>' : '<span class="mono mute">' + (g.counts[p.id] || 0) + ' tries</span>') + '</div>';
      }).join('') + '</div><p class="mono mute" style="font-size:12.500px;margin-top:10px">Digits 1 to 6. A digit can repeat.</p></div></div>';
      k.put('cb', o);
    }
  };
})();
