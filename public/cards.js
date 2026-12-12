// Playing cards with real dealing: each new card slides out of the deck to its place, then turns over.
// Used by the casino (blackjack, baccarat) and the party games (blackjack, higher or lower).
//
//   Cards.card(c, key, opts)  -> html for one card. c = { v, s } or null for a face down card.
//                                key must be unique per card per hand (it is how a redraw knows the card was already dealt).
//                                No key = a card that just sits there, never animated.
//                                opts: { size: 'lg' | 'md' | 'sm', order: n }  (order = position in the deal)
//   Cards.deck(n)             -> html for the deck the cards come out of
//   Cards.slot(size)          -> html for an empty card outline
//   Cards.animate(root)       -> call after every render. Returns ms until everything on screen has landed.
//   Elements with class "cd-wait" stay hidden until the cards have landed (totals, win or lose text).
window.Cards = (function () {
  var SU = { S: '♠', H: '♥', D: '♦', C: '♣' }, RK = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
  var GAP = 260, FLY = 420, FLIP = 380, SETTLE = 120;
  var seen = {}, count = 0;
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var css = '.cd{--cw:76px;position:relative;display:inline-block;width:var(--cw);height:calc(var(--cw)*1.4);perspective:700px;flex:none;vertical-align:middle}' +
    '.cd.sm{--cw:56px}.cd.lg{--cw:118px}' +
    '.cd-in{position:absolute;inset:0;transform-style:preserve-3d;will-change:transform}' +
    '.cd.down .cd-in{transform:rotateY(180deg)}' +
    '.cd-f,.cd-b{position:absolute;inset:0;border-radius:calc(var(--cw)*.09);backface-visibility:hidden;-webkit-backface-visibility:hidden;box-shadow:0 calc(var(--cw)*.04) calc(var(--cw)*.12) rgba(0,0,0,.55)}' +
    '.cd-f{background:linear-gradient(160deg,#fff 0,#f4efe4 70%,#e6dfd0 100%);color:#16161a;border:1px solid #cfc7b6;overflow:hidden}' +
    '.cd.red .cd-f{color:#c21f2b}' +
    '.cd-c{position:absolute;left:calc(var(--cw)*.08);top:calc(var(--cw)*.06);display:grid;justify-items:center;line-height:.95;font-family:Georgia,"Times New Roman",serif;font-weight:700;font-size:calc(var(--cw)*.27)}' +
    '.cd-c i{font-style:normal;font-size:calc(var(--cw)*.22);margin-top:calc(var(--cw)*.01)}' +
    '.cd-c.b{left:auto;top:auto;right:calc(var(--cw)*.08);bottom:calc(var(--cw)*.06);transform:rotate(180deg)}' +
    '.cd-m{position:absolute;inset:0;display:grid;place-items:center;font-family:Georgia,"Times New Roman",serif;font-size:calc(var(--cw)*.6);line-height:1}' +
    '.cd-m.face{font-weight:700;font-size:calc(var(--cw)*.52)}' +
    '.cd-m.face:before{content:"";position:absolute;inset:calc(var(--cw)*.2) calc(var(--cw)*.2);border:1px solid currentColor;opacity:.28;border-radius:calc(var(--cw)*.05)}' +
    '.cd-b{transform:rotateY(180deg);border:calc(var(--cw)*.05) solid #f4efe4;background-color:#7d1a16;background-image:repeating-linear-gradient(45deg,rgba(255,255,255,.13) 0 2px,transparent 2px 8px),repeating-linear-gradient(-45deg,rgba(0,0,0,.2) 0 2px,transparent 2px 8px)}' +
    '.cd-b:after{content:"JB";position:absolute;inset:22% 18%;display:grid;place-items:center;border:1px solid rgba(255,255,255,.45);border-radius:50%;color:rgba(255,255,255,.75);font:700 calc(var(--cw)*.2)/1 Georgia,serif;letter-spacing:1px;background:rgba(0,0,0,.22)}' +
    '.cd-deck{position:relative;display:inline-block;--cw:76px;width:var(--cw);height:calc(var(--cw)*1.4);flex:none}' +
    '.cd-deck.sm{--cw:56px}.cd-deck.lg{--cw:118px}' +
    '.cd-deck b{position:absolute;inset:0;border-radius:calc(var(--cw)*.09);border:calc(var(--cw)*.05) solid #f4efe4;background-color:#7d1a16;background-image:repeating-linear-gradient(45deg,rgba(255,255,255,.13) 0 2px,transparent 2px 8px);box-shadow:0 1px 0 rgba(0,0,0,.6)}' +
    '.cd-slot{display:inline-block;--cw:76px;width:var(--cw);height:calc(var(--cw)*1.4);border-radius:calc(var(--cw)*.09);border:2px dashed rgba(255,255,255,.16);flex:none}' +
    '.cd-slot.sm{--cw:56px}.cd-slot.lg{--cw:118px}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  function card(c, key, o) {
    o = o || {};
    var cls = 'cd' + (o.size === 'sm' ? ' sm' : o.size === 'lg' ? ' lg' : '') + (c ? (c.s === 'H' || c.s === 'D' ? ' red' : '') : ' down');
    var h = '<span class="' + cls + '"' + (key ? ' data-k="' + key + '"' : '') + (o.order !== undefined ? ' data-o="' + o.order + '"' : '') + '><span class="cd-in">';
    if (c) {
      var r = RK[c.v] || c.v, s = SU[c.s], corner = r + '<i>' + s + '</i>', pic = c.v >= 11 && c.v <= 13;
      h += '<span class="cd-f"><span class="cd-c">' + corner + '</span><span class="cd-m' + (pic ? ' face' : '') + '">' + (pic ? r : s) + '</span><span class="cd-c b">' + corner + '</span></span>';
    } else h += '<span class="cd-f"></span>';
    return h + '<span class="cd-b"></span></span></span>';
  }
  function deck(size) { var o = '<span class="cd-deck' + (size === 'sm' ? ' sm' : size === 'lg' ? ' lg' : '') + '" title="Deck">'; for (var i = 0; i < 5; i++) o += '<b style="transform:translate(' + (-i * 1.5) + 'px,' + (-i * 1.5) + 'px)"></b>'; return o + '</span>'; }
  function slot(size) { return '<span class="cd-slot' + (size === 'sm' ? ' sm' : size === 'lg' ? ' lg' : '') + '"></span>'; }

  // Plays (or resumes) the motion for one card. at = ms since its record was made.
  function run(el, rec, at, root) {
    var inner = el.firstChild, total = rec.delay + (rec.fly ? FLY : 0) + (rec.flip ? FLIP : 0);
    if (at >= total || !el.animate) return;
    if (rec.fly) {
      var d = root.querySelector('.cd-deck'), a = el.getBoundingClientRect(), dx = 0, dy = -60;
      if (d) { var b = d.getBoundingClientRect(); dx = b.left - a.left; dy = b.top - a.top; }
      var f = el.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px) rotate(-10deg)', opacity: 0, offset: 0 }, { transform: 'translate(' + dx + 'px,' + dy + 'px) rotate(-10deg)', opacity: 1, offset: 0.06 }, { transform: 'translate(0,0) rotate(0)', opacity: 1, offset: 1 }], { duration: FLY, delay: rec.delay, easing: 'cubic-bezier(.2,.75,.25,1)', fill: 'backwards' });
      f.currentTime = at; el.style.zIndex = 5;
      f.onfinish = function () { el.style.zIndex = ''; };
    }
    if (rec.flip) { // starts face down, turns over once it has landed
      var g = inner.animate([{ transform: 'rotateY(180deg)' }, { transform: 'rotateY(90deg) scale(1.08)', offset: 0.5 }, { transform: 'rotateY(0)' }], { duration: FLIP, delay: rec.delay + (rec.fly ? FLY : 0), easing: 'ease-in-out', fill: 'backwards' });
      g.currentTime = at;
    }
  }

  function animate(root) {
    if (!root) return 0;
    var now = performance.now(), els = [].slice.call(root.querySelectorAll('.cd[data-k]')), fresh = [], end = 0;
    // anything still in motion delays the cards that come after it
    var base = 0; els.forEach(function (el) { var r = seen[el.getAttribute('data-k')]; if (r) base = Math.max(base, r.t0 + r.delay + (r.fly ? FLY : 0) + (r.flip ? FLIP : 0) - now); });
    base = Math.max(0, base);
    els.forEach(function (el, i) {
      var k = el.getAttribute('data-k'), face = !el.classList.contains('down'), r = seen[k];
      if (!r) fresh.push({ el: el, k: k, face: face, o: el.hasAttribute('data-o') ? +el.getAttribute('data-o') : 1000 + i, turn: false });
      else if (face && !r.face) fresh.push({ el: el, k: k, face: true, o: el.hasAttribute('data-o') ? +el.getAttribute('data-o') : -1000 + i, turn: true }); // a face down card being revealed goes first
    });
    fresh.sort(function (a, b) { return a.o - b.o; });
    fresh.forEach(function (x, n) {
      if (!seen[x.k]) count++;
      seen[x.k] = still ? { t0: now - 1e6, delay: 0, fly: false, flip: false, face: x.face } : { t0: now, delay: base + n * GAP, fly: !x.turn, flip: x.face, face: x.face };
    });
    els.forEach(function (el) { var r = seen[el.getAttribute('data-k')]; if (!r) return; run(el, r, now - r.t0, root); end = Math.max(end, r.t0 + r.delay + (r.fly ? FLY : 0) + (r.flip ? FLIP : 0) - now); });
    end = Math.max(0, end); var wait = end ? end + SETTLE : 0;
    [].forEach.call(root.querySelectorAll('.cd-wait'), function (el) { if (wait && el.animate) el.animate([{ opacity: 0 }, { opacity: 0, offset: 0.999 }, { opacity: 1 }], { duration: wait, fill: 'backwards' }); });
    if (count > 600) { var ks = Object.keys(seen); ks.slice(0, ks.length - 200).forEach(function (k) { delete seen[k]; }); count = 200; }
    return wait;
  }
  return { card: card, deck: deck, slot: slot, animate: animate, time: function (n) { return still ? 0 : (n - 1) * GAP + FLY + FLIP + SETTLE; } };
})();
