/* Roulette: 3D wheel (three.js, served from our own /static/vendor) plus a full betting table. */
Games.roulette = (function () {
  var ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
  var RED = { 1: 1, 3: 1, 5: 1, 7: 1, 9: 1, 12: 1, 14: 1, 16: 1, 18: 1, 19: 1, 21: 1, 23: 1, 25: 1, 27: 1, 30: 1, 32: 1, 34: 1, 36: 1 };
  var SEG = Math.PI * 2 / 37, SPIN_MS = 9000;
  var K = null, chip = 10, W = null, raf = 0, spinRound = -1, spin = null, shown = -1, alive = false;
  function colour(n) { return n === 0 ? 'g' : RED[n] ? 'r' : 'b'; }
  function wins(k, n) {
    if (k.charAt(0) === 'n') return +k.slice(1) === n;
    if (k.charAt(0) === 's') return k.slice(1).split('-').map(Number).indexOf(n) >= 0;
    if (n === 0) return false;
    return { red: !!RED[n], black: !RED[n], odd: n % 2 === 1, even: n % 2 === 0, low: n <= 18, high: n >= 19, d1: n <= 12, d2: n >= 13 && n <= 24, d3: n >= 25, c1: n % 3 === 1, c2: n % 3 === 2, c3: n % 3 === 0 }[k];
  }

  /* ---------- wheel face texture: pockets, colours and numbers ---------- */
  function face() {
    var c = document.createElement('canvas'); c.width = c.height = 2048;
    var x = c.getContext('2d'), C = 1024, i;
    function sector(a0, a1, r0, r1, fill) { x.beginPath(); x.arc(C, C, r1, a0, a1); x.arc(C, C, r0, a1, a0, true); x.closePath(); x.fillStyle = fill; x.fill(); }
    x.fillStyle = '#1c0d05'; x.fillRect(0, 0, 2048, 2048);
    for (i = 0; i < 37; i++) {
      var n = ORDER[i], a0 = i * SEG - SEG / 2 - Math.PI / 2, a1 = a0 + SEG, col = colour(n);
      sector(a0, a1, 0.71 * C, 0.995 * C, col === 'g' ? '#0d8a3c' : col === 'r' ? '#c41a1a' : '#111114');
      sector(a0, a1, 0.49 * C, 0.71 * C, col === 'g' ? '#096b2e' : col === 'r' ? '#8f1212' : '#08080a');
      x.save(); x.translate(C, C); x.rotate(i * SEG); x.fillStyle = '#fff'; x.font = 'bold 82px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), 0, -0.855 * C); x.restore();
    }
    x.strokeStyle = '#d9b45a'; x.lineWidth = 5;
    for (i = 0; i < 37; i++) { var a = (i + 0.5) * SEG - Math.PI / 2; x.beginPath(); x.moveTo(C + Math.cos(a) * 0.49 * C, C + Math.sin(a) * 0.49 * C); x.lineTo(C + Math.cos(a) * 0.995 * C, C + Math.sin(a) * 0.995 * C); x.stroke(); }
    [0.49, 0.71, 0.992].forEach(function (r) { x.beginPath(); x.arc(C, C, r * C, 0, 7); x.lineWidth = 8; x.stroke(); });
    var g = x.createRadialGradient(C, C, 10, C, C, 0.49 * C); g.addColorStop(0, '#8a5326'); g.addColorStop(0.7, '#5a3014'); g.addColorStop(1, '#3a1d0b');
    x.beginPath(); x.arc(C, C, 0.485 * C, 0, 7); x.fillStyle = g; x.fill();
    return c;
  }

  function grain() { // simple wood grain so the bowl does not look like plastic
    var c = document.createElement('canvas'); c.width = 256; c.height = 256; var x = c.getContext('2d'), i;
    x.fillStyle = '#b98a5e'; x.fillRect(0, 0, 256, 256);
    for (i = 0; i < 90; i++) { x.strokeStyle = 'rgba(' + (60 + Math.random() * 50 | 0) + ',' + (30 + Math.random() * 25 | 0) + ',10,' + (0.12 + Math.random() * 0.28) + ')'; x.lineWidth = 0.6 + Math.random() * 2.4; var px = Math.random() * 256; x.beginPath(); x.moveTo(px, 0); x.bezierCurveTo(px + 8 - Math.random() * 16, 85, px + 8 - Math.random() * 16, 170, px, 256); x.stroke(); }
    return c;
  }
  /* ---------- 3D scene ---------- */
  function build(host) {
    var T = window.THREE, w = { ok: false };
    try {
      var renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.outputEncoding = T.sRGBEncoding;
      var scene = new T.Scene(), cam = new T.PerspectiveCamera(34, 1.3, 0.1, 50);
      cam.position.set(0, 3.3, 3.0); cam.lookAt(0, -0.12, 0.06);
      scene.add(new T.HemisphereLight(0xfff4e6, 0x1a0f08, 0.5));
      var sun = new T.DirectionalLight(0xfff2dd, 0.85); sun.position.set(2.5, 5, 3); scene.add(sun);
      var lamp = new T.PointLight(0xffc98a, 0.55, 12); lamp.position.set(-1.6, 2.4, -1.2); scene.add(lamp);
      var wood = new T.CanvasTexture(grain()); wood.wrapS = T.RepeatWrapping; wood.repeat.set(6, 1); wood.encoding = T.sRGBEncoding;
      var gold = new T.MeshStandardMaterial({ color: 0xd9b45a, metalness: 0.85, roughness: 0.28 });
      var steel = new T.MeshStandardMaterial({ color: 0xdcdfe6, metalness: 0.9, roughness: 0.25 });
      function lathe(pts, mat) { var m = new T.Mesh(new T.LatheGeometry(pts.map(function (p) { return new T.Vector2(p[0], p[1]); }), 96), mat); scene.add(m); return m; }
      // bowl: sloped ball track, then the polished wooden rim
      lathe([[0.995, -0.03], [1.0, 0.0], [1.3, 0.2]], new T.MeshStandardMaterial({ color: 0x3a1c0c, map: wood, roughness: 0.4, metalness: 0.1, side: T.DoubleSide }));
      lathe([[1.3, 0.2], [1.36, 0.27], [1.45, 0.3], [1.52, 0.26], [1.55, -0.14], [0, -0.14]], new T.MeshStandardMaterial({ color: 0x8a4a22, map: wood, roughness: 0.28, metalness: 0.12, side: T.DoubleSide }));
      var rim = new T.Mesh(new T.TorusGeometry(1.3, 0.012, 8, 120), gold); rim.rotation.x = Math.PI / 2; rim.position.y = 0.203; scene.add(rim);
      for (var d = 0; d < 8; d++) { // the diamond deflectors on the track
        var dm = new T.Mesh(new T.OctahedronGeometry(0.03), gold), da = d * Math.PI / 4 + 0.2, dr = 1.15;
        dm.position.set(Math.sin(da) * dr, (dr - 1) * 0.667 + 0.02, -Math.cos(da) * dr); dm.scale.set(d % 2 ? 2.2 : 1, 0.6, d % 2 ? 1 : 2.2); dm.rotation.y = -da; scene.add(dm);
      }
      // rotor: the spinning part
      var rotor = new T.Group(); scene.add(rotor);
      var tex = new T.CanvasTexture(face()); tex.encoding = T.sRGBEncoding; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      var disc = new T.Mesh(new T.CircleGeometry(1, 128), new T.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.15 })); disc.rotation.x = -Math.PI / 2; rotor.add(disc);
      var sepGeo = new T.BoxGeometry(0.012, 0.05, 0.215);
      for (var i = 0; i < 37; i++) { var th = (i + 0.5) * SEG, s = new T.Mesh(sepGeo, steel); s.position.set(Math.sin(th) * 0.6, 0.025, -Math.cos(th) * 0.6); s.rotation.y = -th; rotor.add(s); }
      var ringIn = new T.Mesh(new T.TorusGeometry(0.49, 0.014, 8, 96), gold); ringIn.rotation.x = Math.PI / 2; ringIn.position.y = 0.03; rotor.add(ringIn);
      var ringOut = new T.Mesh(new T.TorusGeometry(0.71, 0.01, 8, 96), steel); ringOut.rotation.x = Math.PI / 2; ringOut.position.y = 0.05; rotor.add(ringOut);
      var cone = new T.Mesh(new T.ConeGeometry(0.47, 0.2, 64), new T.MeshStandardMaterial({ color: 0x6b3a18, roughness: 0.3, metalness: 0.25 })); cone.position.y = 0.1; rotor.add(cone);
      var post = new T.Mesh(new T.CylinderGeometry(0.035, 0.07, 0.3, 24), gold); post.position.y = 0.3; rotor.add(post);
      var knob = new T.Mesh(new T.SphereGeometry(0.06, 24, 16), gold); knob.position.y = 0.47; rotor.add(knob);
      for (var h = 0; h < 4; h++) { var arm = new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 0.36, 10), gold); arm.rotation.z = Math.PI / 2; arm.rotation.y = h * Math.PI / 2; arm.position.y = 0.33; rotor.add(arm); var tip = new T.Mesh(new T.SphereGeometry(0.026, 12, 10), gold); tip.position.set(Math.cos(h * Math.PI / 2) * 0.18, 0.33, Math.sin(h * Math.PI / 2) * 0.18); rotor.add(tip); }
      // ball rides on a pivot so "pivot angle = rotor angle" means it sits in its pocket
      var pivot = new T.Group(); scene.add(pivot);
      var ball = new T.Mesh(new T.SphereGeometry(0.042, 24, 18), new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.15, metalness: 0.05, emissive: 0x333333 })); pivot.add(ball);
      host.appendChild(renderer.domElement);
      w = { ok: true, T: T, renderer: renderer, scene: scene, cam: cam, rotor: rotor, pivot: pivot, ball: ball, host: host, tex: tex };
      resize(w);
    } catch (e) { w = { ok: false, err: e }; }
    return w;
  }
  function resize(w) {
    if (!w || !w.ok) return;
    var cw = w.host.clientWidth || 600, ch = Math.round(cw * 0.77);
    w.renderer.setSize(cw, ch, false); w.renderer.domElement.style.width = '100%'; w.renderer.domElement.style.height = 'auto'; w.cam.aspect = cw / ch; w.cam.updateProjectionMatrix();
  }
  function place(w, n, r, y) { var th = ORDER.indexOf(n) * SEG; w.ball.position.set(Math.sin(th) * r, y, -Math.cos(th) * r); }
  var ease = function (p) { return p < 0 ? 0 : p > 1 ? 1 : p * p * (3 - 2 * p); };
  var last = 0;
  function frame(t) {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    var dt = Math.min(0.05, (t - last) / 1000 || 0.016); last = t;
    if (!W || !W.ok) return;
    var speed = 0.35, g = K && K.V && K.V.g;
    if (spin) {
      var p = Math.min(1, (performance.now() - spin.t0) / SPIN_MS);
      speed = 1.9 - 1.45 * ease(p);                         // rotor slows down
      var delta = spin.turns * Math.pow(1 - p, 2.6);        // ball runs the other way, then matches the rotor
      var drop = ease((p - 0.58) / 0.27);                   // leaves the track
      var r = 1.22 - (1.22 - 0.6) * drop + (drop > 0 && drop < 1 ? Math.sin(p * 90) * 0.012 : 0);
      var y = (r > 1 ? (r - 1) * 0.667 : 0) + 0.045;
      if (p > 0.8) y += Math.abs(Math.sin((p - 0.8) * 55)) * 0.07 * (1 - p) / 0.2; // rattles into the pocket
      W.rotor.rotation.y += speed * dt;
      place(W, spin.n, r, y); W.pivot.rotation.y = W.rotor.rotation.y + delta; W.ball.visible = true;
      if (p >= 1) { shown = spin.r; spin = null; if (K) K.rerender(); }
    } else {
      W.rotor.rotation.y += speed * dt;
      var rest = g && (g.stage === 'pay' || g.stage === 'spin') ? g.result : (g && g.history.length ? g.history[0] : null);
      if (rest === null || rest === undefined) W.ball.visible = false; else { W.ball.visible = true; place(W, rest, 0.6, 0.045); W.pivot.rotation.y = W.rotor.rotation.y; }
    }
    W.renderer.render(W.scene, W.cam);
  }
  function loadThree(cb) {
    if (window.THREE) return cb();
    var s = document.createElement('script'); s.src = location.pathname.replace(/[^/]*$/, '') + 'static/vendor/three.min.js'; s.onload = cb; s.onerror = cb; document.head.appendChild(s);
  }

  /* ---------- table ---------- */
  function chipsOn(k, g, me) {
    var mine = (g.bets[me] || {})[k] || 0, others = 0, who = [];
    Object.keys(g.bets).forEach(function (id) { if (id !== me && g.bets[id][k]) { others += g.bets[id][k]; who.push(K.P(id) ? K.P(id).name : '?'); } });
    var short = function (a) { return a >= 1000 ? (Math.round(a / 100) / 10) + 'k' : a; };
    return { mine: mine, others: others, who: who, html: (mine ? '<span class="rchip">' + mine + '</span>' : '') + (others ? '<span class="rchip o">' + others + '</span>' : ''),
      dot: mine || others ? '<span class="rchip' + (mine ? (others ? ' both' : '') : ' o') + '">' + short(mine || others) + '</span>' : '' }; // one small chip for bets placed on a line
  }
  function cell(k, label, cls, g, me, res, style, extra) {
    var ch = chipsOn(k, g, me), win = res !== null && wins(k, res);
    return '<div class="rcw' + (cls.indexOf('zero') >= 0 ? ' zero' : '') + '"' + (style ? ' style="' + style + '"' : '') + '><button class="rc ' + cls + (win ? ' win' : '') + (ch.mine || ch.others ? ' has' : '') + '" data-do="bet" data-k="' + k + '"' +
      (ch.who.length ? ' title="Also on this: ' + K.esc(ch.who.join(', ')) + '"' : '') + '>' + label + ch.html + '</button>' + (extra || '') + '</div>';
  }
  // a small hotspot on a line or corner between numbers: splits, corners, streets and six lines
  var PAYS = { 2: ['Split', 17], 3: ['Street', 11], 4: ['Corner', 8], 6: ['Six line', 5] };
  function hot(nums, pos, g, me, res) {
    nums = nums.slice().sort(function (a, b) { return a - b; });
    var k = 's' + nums.join('-'), ch = chipsOn(k, g, me), win = res !== null && nums.indexOf(res) >= 0 && (ch.mine || ch.others), p = PAYS[nums.length];
    return '<button class="hs ' + pos + (ch.mine || ch.others ? ' has' : '') + (win ? ' win' : '') + '" data-do="bet" data-k="' + k + '" title="' + p[0] + ' ' + nums.join(', ') + '. Pays ' + p[1] + ' to 1' + (ch.mine ? '. You have ' + ch.mine + ' here' : '') + (ch.who.length ? '. Also on this: ' + K.esc(ch.who.join(', ')) + ' (' + ch.others + ')' : '') + '" aria-label="' + p[0] + ' ' + nums.join(' ') + '">' + ch.dot + '</button>';
  }
  function table(g, me, res) {
    var o = '<div class="rt">' + cell('n0', '0', 'g zero', g, me, res), r, c, n, x;
    for (r = 0; r < 3; r++) for (c = 0; c < 12; c++) {
      n = c * 3 + (3 - r); x = '';
      if (n + 3 <= 36) x += hot([n, n + 3], 'e', g, me, res);                                   // right edge: split with the next column
      if (n % 3 !== 0) x += hot([n, n + 1], 'n', g, me, res);                                   // top edge: split with the number above
      if (n % 3 !== 0 && n + 4 <= 36) x += hot([n, n + 1, n + 3, n + 4], 'ne', g, me, res);     // top right corner
      if (n % 3 === 1) x += hot([n, n + 1, n + 2], 's', g, me, res);                            // bottom line: the street
      if (n % 3 === 1 && n + 5 <= 36) x += hot([n, n + 1, n + 2, n + 3, n + 4, n + 5], 'se', g, me, res); // bottom right: six line
      if (c === 0) {                                                                            // bets that touch zero
        x += hot([0, n], 'w', g, me, res);
        if (n === 1) x += hot([0, 1, 2], 'nw', g, me, res) + hot([0, 1, 2, 3], 'sw', g, me, res);
        if (n === 2) x += hot([0, 2, 3], 'nw', g, me, res);
      }
      o += cell('n' + n, n, colour(n) + ' num', g, me, res, 'grid-row:' + (r + 1) + ';grid-column:' + (c + 2), x);
    }
    for (r = 0; r < 3; r++) o += cell('c' + (3 - r), '2 to 1', 'out', g, me, res, 'grid-row:' + (r + 1) + ';grid-column:14');
    [['d1', '1st 12'], ['d2', '2nd 12'], ['d3', '3rd 12']].forEach(function (d, i) { o += cell(d[0], d[1], 'out', g, me, res, 'grid-row:4;grid-column:' + (2 + i * 4) + ' / span 4'); });
    [['low', '1 to 18'], ['even', 'Even'], ['red', 'Red'], ['black', 'Black'], ['odd', 'Odd'], ['high', '19 to 36']].forEach(function (d, i) { o += cell(d[0], d[1], 'out' + (d[0] === 'red' ? ' r' : d[0] === 'black' ? ' b' : ''), g, me, res, 'grid-row:5;grid-column:' + (2 + i * 2) + ' / span 2'); });
    return o + '</div><p class="mono mute" style="font-size:12.500px;margin:6px 0 0">Click a number for a straight bet. Click the line between two numbers for a split, a crossing for a corner, and the bottom edge of a column for a street or six line.</p>';
  }
  function sum(o) { var t = 0; Object.keys(o || {}).forEach(function (k) { t += o[k]; }); return t; }

  return {
    mount: function (el, k) {
      K = k; spin = null; spinRound = -1; shown = -1; alive = true;
      el.innerHTML = '<div class="rl"><div class="rwheel"><div id="rlHost" class="rhost"></div><div id="rlBadge" class="rbadge"></div><div id="rlHist" class="rhist"></div></div><div class="rside"><div id="rlInfo"></div><div id="rlTable"></div><div id="rlCtl"></div><div id="rlPlayers"></div></div></div>';
      loadThree(function () {
        if (!alive) return;
        var host = document.getElementById('rlHost'); if (!host) return;
        W = window.THREE ? build(host) : { ok: false };
        if (!W.ok) host.innerHTML = '<div class="rflat">3D is not available in this browser, so the wheel is hidden. The game still works: watch for the result here.</div>';
        last = performance.now(); raf = requestAnimationFrame(frame); if (K) K.rerender();
      });
      this._rs = function () { resize(W); }; window.addEventListener('resize', this._rs);
    },
    unmount: function () {
      alive = false; cancelAnimationFrame(raf); window.removeEventListener('resize', this._rs);
      if (W && W.ok) { try { W.tex.dispose(); W.renderer.dispose(); W.renderer.forceContextLoss(); } catch (e) {} }
      W = null; K = null; spin = null;
    },
    event: function (e, k) { if (e.k === 'toast') k.toast(e.m); },
    on: function (n, d, el, k) {
      var g = k.V.g;
      if (n === 'chip') { chip = +d.a; return k.rerender(); }
      if (n === 'bet' && g.stage === 'bet' && !k.V.you.spec && g.locked.indexOf(k.V.you.id) < 0) k.send({ type: 'bet', k: d.k, a: chip });
    },
    update: function (v, k) {
      var g = v.g, me = v.you.id, mineP = k.P(me) || { score: 0 }, myBets = g.bets[me] || {}, onTable = sum(myBets), locked = g.locked.indexOf(me) >= 0;
      if (g.chips.indexOf(chip) < 0) chip = g.chips[0]; // the casino uses smaller chips than the party game
      k.head('Spin ' + g.r + ' of ' + g.n + '. Single zero wheel');
      if (g.stage === 'spin' && spinRound !== g.r) {
        spinRound = g.r;
        if (v.remaining > 4000 && W && W.ok) spin = { n: g.result, r: g.r, t0: performance.now() - Math.max(0, 11500 - v.remaining), turns: -(Math.PI * 2) * (5 + Math.random() * 2) };
        else shown = g.r; // joined late or no 3D: skip straight to the result
      }
      if (g.stage === 'pay') { shown = g.r; spin = null; }
      var reveal = (g.stage === 'pay' || (g.stage === 'spin' && shown === g.r)) ? g.result : null;
      k.put('rlBadge', reveal !== null ? '<span class="rnum ' + colour(reveal) + '">' + reveal + '</span><span class="rlab">' + (reveal === 0 ? 'ZERO' : (RED[reveal] ? 'RED' : 'BLACK') + ' / ' + (reveal % 2 ? 'ODD' : 'EVEN')) + '</span>' : (g.stage === 'spin' ? '<span class="rlab spin">NO MORE BETS</span>' : '<span class="rlab">PLACE YOUR BETS</span>'));
      k.put('rlHist', '<span class="mono mute">LAST</span>' + (g.history.length ? g.history.slice(reveal !== null && g.stage === 'spin' ? 0 : 0, 12).map(function (n) { return '<span class="rh ' + colour(n) + '">' + n + '</span>'; }).join('') : '<span class="mono mute">no spins yet</span>'));
      var res = g.res && g.res[me], info;
      if (g.stage === 'pay') info = res ? (res.net > 0 ? '<b style="color:var(--green)">You won ' + res.net + '.</b>' : res.net === 0 && res.stake ? 'You broke even.' : res.stake ? '<b style="color:var(--red)">You lost ' + (-res.net) + '.</b>' : 'You sat this one out.') + (res.rebuy ? ' You went broke, so the house spotted you 200.' : '') : 'You sat this one out.';
      else if (g.stage === 'spin') info = 'The ball is rolling. You have <b>' + onTable + '</b> riding on it.';
      else info = v.you.spec ? 'You are watching. You can play in the next game.' : 'Pick a chip, then click the table. You have <b>' + (mineP.score - onTable) + '</b> chips left and <b>' + onTable + '</b> on the table.';
      k.put('rlInfo', '<p class="lead" style="margin:0 0 10px">' + info + '</p>');
      k.put('rlTable', table(g, me, reveal));
      var can = g.stage === 'bet' && !v.you.spec && !locked;
      k.put('rlCtl', '<div class="row" style="margin:10px 0">' + g.chips.map(function (a) { return '<button class="chipb c' + a + (chip === a ? ' on' : '') + '" data-do="chip" data-a="' + a + '"' + (can ? '' : ' disabled') + '>' + a + '</button>'; }).join('') +
        '<span class="sp"></span><button class="btn sm ghost" data-send=\'{"type":"undo"}\'' + (can && onTable ? '' : ' disabled') + '>Undo</button><button class="btn sm ghost" data-send=\'{"type":"clear"}\'' + (can && onTable ? '' : ' disabled') + '>Clear</button>' +
        '<button class="btn sm ghost" data-send=\'{"type":"rebet"}\'' + (can && g.prev ? '' : ' disabled') + ' title="Put the same chips down as your last spin">Rebet' + (g.prev ? ' ' + g.prev : '') + '</button>' +
        '<button class="btn sm" data-send=\'{"type":"lock"}\'' + (can ? '' : ' disabled') + '>' + (locked ? 'Bets are in' : 'Bets in, spin it') + '</button></div>');
      k.put('rlPlayers', '<div class="list">' + v.players.filter(function (p) { return !p.spec; }).map(function (p) {
        var b = sum(g.bets[p.id]), r = g.res && g.res[p.id];
        return '<div class="li">' + k.av(p, 'sm') + '<b>' + k.esc(p.name) + '</b><span class="mono mute">' + (b ? b + ' on the table' : 'no bets') + '</span><span class="sp"></span>' +
          (g.stage === 'pay' && r && r.stake ? '<span class="pill ' + (r.net > 0 ? 'g' : r.net < 0 ? 'r' : '') + '">' + (r.net > 0 ? '+' : '') + r.net + '</span>' : (g.stage === 'bet' && g.locked.indexOf(p.id) >= 0 ? '<span class="pill g">READY</span>' : '')) + '<span class="n">' + p.score + '</span></div>';
      }).join('') + '</div>');
    }
  };
})();
