
/* ============================================================
   PATCH T — નીચેની પટ્ટી નામ લખ્યા / પસંદગી કર્યા પછી જ દેખાય,
 અને “સાફ કરો” બટન પટ્ટીમાંથી કાઢી નાખ્યું
   ============================================================ */
(function () {
  'use strict';

  function stepNow() {
    var pane = document.querySelector('.acct-form .wiz-pane.on');
    var n = pane ? Number(pane.getAttribute('data-wstep')) : 0;
    if (!n || isNaN(n)) {
      var sub = document.getElementById('wizStepSub');
      var m = sub && String(sub.textContent).match(/\d+/);
      n = m ? Number(m[0]) : 1;
    }
    return n;
  }

  function ready(n) {
    if (n >= 4) return true;
    /* પગલું 1 પર પટ્ટીની જરૂર નહીં — “આગળ ➡️” બટન નામની બાજુમાં જ છે */
    if (n === 1) return false;
    if (n === 2) return !!document.querySelector('#wizTypeIncome.on, #wizTypeExpense.on');
    if (n === 3) return !!document.querySelector('#wizSecSingle.on, #wizSecPair.on');
    return true;
  }

  function run() {
    var ft = document.getElementById('wizFoot');
    if (!ft) return;

    /* “સાફ કરો” બટન પટ્ટીમાંથી કાઢી નાખો */
    Array.prototype.forEach.call(ft.querySelectorAll('button'), function (b) {
      if (/સાફ\s*કરો/.test(b.textContent || '')) b.classList.add('q-clear-btn');
    });

    var n = stepNow();
    if (n > 5) { ft.classList.remove('q-hide', 'q-show', 'q-back-hide'); return; }

    var ok = ready(n);
    ft.classList.toggle('q-hide', !ok);
    ft.classList.toggle('q-show', ok);
    ft.classList.toggle('q-back-hide', n === 1);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();

  var t = null;
  function later() {
    if (t) return;
    t = setTimeout(function () { t = null; run(); }, 120);
  }
  document.addEventListener('click', later, true);
  document.addEventListener('input', later, true);
  document.addEventListener('keyup', later, true);
  try { new MutationObserver(later).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
})();

