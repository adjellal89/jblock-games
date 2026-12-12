Games.sketch = (function () {
  var K = null, cv, cx, col = 0, wid = 1, drawing = false, buf = [], lastPt = null, flushT = null, turnKey = '';
  var COLS = ['#141414', '#e23b3b', '#eb6423', '#f2c14e', '#3fae5a', '#2f7de1', '#8b4fd1', '#ffffff'], WIDS = [4, 9, 20];
  function line(pts, c, w) {
    cx.strokeStyle = COLS[c]; cx.lineWidth = WIDS[w]; cx.lineCap = 'round'; cx.lineJoin = 'round'; cx.beginPath(); cx.moveTo(pts[0], pts[1]);
    if (pts.length === 2) cx.lineTo(pts[0] + 0.1, pts[1]);
    for (var i = 2; i < pts.length; i += 2) cx.lineTo(pts[i], pts[i + 1]);
    cx.stroke();
  }
  function clear() { cx.fillStyle = '#f4f1ea'; cx.fillRect(0, 0, 1000, 700); }
  function canDraw() { var v = K && K.V; return v && v.g && v.g.stage === 'draw' && v.g.drawer === v.you.id; }
  function pos(e) { var r = cv.getBoundingClientRect(); return [Math.round((e.clientX - r.left) * 1000 / r.width), Math.round((e.clientY - r.top) * 700 / r.height)]; }
  function flush() { if (buf.length >= 2) { K.send({ type: 'stroke', pts: buf, c: col, w: wid }); buf = lastPt ? lastPt.slice() : []; } }
  function down(e) { if (!canDraw()) return; e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (x) {} drawing = true; lastPt = pos(e); buf = lastPt.slice(); line(lastPt, col, wid); flushT = setInterval(flush, 70); }
  function move(e) { if (!drawing) return; var p = pos(e); line(lastPt.concat(p), col, wid); buf.push(p[0], p[1]); lastPt = p; if (buf.length > 300) flush(); }
  function up() { if (!drawing) return; drawing = false; clearInterval(flushT); if (buf.length === 2) buf.push(buf[0], buf[1]); flush(); buf = []; lastPt = null; }
  return {
    mount: function (el, k) {
      K = k; turnKey = '';
      el.innerHTML = '<div id="skTop" style="margin-bottom:12px"></div><div class="sk"><div><canvas id="skCv" width="1000" height="700"></canvas><div class="tools" id="skTools"></div></div>' +
        '<div><div class="feed" id="skFeed"></div><form class="row" data-form="guess" id="skForm" style="margin-top:8px;flex-wrap:nowrap"><input class="field" style="flex:1" maxlength="40" autocomplete="off" placeholder="Type your guess"><button class="btn sm" type="submit">Guess</button></form></div></div>';
      cv = document.getElementById('skCv'); cx = cv.getContext('2d'); clear();
      cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
      k.send({ type: 'needStrokes' });
    },
    unmount: function () { window.removeEventListener('pointerup', up); clearInterval(flushT); K = null; },
    event: function (e) {
      if (!cx) return;
      if (e.k === 'clear') clear();
      else if (e.k === 'stroke') line(e.s.pts, e.s.c, e.s.w);
      else if (e.k === 'strokes') { clear(); e.all.forEach(function (s) { line(s.pts, s.c, s.w); }); }
    },
    update: function (v, k) {
      var g = v.g, mine = g.drawer === v.you.id, tk = g.ti + ':' + (g.stage === 'pick' ? 'p' : 'd'), o;
      if (g.stage === 'pick' && turnKey !== tk) clear();
      turnKey = tk;
      k.head('Turn ' + (g.ti + 1) + ' of ' + g.nt + '. ' + (k.P(g.drawer) ? k.P(g.drawer).name : '?') + ' is drawing');
      if (g.stage === 'pick') o = mine ? '<h2 class="big">Pick a word to draw</h2><div class="chips" style="margin-top:10px">' + g.choices.map(function (w, i) { return '<button class="btn" data-send=\'{"type":"pick","i":' + i + '}\'>' + k.esc(w) + '</button>'; }).join('') + '</div>' : '<h2 class="big">' + k.nm(g.drawer) + ' is picking a word</h2>';
      else if (g.stage === 'draw') o = mine ? '<div class="eyebrow">Draw this. No letters or numbers.</div><h2 class="big" style="color:var(--gold)">' + k.esc(g.word) + '</h2>'
        : (g.word ? '<div class="eyebrow">You got it</div><h2 class="big" style="color:var(--green)">' + k.esc(g.word) + '</h2>' : '<div class="eyebrow">Guess the word. ' + g.mask.replace(/ /g, '').length + ' letters</div><div class="maskw">' + k.esc(g.mask) + '</div>');
      else o = '<div class="eyebrow">The word was</div><h2 class="big" style="color:var(--gold)">' + k.esc(g.word) + '</h2>' +
        '<p class="mono mute">' + (Object.keys(g.gain || {}).length ? Object.keys(g.gain).map(function (id) { return k.nm(id) + ' +' + g.gain[id]; }).join(' / ') : 'Nobody got it') + '</p>';
      k.put('skTop', o);
      k.put('skTools', mine && g.stage === 'draw' ? COLS.map(function (c, i) { return '<button class="sw' + (col === i ? ' on' : '') + '" style="background:' + c + '" data-do="col" data-i="' + i + '" aria-label="Colour ' + (i + 1) + '"></button>'; }).join('') +
        '<span style="width:10px"></span>' + ['Thin', 'Medium', 'Thick'].map(function (n, i) { return '<button class="chip' + (wid === i ? ' on' : '') + '" data-do="wid" data-i="' + i + '">' + n + '</button>'; }).join('') + '<button class="chip" data-send=\'{"type":"clear"}\'>Clear</button>' : '');
      k.put('skFeed', g.feed.map(function (f) { return f.ok ? '<div class="ok">' + k.nm(f.id) + ' guessed it</div>' : '<div><b>' + k.nm(f.id) + '</b> ' + k.esc(f.text) + '</div>'; }).join('') || '<span class="mute">Guesses show up here</span>');
      var feed = document.getElementById('skFeed'); feed.scrollTop = feed.scrollHeight;
      var can = g.stage === 'draw' && !mine && !g.word && !v.you.spec, form = document.getElementById('skForm');
      form.querySelector('input').disabled = !can; form.querySelector('button').disabled = !can;
      cv.style.cursor = canDraw() ? 'crosshair' : 'default';
    },
    on: function (n, d, el, k) { if (n === 'col') col = +d.i; else if (n === 'wid') wid = +d.i; k.rerender(); }
  };
})();
