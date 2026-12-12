Games.liars = (function () {
  var q = 1, f = 2, key = '', D = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
  function die(d, hit, sm) { return '<span class="die' + (hit ? ' hit' : '') + (sm ? ' sm' : '') + '">' + D[d] + '</span>'; }
  return {
    mount: function (el) { el.innerHTML = '<div id="ld"></div>'; key = ''; },
    update: function (v, k) {
      var g = v.g, mine = g.stage === 'bid' && g.cur === v.you.id, rv = g.reveal, o = '';
      var kk = g.round + ':' + (g.bid ? g.bid.q + '-' + g.bid.f : '0') + ':' + g.cur;
      if (kk !== key) { key = kk; if (g.bid) { q = g.bid.q; f = g.bid.f + 1; if (f > 6) { f = 2; q++; } } else { q = 1; f = 2; } q = Math.min(q, g.total); }
      var valid = !g.bid || q > g.bid.q || (q === g.bid.q && f > g.bid.f);
      k.head('Round ' + g.round + '. ' + g.total + ' dice on the table. 1s are wild.');
      if (rv) {
        o += '<h2 class="big">' + k.nm(rv.caller) + ' called liar</h2><p class="lead">The bid was <b>' + rv.bid.q + ' x ' + die(rv.bid.f, 0, 1) + '</b> by ' + k.nm(rv.bid.by) + '. There ' + (rv.count === 1 ? 'was' : 'were') + ' <b>' + rv.count + '</b>. ' +
          '<b style="color:var(--red)">' + k.nm(rv.loser) + ' loses a die' + (rv.out ? ' and is out' : '') + '.</b></p>';
      } else {
        o += '<h2 class="big">' + (g.bid ? k.nm(g.bid.by) + ' bids ' + g.bid.q + ' x ' + die(g.bid.f) : 'No bid yet') + '</h2><p class="lead">' + (mine ? 'Your turn. Raise the bid or call the last one a lie.' : 'Waiting on ' + k.nm(g.cur) + '.') + '</p>';
      }
      o += '<div class="seatrow">' + g.order.map(function (id) {
        var n = g.counts[id], dice = '';
        if (rv && rv.hands[id]) dice = rv.hands[id].map(function (d) { return die(d, d === rv.bid.f || (d === 1 && rv.bid.f !== 1), 1); }).join('');
        else for (var i = 0; i < n; i++) dice += '<span class="die hid sm">?</span>';
        return '<div class="seat' + (g.cur === id && !rv ? ' cur' : '') + (n <= 0 && !(rv && rv.hands[id]) ? ' out' : '') + '"><div class="who">' + k.av(k.P(id), 'sm') + '<span>' + k.nm(id) + '</span>' + (n <= 0 ? '<span class="pill r">OUT</span>' : '') + '</div><div class="dice">' + dice + '</div></div>';
      }).join('') + '</div>';
      if (g.hand.length && !rv) o += '<div style="margin-top:16px"><div class="eyebrow">Your dice</div><div class="dice" style="margin-top:6px">' + g.hand.map(function (d) { return die(d); }).join('') + '</div></div>';
      if (mine) {
        o += '<div class="stack" style="margin-top:16px"><div class="row"><span class="mono mute">HOW MANY</span><button class="chip" data-do="q-">-</button><span class="big" style="min-width:1.4em;text-align:center">' + q + '</span><button class="chip" data-do="q+">+</button>' +
          '<span class="mono mute" style="margin-left:10px">OF</span>' + [1, 2, 3, 4, 5, 6].map(function (x) { return '<button class="chip' + (f === x ? ' on' : '') + '" data-do="f" data-f="' + x + '" style="font-size:24px;padding:2px 10px 6px">' + D[x] + '</button>'; }).join('') + '</div>' +
          '<div class="row"><button class="btn" data-send=\'{"type":"bid","q":' + q + ',"f":' + f + '}\'' + (valid ? '' : ' disabled') + '>Bid ' + q + ' x ' + D[f] + '</button>' +
          (g.bid ? '<button class="btn red" data-send=\'{"type":"liar"}\'>Call liar</button>' : '') + (valid ? '' : '<span class="mono mute">Your bid has to be higher: more dice, or the same number of a higher face.</span>') + '</div></div>';
      }
      k.put('ld', o);
    },
    on: function (n, d, el, k) { var t = k.V.g.total; if (n === 'q-') q = Math.max(1, q - 1); else if (n === 'q+') q = Math.min(t, q + 1); else if (n === 'f') f = +d.f; k.rerender(); }
  };
})();
