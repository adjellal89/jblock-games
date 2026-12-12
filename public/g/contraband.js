Games.contraband = (function () {
  var K = null, lastV = null, lockUntil = 0, tm = 0;
  var BOX = '<svg class="cb-box" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" aria-hidden="true"><path d="M6 16l18-8 18 8v18l-18 8-18-8z"/><path d="M6 16l18 8 18-8M24 24v18"/></svg>';
  return {
    mount: function (el, k) { K = k; lastV = null; el.innerHTML = '<div class="cb-top" id="cbT"></div><div class="cb-grid" id="cbG"></div><p class="lead" id="cbH" style="margin-top:14px"></p>'; },
    unmount: function () { clearTimeout(tm); K = null; },
    update: function (v, k) {
      var g = v.g, me = v.you.id, mine = g.stage === 'pass' && g.holder === me && !v.you.spec, alive = g.inn.length;
      if (v !== lastV) { lastV = v; lockUntil = Date.now() + g.lockMs; clearTimeout(tm); if (mine && g.lockMs > 0) tm = setTimeout(function () { if (K) K.rerender(); }, g.lockMs + 40); }
      var locked = Date.now() < lockUntil;
      k.head('Search ' + g.r + ', ' + alive + ' still free');
      var T = document.getElementById('cbT'), cls = 'cb-top' + (g.stage === 'bust' ? ' bust' : mine ? ' mine' : ''), t;
      if (g.stage === 'bust') t = '<b>' + (g.bust === me ? 'YOU GOT CAUGHT' : k.nm(g.bust) + ' GOT CAUGHT') + '</b><span>Cell search. Straight to solitary.</span>';
      else if (mine) t = '<b>YOU HAVE IT</b><span>' + (locked ? 'Hold on...' : 'Click someone to hand it off, fast.') + '</span>';
      else t = '<b>' + k.nm(g.holder) + ' HAS IT</b><span>' + (g.passes ? g.passes + (g.passes === 1 ? ' hand-off' : ' hand-offs') + ' so far.' : 'The guards could walk in any second.') + '</span>';
      if (T.className !== cls) T.className = cls; if (T.innerHTML !== t) T.innerHTML = t;
      k.put('cbG', v.players.filter(function (p) { return !p.spec; }).map(function (p) {
        var inn = g.inn.indexOf(p.id) >= 0, has = g.stage === 'pass' && g.holder === p.id, back = p.id === g.from && alive > 2;
        var ok = mine && !locked && inn && p.id !== me && !back;
        return '<button class="cb-p' + (inn ? '' : ' out') + (has ? ' has' : '') + (g.bust === p.id ? ' busted' : '') + (ok ? ' ok' : '') + '"' + (ok ? " data-send='" + JSON.stringify({ type: 'pass', to: p.id }) + "'" : ' disabled') + '>' + k.av(p) + '<b>' + k.esc(p.name) + (p.id === me ? ' (you)' : '') + '</b>' +
          (has ? BOX : '') + (inn ? (mine && back ? '<span class="pill">JUST GAVE IT TO YOU</span>' : '') : '<span class="pill r">SOLITARY</span>') + '</button>';
      }).join(''));
      k.put('cbH', g.inn.indexOf(me) < 0 && !v.you.spec ? 'You are in solitary. Watch who cracks next.' : 'A search hits at a random moment. You cannot hand it straight back to the inmate who just gave it to you.');
    }
  };
})();
