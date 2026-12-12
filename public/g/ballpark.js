Games.ballpark = {
  mount: function (el) { el.innerHTML = '<div id="bp"></div>'; },
  event: function (e, k) { if (e.k === 'toast') k.toast(e.m); },
  update: function (v, k) {
    var g = v.g, n = v.players.filter(function (p) { return !p.spec; }).length, o, f = function (x) { x = Number(x); return Math.abs(x) >= 10000 ? x.toLocaleString('en-US') : String(x); }; // no comma in years like 2004
    k.head('Question ' + (g.i + 1) + ' of ' + g.n);
    o = '<h2 class="big" style="font-size:clamp(28px,3.800vw,44px);margin-bottom:16px">' + k.esc(g.q) + '</h2>';
    if (g.stage === 'q') {
      o += g.mine !== null ? '<p class="lead">Your guess: <b>' + f(g.mine) + '</b></p>' : (v.you.spec ? '' : '<form class="row" data-form="answer" style="flex-wrap:nowrap;max-width:460px"><input class="field" style="flex:1;font-size:22px" inputmode="numeric" maxlength="14" autocomplete="off" placeholder="Your best guess" autofocus><button class="btn" type="submit">Lock it in</button></form>');
      o += '<p class="mono mute" style="margin-top:12px">' + g.answered.length + ' of ' + n + ' guesses in. Closest wins.</p>';
    } else {
      var r = g.res;
      o += '<div class="eyebrow">The answer</div><div class="secret" style="margin:6px 0 14px">' + f(r.truth) + '</div><div class="podium">' + r.rank.map(function (id, i) {
        var d = r.ans[id] - r.truth;
        return '<div class="li"><span class="mono mute">' + (i + 1) + '</span>' + k.av(k.P(id), 'sm') + '<b>' + k.nm(id) + '</b><span class="sp"></span><span class="mono">' + f(r.ans[id]) + '</span><span class="mono mute">' + (d === 0 ? 'dead on' : (d > 0 ? '+' : '') + f(d)) + '</span>' + (r.gain[id] ? '<span class="pill g">+' + r.gain[id] + '</span>' : '') + '</div>';
      }).join('') + '</div>';
    }
    k.put('bp', o);
  }
};
