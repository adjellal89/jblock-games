Games.punchline = {
  mount: function (el) { el.innerHTML = '<div id="pl"></div>'; },
  update: function (v, k) {
    var g = v.g, n = v.players.filter(function (p) { return !p.spec; }).length, o;
    k.head('Prompt ' + (g.i + 1) + ' of ' + g.n);
    o = '<h2 class="big" style="font-size:clamp(28px,3.8vw,44px);margin-bottom:16px">' + k.esc(g.q) + '</h2>';
    if (g.stage === 'write') {
      o += g.mine ? '<p class="lead">Your answer: <b>' + k.esc(g.mine) + '</b></p>' : (v.you.spec ? '' : '<form class="row" data-form="answer" style="flex-wrap:nowrap"><input class="field" style="flex:1" maxlength="90" autocomplete="off" placeholder="Make them laugh" autofocus><button class="btn" type="submit">Lock it in</button></form>');
      o += '<p class="mono mute" style="margin-top:12px">' + g.answered.length + ' of ' + n + ' answers in</p>';
    } else {
      var rev = g.stage === 'rev', max = Math.max.apply(null, g.list.map(function (a) { return a.n || 0; }).concat([1]));
      o += '<div class="stack" style="gap:8px">' + g.list.map(function (a, i) {
        return '<button class="opt' + (g.my === i ? ' on' : '') + (rev && a.n === max && a.n > 0 ? ' right' : '') + '" style="min-height:0"' + (rev || a.own || v.you.spec ? ' disabled' : '') + ' data-send=\'{"type":"vote","i":' + i + '}\'>' + k.esc(a.text) +
          (rev ? '<small>' + k.nm(a.by) + ' / ' + a.n + (a.n === 1 ? ' vote' : ' votes') + '</small>' : (a.own ? '<small>Yours. You cannot vote for it.</small>' : '')) + '</button>';
      }).join('') + '</div>';
      if (!rev) o += '<p class="mono mute" style="margin-top:12px">Vote for the funniest. ' + g.voted.length + ' of ' + n + ' have voted.</p>';
    }
    k.put('pl', o);
  }
};
