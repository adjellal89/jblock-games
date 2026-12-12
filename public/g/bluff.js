Games.bluff = {
  mount: function (el) { el.innerHTML = '<div id="bf"></div>'; },
  event: function (e, k) { if (e.k === 'toast') k.toast(e.m); },
  update: function (v, k) {
    var g = v.g, n = v.players.filter(function (p) { return !p.spec; }).length, o;
    k.head('Fact ' + (g.i + 1) + ' of ' + g.n);
    o = '<h2 class="big" style="font-size:clamp(26px,3.4vw,40px);margin-bottom:16px">' + k.esc(g.q) + '</h2>';
    if (g.stage === 'write') {
      o += g.mine ? '<p class="lead">Your lie: <b>' + k.esc(g.mine) + '</b></p>' : (v.you.spec ? '' : '<form class="row" data-form="answer" style="flex-wrap:nowrap"><input class="field" style="flex:1" maxlength="40" autocomplete="off" placeholder="Write a convincing fake answer" autofocus><button class="btn" type="submit">Submit lie</button></form>');
      o += '<p class="mono mute" style="margin-top:12px">' + g.answered.length + ' of ' + n + ' lies in. Make it sound like it could be true.</p>';
    } else {
      var rev = g.stage === 'rev';
      o += '<div class="opts">' + g.opts.map(function (a, i) {
        var sm = rev ? (a.real ? 'THE TRUTH' : 'Lie by ' + a.by.map(k.nm).join(' and ')) + (a.who.length ? ' / picked by ' + a.who.map(k.nm).join(', ') : '') : (a.own ? 'Your lie' : '');
        return '<button class="opt' + (g.my === i ? ' on' : '') + (rev ? (a.real ? ' right' : (a.who.length ? ' wrong' : '')) : '') + '" style="text-transform:uppercase"' + (rev || a.own || v.you.spec ? ' disabled' : '') + ' data-send=\'{"type":"pick","i":' + i + '}\'>' + k.esc(a.text) + (sm ? '<small style="text-transform:none">' + sm + '</small>' : '') + '</button>';
      }).join('') + '</div>';
      o += rev ? '<p class="mono mute" style="margin-top:12px">' + (Object.keys(g.gain).map(function (id) { return k.nm(id) + ' +' + g.gain[id]; }).join(' / ') || 'Nobody scored') + '</p>'
        : '<p class="mono mute" style="margin-top:12px">One of these is true. Pick it. ' + g.picked.length + ' of ' + n + ' have picked.</p>';
    }
    k.put('bf', o);
  }
};
