
/* PATCH N — દરેક સેટિંગ-ફોર્મને 2-કોલમની ટૂંકી જોડીમાં ગોઠવો */
(function () {
  var SKIP = '#settingsPerms, #settingsAudit, table, .report-columns-grid';

  function grid() { var g = document.createElement('div'); g.className = 'ws-grid'; return g; }
  function cell(extra) { var d = document.createElement('div'); d.className = 'ws-cell' + (extra ? ' ' + extra : ''); return d; }

  /* ---------- સ્વિચ બનાવો ---------- */
  function switches(root) {
    var boxes = root.querySelectorAll('input[type="checkbox"]');
    for (var i = 0; i < boxes.length; i++) {
      var b = boxes[i];
      if (b.classList.contains('ws-sw') || b.dataset.wsSkip === '1') continue;
      if (b.closest(SKIP)) { b.dataset.wsSkip = '1'; continue; }
      b.classList.add('ws-sw');
    }
  }

  /* ---------- પ્રોફાઇલ / લોગો / અપડેટ: form-group વાળા વિભાગ ---------- */
  function formGroups(panelId) {
    var pan = document.getElementById(panelId);
    if (!pan || pan.dataset.wsGrid) return;
    var scroll = pan.querySelector('.settings-panel-scroll') || pan;
    var fgs = [].slice.call(scroll.children).filter(function (n) {
      return n.classList && n.classList.contains('form-group');
    });
    if (!fgs.length) return;
    var g = grid();
    scroll.insertBefore(g, fgs[0]);
    fgs.forEach(function (fg) {
      var wide = !!fg.querySelector('textarea');
      fg.classList.add('ws-cell');
      if (wide) fg.classList.add('ws-wide');
      g.appendChild(fg);
    });
    pan.dataset.wsGrid = '1';
  }

  /* ---------- વાંચવા અને વાપરવાની સુવિધા ---------- */
  function appearance() {
    var card = document.getElementById('aymAccessibilityCard');
    if (!card || card.dataset.wsGrid) return;
    var row = card.querySelector('.aym-a11y-row');
    if (!row) return;
    row.classList.add('ws-grid');
    var fields = [].slice.call(row.children);
    fields.forEach(function (f) {
      f.classList.add('ws-cell');
      if (f.classList.contains('aym-a11y-check')) f.classList.add('ws-wide');
      /* સમજૂતી ખાનાની નીચે ખસેડો */
      var note = f.querySelector('.ws-line-note');
      if (note) f.appendChild(note);
    });
    card.dataset.wsGrid = '1';
  }

  /* ---------- પ્રિન્ટ અને લેટરહેડ ---------- */
  function print() {
    var card = document.getElementById('printSettingsCard');
    if (!card || card.dataset.wsGrid) return;
    var kids = [].slice.call(card.children);
    var g = grid();
    var anchor = card.querySelector('p') || card.querySelector('h3');
    if (!anchor) return;
    anchor.insertAdjacentElement('afterend', g);
    var i = 0;
    while (i < kids.length) {
      var n = kids[i];
      if (n === g || n.tagName === 'H3' || n.tagName === 'P' || n.classList.contains('modal-actions')) { i++; continue; }
      if (n.tagName === 'LABEL' && n.classList.contains('display-motion-label')) {
        var c0 = cell(); c0.appendChild(n); g.appendChild(c0); i++; continue;
      }
      if (n.tagName === 'LABEL') {
        var nxt = kids[i + 1];
        if (nxt && /^(INPUT|SELECT|TEXTAREA)$/.test(nxt.tagName)) {
          var c = cell();
          if (nxt.tagName === 'TEXTAREA' || nxt.id === 'pcsOrgAddress') c.classList.add('ws-wide');
          c.appendChild(n); c.appendChild(nxt); g.appendChild(c); i += 2; continue;
        }
      }
      var cw = cell('ws-wide'); cw.appendChild(n); g.appendChild(cw); i++;
    }
    card.dataset.wsGrid = '1';
  }

  /* ---------- ક્લાઉડ ---------- */
  function cloud() {
    var pan = document.getElementById('settingsCloud');
    if (!pan || pan.dataset.wsGrid) return;
    var rows = [].slice.call(pan.querySelectorAll('.cloud-config .field-row'))
      .filter(function (r) { return !r.closest('.q4'); });
    if (!rows.length) return;
    var g = grid();
    rows[0].parentNode.insertBefore(g, rows[0]);
    rows.forEach(function (r) {
      r.classList.add('ws-cell');
      if (r.querySelector('.auto-sync-toggle')) r.classList.add('ws-wide');
      g.appendChild(r);
    });
    pan.dataset.wsGrid = '1';
  }

  /* ---------- લોગો ---------- */
  function logo() {
    var pan = document.getElementById('settingsLogo');
    if (!pan || pan.dataset.wsGrid) return;
    var scroll = pan.querySelector('.settings-panel-scroll') || pan;
    var fg = scroll.querySelector('.form-group');
    if (!fg) return;
    var g = grid();
    fg.parentNode.insertBefore(g, fg);
    var prev = scroll.querySelector('.logo-preview-container');
    if (prev) { var c = cell('ws-wide'); c.appendChild(prev); g.appendChild(c); }
    var c2 = cell('ws-wide'); c2.appendChild(fg); g.appendChild(c2);
    pan.dataset.wsGrid = '1';
  }

  /* ---------- પાસવર્ડ + કન્ફર્મ પાસવર્ડ ચેક ---------- */
  function hookConfirm() {
    var orig = window.saveProfile;
    if (typeof orig !== 'function' || orig.__wsConfirm) return;
    var w = function () {
      var pw = document.getElementById('settingsProfileNewPassword');
      var cf = document.getElementById('settingsProfilePasswordConfirm');
      if (pw && cf && pw.value) {
        if (pw.value !== cf.value) {
          try { showToast('⚠️ પાસવર્ડ બંને જગ્યાએ સરખો લખો'); } catch (e) {}
          cf.focus();
          return;
        }
      }
      return orig.apply(this, arguments);
    };
    w.__wsConfirm = 1;
    window.saveProfile = w;
  }

  function run() {
    var modal = document.getElementById('settingsModal');
    if (!modal) return;
    switches(modal);
    formGroups('settingsProfile');
    formGroups('settingsUpdate');
    appearance();
    print();
    cloud();
    logo();
    hookConfirm();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();

  var t = null;
  function later() { clearTimeout(t); t = setTimeout(run, 120); }
  document.addEventListener('click', later, true);
  document.addEventListener('change', later, true);
  try { new MutationObserver(later).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
})();

