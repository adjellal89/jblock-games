Games.truths = (function () {
  var lie = -1;
  return {
    mount: function (el) { el.innerHTML = '<div id="tt"></div>'; lie = -1; },
    event: function (e, k) { if (e.k === 'toast') k.toast(e.m); },
    on: function (n, d, el, k) {
      if (n === 'lie') { lie = +d.i; [0, 1, 2].forEach(function (i) { document.getElementById('ttL' + i).classList.toggle('on', i === lie); }); }
      else if (n === 'submit') k.send({ type: 'submit', s: [0, 1, 2].map(function (i) { return document.getElementById('ttS' + i).value; }), lie: lie });
    },
    update: function (v, k) {
      var g = v.g, n = v.players.filter(function (p) { return !p.spec; }).length, o;
      if (g.stage === 'write') {
        k.head('Write yours');
        if (g.mine) o = '<h2 class="big">Locked in</h2><p class="lead">Waiting for the others. ' + g.submitted.length + ' of ' + n + ' are done.</p>';
        else if (v.you.spec) o = '<p class="lead">You are watching this game.</p>';
        else o = '<h2 class="big">Two truths and one lie</h2><p class="lead">Write three things about yourself. Two real, one made up. Then mark the lie. Make the lie boring and the truths weird.</p><div class="stack" style="gap:8px;max-width:680px">' +
          [0, 1, 2].map(function (i) { return '<div class="row" style="flex-wrap:nowrap"><input class="field" id="ttS' + i + '" style="flex:1" maxlength="90" autocomplete="off" placeholder="Statement ' + (i + 1) + '"><button class="chip' + (lie === i ? ' on' : '') + '" id="ttL' + i + '" data-do="lie" data-i="' + i + '">This is the lie</button></div>'; }).join('') +
          '<div class="row"><button class="btn" data-do="submit">Lock them in</button><span class="mono mute">' + g.submitted.length + ' of ' + n + ' done</span></div></div>';
        return k.put('tt', o);
      }
      if (!g.cur) return k.put('tt', '');
      var rev = g.stage === 'rev', me = v.you.id, hot = g.cur === me;
      k.head('Hot seat ' + (g.qi + 1) + ' of ' + g.nq);
      o = '<div class="row" style="margin-bottom:12px">' + k.av(k.P(g.cur), 'lg') + '<div><div class="eyebrow">In the hot seat</div><h2 class="big">' + k.nm(g.cur) + '</h2></div></div><div class="stack" style="gap:8px">' + g.s.map(function (t, i) {
        var who = rev ? Object.keys(g.votes).filter(function (id) { return g.votes[id] === i; }).map(k.nm).join(', ') : '';
        return '<button class="opt' + (g.my === i ? ' on' : '') + (rev ? (g.lie === i ? ' wrong' : ' right') : '') + '" style="min-height:0"' + (rev || hot || v.you.spec ? ' disabled' : '') + ' data-send=\'{"type":"vote","i":' + i + '}\'>' + k.esc(t) +
          (rev ? '<small>' + (g.lie === i ? 'THE LIE' : 'True') + (who ? ' / voted by ' + who : '') + '</small>' : '') + '</button>';
      }).join('') + '</div>';
      o += rev ? '' : '<p class="lead" style="margin-top:12px">' + (hot ? 'They are voting on which one is your lie. Keep a straight face on Discord.' : '<b>Which one is the lie?</b> Ask questions on Discord, then vote.') + ' <span class="mono mute">' + g.voted.length + ' of ' + (n - 1) + ' voted</span></p>';
      k.put('tt', o);
    }
  };
})();
