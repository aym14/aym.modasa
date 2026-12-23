
/* ============================================================
   PATCH S — Category/નામનું ખાનું મીડિયમ + એ જ લાઇનમાં બાજુમાં બટન
   ============================================================ */
(function () {
  'use strict';

  function build() {
    var nameEl = document.getElementById('acctName');
    if (!nameEl) return;
    var fld = nameEl.closest ? nameEl.closest('.wiz-fld') : nameEl.parentNode;
    if (!fld) return;

    /* ---- એક જ લાઇનનો ખાનો: [ નામનું ખાનું (મીડિયમ) ] [ આગળ ➡️ ] ---- */
    var row = fld.querySelector('.q-name-row');
    if (!row) {
      row = document.createElement('div');
      row.className = 'q-name-row';
      nameEl.parentNode.insertBefore(row, nameEl);
      row.appendChild(nameEl);
    }

    var btn = document.getElementById('qInlineNext');
    if (btn && btn.parentNode !== row) row.appendChild(btn);
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'qInlineNext';
      btn.className = 'q-inline-next';
      btn.innerHTML = 'આગળ <i class="fas fa-arrow-right" aria-hidden="true"></i>';
      btn.setAttribute('aria-label', 'આગળનું પગલું');
      btn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        try { window.aymWizNext(); } catch (e) {}
      });
      row.appendChild(btn);
    }

    function refresh() {
      var nm = (nameEl.value || '').trim();
      var taken = false;
      try { taken = !!(nm && window.wizTaken && window.wizTaken(nm)); } catch (e) { taken = false; }
      btn.classList.toggle('on', !!nm && !taken);
    }

    if (!nameEl.dataset.qRow) {
      nameEl.dataset.qRow = '1';
      nameEl.addEventListener('input', refresh);
      nameEl.addEventListener('keyup', refresh);
    }
    refresh();

    var chip = document.getElementById('qNextChip');
    if (chip) chip.classList.remove('on');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();

  var t = null;
  function later() {
    if (t) return;
    t = setTimeout(function () { t = null; build(); }, 120);
  }
  document.addEventListener('click', later, true);
  document.addEventListener('input', later, true);
  try { new MutationObserver(later).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
})();

