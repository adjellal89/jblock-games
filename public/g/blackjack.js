Games.blackjack = (function () {
  var S = { S: '♠', H: '♥', D: '♦', C: '♣' }, N = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
  var R = { blackjack: ['BLACKJACK +3', 'g'], win: ['WIN +2', 'g'], push: ['TIE +1', ''], lose: ['LOSE', 'r'], bust: ['BUST', 'r'] };
  return {
    mount: function (el) { el.innerHTML = '<div id="bj"></div>'; },
    update: function (v, k) {
      var g = v.g, me = v.you.id, rev = g.stage === 'rev', can = g.stage === 'play' && g.inHand && !g.done[me], o, K = 'pbj' + v.code + ':' + g.r, seat = 0;
      k.head('Hand ' + g.r + ' of ' + g.n);
      o = '<div class="seat" style="max-width:420px;margin-bottom:14px"><div class="who"><span class="pill o">DEALER</span>' + (rev ? '<span class="big cd-wait" style="font-size:26px">' + g.dealerTotal + (g.dealerTotal > 21 ? ' BUST' : '') + '</span>' : '') + '</div><div class="row" style="gap:8px;flex-wrap:nowrap">' + g.dealer.map(function (c, i) { return Cards.card(c, K + ':d' + i, { size: 'sm', order: i === 0 ? 50 : i === 1 ? 150 : 2000 + i }); }).join('') + (rev ? '' : Cards.card(null, K + ':d1', { size: 'sm', order: 150 })) + '<span class="sp"></span>' + Cards.deck('sm') + '</div></div>';
      o += '<div class="seatrow" style="grid-template-columns:repeat(auto-fill,minmax(230px,1fr))">' + Object.keys(g.hands).map(function (id) {
        var t = g.totals[id], r = rev && g.res[id] ? R[g.res[id].r] : null;
        seat++; return '<div class="seat' + (id === me ? ' cur' : '') + '"><div class="who">' + k.av(k.P(id), 'sm') + '<span>' + k.nm(id) + '</span><span class="sp"></span><span class="big cd-wait" style="font-size:26px;color:' + (t > 21 ? 'var(--red)' : 'var(--bone)') + '">' + t + '</span></div><div class="row" style="gap:6px">' + g.hands[id].map(function (c, i) { return Cards.card(c, K + ':' + id + ':' + i, { size: 'sm', order: i < 2 ? i * 100 + seat : 1000 + i }); }).join('') + '</div>' +
          '<div class="cd-wait">' + (r ? '<span class="pill ' + r[1] + '">' + r[0] + '</span>' : (t > 21 ? '<span class="pill r">BUST</span>' : g.done[id] ? '<span class="pill">STANDING</span>' : '<span class="pill g">DECIDING</span>')) + '</div></div>';
      }).join('') + '</div>';
      if (can) o += '<div class="row" style="margin-top:14px"><button class="btn" data-send=\'{"type":"hit"}\'>Hit</button><button class="btn ghost" data-send=\'{"type":"stand"}\'>Stand</button></div>';
      else if (!g.inHand && g.stage === 'play') o += '<p class="mono mute" style="margin-top:12px">You are dealt in on the next hand.</p>';
      k.put('bj', o); Cards.animate(document.getElementById('bj'));
    }
  };
})();
