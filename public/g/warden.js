Games.warden = (function () {
  var K = null;
  var KEYS = { ArrowUp: 'jump', KeyW: 'jump', ArrowDown: 'crouch', KeyS: 'crouch', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
  var LABEL = { jump: 'JUMP', crouch: 'CROUCH', left: 'STEP LEFT', right: 'STEP RIGHT', freeze: 'FREEZE' };
  function go(cmd) { var v = K && K.V, g = v && v.g; if (!g || v.you.spec || g.stage !== 'order' || !g.me || g.mine) return; K.send({ type: 'do', cmd: cmd }); }
  function key(e) { var c = KEYS[e.code]; if (!c || /^(INPUT|TEXTAREA)$/.test(e.target.tagName || '')) return; e.preventDefault(); go(c); }
  function why(g, id) { var r = g.res.resp[id]; return g.res.need ? (r ? 'wrong move' : 'too slow') : (g.order.cmd === 'freeze' ? 'moved on freeze' : 'the warden never said it'); }
  return {
    mount: function (el, k) {
      K = k;
      el.innerHTML = '<div class="ws-board" id="wsB"></div><div class="ws-pad" id="wsP">' +
        [['jump', 'Jump', 'W'], ['left', 'Left', 'A'], ['crouch', 'Crouch', 'S'], ['right', 'Right', 'D']].map(function (b) { return '<button class="btn ghost ws-' + b[0] + '" data-do="ws" data-cmd="' + b[0] + '">' + b[1] + '<small>' + b[2] + '</small></button>'; }).join('') + '</div><div id="wsR" style="margin-top:16px"></div>';
      document.addEventListener('keydown', key);
    },
    unmount: function () { document.removeEventListener('keydown', key); K = null; },
    on: function (d, ds) { if (d === 'ws') go(ds.cmd); },
    update: function (v, k) {
      var g = v.g, me = v.you.id, B = document.getElementById('wsB'), cls = 'ws-board', h = '';
      k.head('Order ' + g.r);
      if (g.stage === 'ready') h = '<small>&nbsp;</small><b class="mute">LISTEN UP</b>';
      else if (g.stage === 'order') { cls += g.order.says ? ' says' : ' plain'; h = '<small>' + (g.order.says ? 'WARDEN SAYS' : '&nbsp;') + '</small><b>' + LABEL[g.order.cmd] + '</b>'; }
      else { var lost = g.res.out.indexOf(me) >= 0; cls += lost ? ' bad' : ' good'; h = '<small>' + (g.order.says ? 'WARDEN SAYS ' : '') + LABEL[g.order.cmd] + '</small><b>' + (lost ? 'TO THE HOLE' : g.me ? 'GOOD' : g.res.out.length ? g.res.out.length + ' OUT' : 'ALL CLEAR') + '</b>'; }
      if (B.className !== cls) B.className = cls; if (B.innerHTML !== h) B.innerHTML = h;
      var can = g.stage === 'order' && g.me && !g.mine && !v.you.spec;
      Array.prototype.forEach.call(document.querySelectorAll('#wsP button'), function (b) { b.disabled = !can; b.classList.toggle('on', g.mine === b.dataset.cmd); });
      var o = '';
      if (g.stage === 'res' && g.res.out.length) o += '<p class="lead">' + g.res.out.map(function (id) { return '<b>' + k.nm(id) + '</b> (' + why(g, id) + ')'; }).join(', ') + (g.res.out.length === 1 ? ' goes' : ' go') + ' to the hole.</p>';
      else if (g.stage === 'res') o += '<p class="lead">Nobody slipped. The orders get faster.</p>';
      else if (!g.me && !v.you.spec) o += '<p class="lead">You are in the hole. Watch the rest sweat.</p>';
      else o += '<p class="lead">Move only when the order starts with <b>Warden says</b>. On a plain order, or on freeze, keep your hands still. Keys: W A S D or the arrows.</p>';
      o += '<div class="chips">' + v.players.filter(function (p) { return !p.spec; }).map(function (p) { var inn = g.inn.indexOf(p.id) >= 0; return '<span class="chip ws-who' + (inn ? '' : ' out') + '">' + k.av(p, 'sm') + k.esc(p.name) + (inn ? '' : ' <span class="pill r">HOLE</span>') + '</span>'; }).join('') + '</div>';
      k.put('wsR', o);
    }
  };
})();
