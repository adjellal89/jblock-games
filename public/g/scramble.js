// Shared client for the "first correct answer" games: Quick Math and Scramble.
(function () {
  function make() {
    var K = null, round = -1;
    return {
      mount: function (el, k) {
        K = k; round = -1;
        el.innerHTML = '<div id="rcQ"></div><form class="row" data-form="guess" id="rcF" style="flex-wrap:nowrap;max-width:520px;margin:16px 0"><input class="field" id="rcI" style="flex:1;font-size:24px" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Answer"><button class="btn" type="submit">Enter</button></form><div id="rcM" class="lead"></div>';
      },
      unmount: function () { K = null; },
      event: function (e) { if (e.k === 'wrong') { var i = document.getElementById('rcI'); i.classList.add('bad'); setTimeout(function () { i.classList.remove('bad'); }, 500); } },
      update: function (v, k) {
        var g = v.g, inp = document.getElementById('rcI'), q = g.stage === 'q';
        k.head((g.kind === 'math' ? 'Question ' : 'Word ') + g.i + ' of ' + g.n);
        if (g.i !== round) { round = g.i; inp.value = ''; }
        inp.disabled = !q || v.you.spec; inp.inputMode = g.kind === 'math' ? 'numeric' : 'text';
        if (q && !v.you.spec && document.activeElement !== inp) inp.focus();
        k.put('rcQ', '<div class="eyebrow">' + (g.kind === 'math' ? 'Solve it first' : 'Unscramble it first') + '</div><div class="big" style="font-size:clamp(48px,9vw,110px);letter-spacing:.06em;margin-top:6px">' + k.esc(g.show) + '</div>');
        k.put('rcM', q ? 'Type the answer and press enter. First one in takes the point.' : (g.last.by ? '<b style="color:var(--green)">' + k.nm(g.last.by) + ' got it.</b>' : '<b style="color:var(--red)">Nobody got it.</b>') + ' The answer was <b>' + k.esc(String(g.last.ans).toUpperCase()) + '</b>.');
      }
    };
  }
  Games.math = make(); Games.scramble = make();
})();
