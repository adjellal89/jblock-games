Games.highlow = (function () {
  var S = { S: '♠', H: '♥', D: '♦', C: '♣' }, N = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
  var code = '';
  function card(c, sm) { return sm ? '<span style="opacity:.7">' + Cards.card(c, '', {}) + '</span>' : Cards.card(c, 'hl' + code + ':' + c.v + c.s, { size: 'lg' }); }
  return {
    mount: function (el) { el.innerHTML = '<div id="hl"></div>'; },
    update: function (v, k) {
      var g = v.g, me = v.you.id, alive = g.alive.indexOf(me) >= 0, o; code = v.code;
      k.head('Card ' + g.r + '. ' + g.alive.length + ' still standing');
      if (g.stage === 'rev') {
        var L = g.last;
        o = '<div class="row" style="gap:18px;align-items:center">' + Cards.deck('lg') + card(L.prev, 1) + '<span class="big cd-wait">' + (L.same ? 'SAME' : L.next.v > L.prev.v ? 'HIGHER' : 'LOWER') + '</span>' + card(L.next) + '</div>' +
          '<p class="lead cd-wait" style="margin-top:14px">' + (L.same ? 'Same value. Everybody is safe.' : L.mercy ? 'Everyone got it wrong, so nobody goes out.' : L.out.length ? '<b style="color:var(--red)">Out: ' + L.out.map(k.nm).join(', ') + '</b>' : 'Everybody called it.') + '</p>';
      } else {
        o = '<div class="row" style="gap:18px;align-items:center">' + Cards.deck('lg') + card(g.card) + '<div class="stack" style="gap:8px">' + (alive ? '<button class="btn' + (g.my === 'h' ? '' : ' ghost') + '" data-send=\'{"type":"pick","h":true}\'>Higher</button><button class="btn' + (g.my === 'l' ? '' : ' ghost') + '" data-send=\'{"type":"pick","h":false}\'>Lower</button>'
          : '<span class="pill r">YOU ARE OUT</span>') + '</div></div><p class="mono mute" style="margin-top:14px">Will the next card be higher or lower? ' + g.picked.length + ' of ' + g.alive.length + ' locked in. No pick means you are out.</p>';
      }
      o += '<div class="chips" style="margin-top:8px">' + v.players.filter(function (p) { return !p.spec; }).map(function (p) { var a = g.alive.indexOf(p.id) >= 0; return '<span class="pl' + (a ? '' : ' off') + '" style="flex:none">' + k.av(p, 'sm') + '<span class="nm">' + k.esc(p.name) + '</span>' + (a ? (g.picked.indexOf(p.id) >= 0 && g.stage === 'pick' ? '<span class="pill g">IN</span>' : '') : '<span class="pill r">OUT</span>') + '</span>'; }).join('') + '</div>';
      k.put('hl', o); Cards.animate(document.getElementById('hl'));
    }
  };
})();
