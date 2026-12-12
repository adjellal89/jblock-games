Games.typer = (function () {
  var K = null, lastSent = 0, sentN = -1, round = -1, trail = null;
  function common(a, b) { var i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return i; }
  function paint() {
    var g = K.V.g, inp = document.getElementById('tyIn'); if (!g.text) return;
    var typed = inp.value, n = common(typed, g.text), bad = typed.length > n, e = K.esc;
    K.put('tyText', '<span class="ok">' + e(g.text.slice(0, n)) + '</span><span class="' + (bad ? 'bad' : 'cur') + '">' + e(g.text.charAt(n) || ' ') + '</span>' + e(g.text.slice(n + 1)));
    return n;
  }
  function input() {
    var g = K.V.g; if (g.stage !== 'race') return;
    var n = paint(), now = Date.now(), fin = document.getElementById('tyIn').value === g.text;
    clearTimeout(trail);
    if (fin || (n !== sentN && now - lastSent > 250)) { lastSent = now; sentN = n; K.send({ type: 'prog', n: fin ? g.text.length : n }); }
    else if (n !== sentN) trail = setTimeout(function () { if (K) input(); }, 280); // make sure the last keystrokes are reported
  }
  return {
    mount: function (el, k) {
      K = k; round = -1;
      el.innerHTML = '<div id="tyMsg"></div><div class="typebox" id="tyText"></div><input class="field" id="tyIn" style="width:100%;margin:10px 0 16px;font-size:18px" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Type here"><div id="tyBars"></div>';
      var inp = document.getElementById('tyIn'); inp.addEventListener('input', input); inp.addEventListener('paste', function (e) { e.preventDefault(); });
    },
    unmount: function () { clearTimeout(trail); K = null; },
    update: function (v, k) {
      var g = v.g, inp = document.getElementById('tyIn'), ps = v.players.filter(function (p) { return !p.spec; });
      k.head('Race ' + g.r + ' of ' + g.n);
      if (g.r !== round) { round = g.r; inp.value = ''; sentN = -1; }
      var racing = g.stage === 'race' && !g.done[v.you.id] && !v.you.spec;
      inp.disabled = !racing;
      if (racing && document.activeElement !== inp) inp.focus();
      k.put('tyMsg', '<h2 class="big" style="margin-bottom:12px">' + (g.stage === 'ready' ? 'Get ready' : g.stage === 'race' ? (g.done[v.you.id] ? 'Done. Waiting for the others' : 'Type!') : 'Results') + '</h2>');
      if (g.stage === 'ready') k.put('tyText', '<span class="mute">The sentence shows up when the race starts. Hands on the keyboard.</span>'); else if (g.text) paint();
      k.put('tyBars', '<div class="bars">' + ps.map(function (p) {
        var pr = g.prog[p.id] || 0, extra = g.res ? (g.res.wpm[p.id] || 0) + ' wpm' : (g.done[p.id] ? (g.done[p.id] / 1000).toFixed(1) + 's' : '');
        return '<div class="barrow' + (g.done[p.id] ? ' top' : '') + '"><div class="who">' + k.av(p, 'sm') + '<span>' + k.esc(p.name) + '</span></div><div class="track"><div class="fill" style="width:' + (100 * pr / g.len) + '%"></div></div><span class="n" style="font-size:12px;white-space:nowrap">' + extra + '</span></div>';
      }).join('') + '</div>');
    }
  };
})();
