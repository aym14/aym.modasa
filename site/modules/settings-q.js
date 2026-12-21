
/* ============================================================
   PATCH Q — JS ભાગ
   1) વાંચવા/વાપરવાની સુવિધા: સ્વિચ-સેલને પૂરી પહોળાઈમાંથી કાઢી 3જી કોલમ
   2) નવું ખાતું: નામ લખતાં જ “નેક્સ્ટ તૈયાર” પટ્ટી + નીચેની પટ્ટી હાઇલાઇટ
   6) ક્લાઉડ: ચાર સ્વિચને એક જ લાઇનના ખાનામાં ગોઠવો
   ============================================================ */
(function () {
  'use strict';

  /* ---------- 1. વાંચવા અને વાપરવાની સુવિધા ---------- */
  function a11y() {
    var card = document.getElementById('aymAccessibilityCard');
    if (!card) return;
    var chk = card.querySelector('.aym-a11y-check');
    if (chk) {
      chk.classList.remove('ws-wide');
      chk.classList.add('ws-cell');
    }
  }

  /* ---------- 6. ક્લાઉડ: 4 સ્વિચ એક લાઇનમાં ---------- */
  function cloudFour() {
    var pan = document.getElementById('settingsCloud');
    if (!pan) return;
    var stale = [].slice.call(pan.querySelectorAll('.q4'));
    for (var i = 0; i < stale.length; i++) {
      if (!stale[i].querySelector('.field-row')) stale[i].parentNode.removeChild(stale[i]);
    }
    if (pan.querySelector('.q4')) return;
    var rows = [].slice.call(pan.querySelectorAll('.cloud-config .field-row')).filter(function (r) {
      return r.querySelector('.auto-sync-toggle');
    });
    if (rows.length < 2) return;
    var box = document.createElement('div');
    box.className = 'q4';
    rows[0].parentNode.insertBefore(box, rows[0]);
    rows.forEach(function (r) { box.appendChild(r); });
  }

  /* ---------- 2. નવું ખાતું: નામ પછી નેક્સ્ટ ---------- */
  function wiz() {
    var nameEl = document.getElementById('acctName');
    var foot = document.getElementById('wizFoot');
    if (!nameEl || !foot) return;
    var hint = document.getElementById('wizNameHint');

    var chip = document.getElementById('qNextChip');
    if (!chip) {
      chip = document.createElement('div');
      chip.id = 'qNextChip';
      chip.className = 'q-next-chip';
      var anchor = hint || nameEl;
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(chip, anchor.nextSibling);
    }

    function refresh() {
      var nm = (nameEl.value || '').trim();
      var bad = false;
      try { bad = !!(nm && window.wizTaken && window.wizTaken(nm)); } catch (e) { bad = false; }
      var ready = !!nm && !bad;
      chip.classList.toggle('on', ready);
      if (ready) {
        chip.textContent = '✅ “' + nm + '” તૈયાર — નીચેની પટ્ટીમાં “આગળ ➡️” દબાવો (Enter પણ ચાલશે). વિગત પછીના પગલાંમાં ભરાશે.';
      }
      foot.classList.toggle('q-ready', ready);
    }

    if (!nameEl.dataset.qNext) {
      nameEl.dataset.qNext = '1';
      nameEl.addEventListener('input', refresh);
      nameEl.addEventListener('keyup', refresh);
    }
    refresh();
  }

  /* ---------- પ્રોવાઇડર ટૅબ: ફોન પર ટૂંકા નામ ---------- */
  var SHORT = { jsonbin: 'JSONBIN', server: 'SERVER', github: 'GITHUB' };
  function fitTabs() {
    var tabs = document.querySelectorAll('.cloud-provider-tabs > button');
    if (!tabs.length) return;
    var small = window.innerWidth <= 700;
    Array.prototype.forEach.call(tabs, function (b) {
      if (!b.dataset.fullHtml) b.dataset.fullHtml = b.innerHTML;
      var key = b.dataset.provider || '';
      if (small) {
        var short = SHORT[key] || (b.textContent.trim().split(/\s+/)[0] || '');
        if (b.textContent.trim() !== short) b.textContent = short;
      } else if (b.innerHTML !== b.dataset.fullHtml) {
        b.innerHTML = b.dataset.fullHtml;
      }
    });
  }

  function run() {
    fitTabs();
    a11y();
    cloudFour();
    wiz();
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
  window.addEventListener('resize', later);
  try {
    var mq = window.matchMedia('(max-width: 700px)');
    if (mq.addEventListener) mq.addEventListener('change', later);
    else if (mq.addListener) mq.addListener(later);
  } catch (e) {}
  try {
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
  } catch (e) {}
})();

