Games.trivia = {
  mount: function (el) { el.innerHTML = '<div id="tv"></div>'; },
  update: function (v, k) {
    var g = v.g, o;
    if (g.stage === 'load' || !g.q) { k.head('Lockdown Trivia'); return k.put('tv', '<p class="big">Pulling questions</p>'); }
    k.head('Question ' + (g.i + 1) + ' of ' + g.n + '. ' + g.q.cat);
    var rev = g.stage === 'rev';
    o = '<h2 class="big" style="font-size:clamp(26px,3.4vw,40px);margin-bottom:16px">' + k.esc(g.q.text) + '</h2><div class="opts">' + g.q.opts.map(function (t, i) {
      var cls = 'opt', who = '';
      if (rev) { cls += i === g.right ? ' right' : (g.my === i ? ' wrong' : ''); who = Object.keys(g.picks).filter(function (id) { return g.picks[id] === i; }).map(k.nm).join(', '); }
      else if (g.my === i) cls += ' on';
      return '<button class="' + cls + '"' + (rev || g.my !== null || v.you.spec ? ' disabled' : '') + ' data-send=\'{"type":"ans","k":' + i + '}\'>' + k.esc(t) + (who ? '<small>' + who + '</small>' : '') + '</button>';
    }).join('') + '</div>';
    if (rev) o += '<p class="lead" style="margin-top:14px">' + (g.gain[v.you.id] ? '<b style="color:var(--green)">Correct. +' + g.gain[v.you.id] + '</b>' : (v.you.spec ? '' : '<b style="color:var(--red)">' + (g.my === null ? 'Out of time.' : 'Wrong.') + '</b>')) + '</p>';
    else o += '<p class="mono mute" style="margin-top:14px">' + g.answered.length + ' locked in' + (g.my !== null ? '. Your answer is in.' : '') + '</p>';
    k.put('tv', o);
  }
};
