Games.imposter = {
  mount: function (el) { el.innerHTML = '<div id="im"></div>'; },
  update: function (v, k) {
    var g = v.g, me = v.you.id, ps = v.players.filter(function (p) { return !p.spec; }), o = '';
    k.head('Round ' + g.round + ' of ' + g.rounds + '. Category: ' + g.cat);
    var card = g.youImp ? '<div class="secret imp">YOU ARE THE IMPOSTER</div><p class="lead">You only know the category: <b>' + k.esc(g.cat) + '</b>. Blend in.</p>'
      : g.word ? '<div class="secret">' + k.esc(g.word) + '</div><p class="lead">Everyone has this word except the imposter. Give a clue that proves you know it without giving it away.</p>' : '<p class="lead">You are watching this round.</p>';
    var clues = g.clues.length ? '<div class="stack" style="gap:6px;margin:12px 0">' + g.clues.map(function (c) { return '<div class="clue">' + k.av(k.P(c.id), 'sm') + '<span>' + k.nm(c.id) + '</span><span class="sp"></span><b>' + k.esc(c.text) + '</b></div>'; }).join('') + '</div>' : '';
    if (g.stage === 'clue') {
      o = card + clues + (g.turn === me ? '<form class="row" data-form="clue"><input class="field" maxlength="24" autocomplete="off" placeholder="One word clue" autofocus><button class="btn" type="submit">Give clue</button></form>'
        : '<p class="mono mute">Waiting for a clue from ' + k.nm(g.turn) + '.</p>');
    } else if (g.stage === 'talk') {
      o = card + clues + '<p class="lead"><b>Talk it out on Discord.</b> Who gave a clue that does not fit?</p><div class="row">' +
        (g.ready.indexOf(me) >= 0 || v.you.spec ? '<span class="mono mute">' + g.ready.length + ' of ' + ps.length + ' ready to vote</span>' : '<button class="btn" data-send=\'{"type":"ready"}\'>Ready to vote</button>') + '</div>';
    } else if (g.stage === 'vote') {
      o = '<h2 class="big">Who is the imposter?</h2>' + clues + (v.you.spec ? '' : '<div class="vote">' + ps.filter(function (p) { return p.id !== me; }).map(function (p) {
        return '<button class="vbtn' + (g.my === p.id ? ' on' : '') + '" data-send=\'{"type":"vote","id":"' + p.id + '"}\'>' + k.av(p) + '<span>' + k.esc(p.name) + '</span></button>'; }).join('') + '</div>') +
        '<p class="mono mute" style="margin-top:12px">' + g.voted.length + ' of ' + ps.length + ' have voted</p>';
    } else if (g.stage === 'guess') {
      o = '<h2 class="big">' + k.nm(g.imp) + ' was caught</h2>' + (g.options ? '<p class="lead">One chance to steal it. Which word was it?</p><div class="chips">' + g.options.map(function (w) { return '<button class="chip" data-send=\'' + k.esc(JSON.stringify({ type: 'guess', w: w })) + '\'>' + k.esc(w) + '</button>'; }).join('') + '</div>'
        : '<p class="lead">They get one guess at the word. If they get it, they steal the round.</p>');
    } else {
      var r = g.res;
      o = '<h2 class="big">' + (r.caught ? (r.stole ? 'Caught, but ' + k.nm(g.imp) + ' guessed the word' : k.nm(g.imp) + ' was caught') : k.nm(g.imp) + ' got away with it') + '</h2>' +
        '<p class="lead">The word was <b style="color:var(--gold)">' + k.esc(g.word) + '</b>.' + (r.guess ? ' The imposter guessed <b>' + k.esc(r.guess) + '</b>.' : '') + '</p>' + clues +
        '<div class="mono mute">' + ps.map(function (p) { return k.esc(p.name) + ' voted ' + (g.votes[p.id] ? k.nm(g.votes[p.id]) : 'nobody'); }).join(' / ') + '</div>';
    }
    k.put('im', o);
  }
};
