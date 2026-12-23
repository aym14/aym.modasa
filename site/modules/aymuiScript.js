
/* =====================================================================
   AYM UI v1 — ક્લાઉડ સિંકના ચાર સ્વિચ એક લાઇનમાં
   ---------------------------------------------------------------------
 એપમાં “ઓટો સિંક / દરરોજ બેકઅપ / તરત સિંક / ઓટો SMS” ચાર .field-row છે.
 તેઓ જે ગ્રિડમાં બેઠા છે એને અમે ઓળખીને (ફક્ત એ જ ગ્રિડને) class આપીએ છીએ —
 બીજા કોઈ વિભાગને અસર થતી નથી.
   ===================================================================== */
(function () {
  'use strict';
  if (window.AYMUI) return;

  var IDS = ['cloudAutoSync', 'autoBackupEnabled', 'cloudRealtime', 'autoSMSOnEntry'];

  function rows() {
    var out = [];
    for (var i = 0; i < IDS.length; i++) {
      var el = document.getElementById(IDS[i]);
      if (!el) return null;
      var row = el.closest ? el.closest('.field-row') : null;
      if (!row) return null;
      out.push(row);
    }
    return out;
  }

  function mark() {
    var r = rows();
    if (!r) return;
    var parent = r[0].parentNode;
    if (!parent) return;
    /* ચારેય એક જ માતૃ-એલિમેન્ટમાં જ હોય તો જ */
    for (var i = 1; i < r.length; i++) if (r[i].parentNode !== parent) return;
    /* એ ગ્રિડમાં બીજું કંઈ ન હોય તો જ — નહીં તો બીજા કોષ બગડે */
    if (parent.children.length !== 4) { parent.classList.remove('aymui-syncgrid'); return; }
    if (!parent.classList.contains('aymui-syncgrid')) parent.classList.add('aymui-syncgrid');
  }

  window.AYMUI = { version: '1.0', syncRow: mark };

  mark();
  window.addEventListener('load', function () { mark(); setTimeout(mark, 600); });
  [150, 500, 1200, 2500, 5000].forEach(function (ms) { setTimeout(function () { try { mark(); } catch (e) {} }, ms); });
  /* સેટિંગ ખૂલે/બદલાય ત્યારે પણ ગોઠવો */
  setInterval(function () { try { mark(); } catch (e) {} }, 1500);
})();

