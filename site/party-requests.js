/* Secure Party request form and Admin request inbox. Data access is enforced by Supabase RLS/RPC. */
(function () {
  'use strict';
  var buttonId = 'aymPartyRequestButton', modalId = 'aymPartyRequestModal';
  function esc(value) { return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) { return ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[c]; }); }
  function addStyle() {
    if (document.getElementById('aymPartyRequestStyle')) return;
    var style = document.createElement('style'); style.id = 'aymPartyRequestStyle';
    style.textContent = '.aympr-chat-request{display:inline-flex;align-items:center;gap:6px;margin-left:auto;border:1px solid #CBD8D1;background:#F2F7F4;color:#0A5C53;border-radius:999px;padding:7px 12px;font:inherit;font-size:.72rem;font-weight:800;cursor:pointer;white-space:nowrap}.aympr-chat-request:hover{background:#E3F2EE}@media (max-width:520px){.aympr-chat-request span{display:none}.aympr-chat-request{padding:8px 10px}}#'+modalId+'{position:fixed;inset:0;z-index:10020;background:#10201f99;display:grid;place-items:center;padding:16px;font:15px system-ui,sans-serif;color:#24332f}#'+modalId+' .aympr-card{width:min(680px,100%);max-height:90vh;overflow:auto;background:#f7faf8;border-radius:18px;padding:20px;box-shadow:0 14px 50px #0004}#'+modalId+' h2{margin:0 0 14px;font-size:1.25rem}#'+modalId+' label{display:block;font-weight:700;margin:12px 0 5px}#'+modalId+' input,#'+modalId+' textarea,#'+modalId+' select{box-sizing:border-box;width:100%;padding:11px;border:1px solid #cbd8d1;border-radius:10px;background:white;font:inherit}#'+modalId+' textarea{min-height:125px;resize:vertical}#'+modalId+' .aympr-actions{display:flex;gap:9px;justify-content:flex-end;margin-top:16px;flex-wrap:wrap}#'+modalId+' .aympr-actions button,#'+modalId+' .aympr-card-item button{border:0;border-radius:10px;padding:10px 14px;font-weight:750;cursor:pointer;background:#087f70;color:#fff}#'+modalId+' button.aympr-secondary{background:#e7eeea;color:#263b34}#'+modalId+' .aympr-error{color:#a33131;min-height:1.3em;margin-top:8px}#'+modalId+' .aympr-card-item{background:#fff;border:1px solid #dde7e1;border-radius:12px;padding:13px;margin:10px 0;overflow-wrap:anywhere}#'+modalId+' .aympr-meta{color:#5b6b64;font-size:.84rem;margin:5px 0}#'+modalId+' .aympr-feedback-success{color:#087f70}#'+modalId+' .aympr-forms-state-ok{color:#0a5c53}#'+modalId+' .aympr-forms-state-error,#'+modalId+' .aympr-warning-text{color:#a33131}#'+modalId+' .aympr-applied{color:#087f70}#'+modalId+' .aympr-approved-pending{color:#b26a00}#'+modalId+' .aympr-message{white-space:pre-wrap;line-height:1.5;margin:8px 0}#'+modalId+' .aympr-actions-start{justify-content:flex-start}#'+modalId+' .aympr-admin-note{background:#e8f6f3;padding:8px 10px;border-radius:8px;color:#0b5d51}#'+modalId+' .aympr-push-controls{display:flex;flex-wrap:wrap;gap:14px;align-items:center;margin-top:8px}#'+modalId+' .aympr-push-control{display:flex;align-items:center;gap:6px;cursor:pointer}#'+modalId+' .aympr-filter-toggle{display:inline-flex;align-items:center;gap:5px}#'+modalId+' .aympr-push-toggle{display:inline-flex;align-items:center;gap:6px;cursor:pointer}';
    document.head.appendChild(style);
  }
  function closeModal() { var old = document.getElementById(modalId); if (old) old.remove(); window.__aymprOpenScreen = null; }
  function shell(title) {
    closeModal(); addStyle();
    var wrap = document.createElement('div'); wrap.id = modalId; wrap.setAttribute('role','dialog'); wrap.setAttribute('aria-modal','true');
    wrap.innerHTML = '<section class="aympr-card"><h2>'+esc(title)+'</h2><div class="aympr-content"></div><div class="aympr-actions"><button type="button" class="aympr-secondary" data-close>બંધ કરો</button></div></section>';
    wrap.addEventListener('click', function (e) { if (e.target === wrap || e.target.closest('[data-close]')) closeModal(); });
    document.body.appendChild(wrap); return wrap;
  }
  /* The Party half of the phone notice lives on this card, because this is the screen the notice
     is about. Two boxes, and both only move a preference: the permission belongs to the browser,
     the subscription to the service worker, and whom a submission wakes is decided by the
     database (aym_push_recipients) - never here. Same words as the Admin settings row, because
     it is the same switch seen from the other side. */
  function pushKit() {
    return (window.aymPushNotify && typeof window.aymPushNotify.status === 'function') ? window.aymPushNotify : null;
  }
  function partyPushState(wrap, text) {
    var el = wrap.querySelector('#aymprPushState');
    if (el) el.textContent = text;
  }
  async function paintPartyNotifySwitch(wrap) {
    var box = wrap.querySelector('#aymprPushOn'), ledger = wrap.querySelector('#aymprPushLedger'), kit = pushKit();
    if (!box) return;
    if (!kit || !kit.supports()) {
      box.disabled = true; if (ledger) ledger.disabled = true;
      partyPushState(wrap, !kit ? 'તૈયાર નથી' : 'આ બ્રાઉઝરમાં આધાર નથી');
      return;
    }
    var st = null;
    try { st = await kit.status(); } catch (e) {}
    if (!st) { partyPushState(wrap, 'તપાસી શકાયું નથી'); return; }
    box.disabled = !st.supported;
    box.checked = !!(st.on && st.subscribed);
    if (ledger) { ledger.disabled = !(st.on && st.subscribed); ledger.checked = !!st.ledger; }
    if (!st.supported) partyPushState(wrap, 'આ બ્રાઉઝરમાં આધાર નથી');
    else if (st.permission === 'denied') partyPushState(wrap, 'બ્રાઉઝરે પરવાનગી અટકાવી છે');
    else if (st.on && st.subscribed) partyPushState(wrap, 'ચાલુ · ' + (Number(st.devices) || 1) + ' ડિવાઇસ');
    else partyPushState(wrap, 'બંધ');
  }
  function mountPartyNotifySwitch(wrap) {
    var actions = wrap.querySelector('.aympr-actions');
    if (!actions || actions.querySelector('#aymprPushOn')) return;
    actions.insertAdjacentHTML('afterend',
      '<div class="aympr-meta aympr-push-controls">' +
      '<label class="aympr-push-control"><input type="checkbox" id="aymprPushOn"> ફોન સૂચના <span id="aymprPushState">…</span></label>' +
      '<label class="aympr-push-control"><input type="checkbox" id="aymprPushLedger"> બીજા ડિવાઇસ પરથી હિસાબ બદલાય ત્યારે</label></div>');
    var box = wrap.querySelector('#aymprPushOn'), ledger = wrap.querySelector('#aymprPushLedger');
    box.onchange = async function () {
      var kit = pushKit();
      if (!kit) return;
      if (box.checked) {
        box.disabled = true; partyPushState(wrap, 'પરવાનગી માંગવામાં આવે છે…');
        var res = null;
        try { res = await kit.enable(); } catch (e) { res = { error: 'unreachable' }; }
        box.disabled = false;
        if (res && res.error) {
          box.checked = false;
          partyPushState(wrap, res.error === 'denied' ? 'પરવાનગી આપવી પડશે' : res.error === 'realtime-off' ? 'પહેલાં તરત સિંક ચાલુ કરો' : 'ચાલુ થઈ શક્યું નથી');
          return;
        }
        if (typeof window.showToast === 'function') window.showToast('🔔 ફોન સૂચના ચાલુ');
      } else {
        try { await kit.disable(); } catch (e) {}
        if (typeof window.showToast === 'function') window.showToast('🔕 ફોન સૂચના બંધ');
      }
      paintPartyNotifySwitch(wrap);
    };
    if (ledger) ledger.onchange = async function () {
      var kit = pushKit();
      if (!kit) return;
      try { await kit.setFlags({ ledger: !!ledger.checked }); } catch (e) {}
      paintPartyNotifySwitch(wrap);
    };
    paintPartyNotifySwitch(wrap);
  }

  /* a form that is still on the phone is shown as exactly that — not as a
     failed one, and not hidden behind a "nothing here yet" */
  function renderQueuedCards(content) {
    var list = queueRead();
    if (!list.length) return 0;
    list.forEach(function (entry) {
      var card = document.createElement('article');
      card.className = 'aympr-card-item aympr-queued';
      var kind = entry.kind === 'loan_application' ? '💰 લોન અરજી' : '🔁 જામીનદાર ફેરફાર';
      card.innerHTML = '<strong>' + esc(kind) + ' — હજુ મોકલાયેલી નથી</strong>' +
        '<div class="aympr-meta">' + esc(new Date(entry.at).toLocaleString('gu-IN')) +
        ' · ઇન્ટરનેટ આવતાં જાતે મોકલાશે</div>' +
        '<div class="aympr-actions"><button type="button" data-q-send>📤 હવે મોકલો</button>' +
        '<button type="button" data-q-drop>🗑️ કાઢી નાખો</button></div>';
      card.querySelector('[data-q-send]').onclick = function () {
        var self = this;
        self.disabled = true;
        self.textContent = 'મોકલાઈ રહ્યું છે…';
        queueFlush().then(function (count) {
          if (typeof window.showToast === 'function') {
            window.showToast(count ? '✅ મોકલાઈ' : '📴 હજી ઇન્ટરનેટ નથી — અરજી ફોનમાં જ સેવ છે');
          }
          try { showPartyMyStatus(); } catch (_) {}
        });
      };
      card.querySelector('[data-q-drop]').onclick = function () {
        queueDrop(entry.id);
        if (typeof window.showToast === 'function') window.showToast('🗑️ ફોનમાંથી કાઢી નાખી');
        try { showPartyMyStatus(); } catch (_) {}
      };
      content.appendChild(card);
    });
    return list.length;
  }

  async function showPartyMyStatus() {
    var wrap = shell('મારી મોકલેલી અરજીઓ અને સ્થિતિ'), content = wrap.querySelector('.aympr-content');
    window.__aymprOpenScreen = showPartyMyStatus;   /* an Admin's answer lands in it as it happens */
    content.textContent = 'ક્લાઉડ પરથી લેટેસ્ટ સ્થિતિ લવાય છે…';
    wrap.querySelector('.aympr-actions').insertAdjacentHTML('afterbegin', '<button type="button" class="aympr-secondary" id="aymprNewReqBtn">✉️ નવી વિનંતી મોકલો</button><button type="button" id="aymprRefreshLive">🔄 તાજું કરો</button>');
    wrap.querySelector('#aymprNewReqBtn').onclick = showPartyForm;
    mountPartyNotifySwitch(wrap);
    wrap.querySelector('#aymprRefreshLive').onclick = async function () {
      this.disabled = true;
      try {
        if (window.AYMPartyCloud && window.AYMPartyCloud.syncLive) await window.AYMPartyCloud.syncLive(true, false);
      } catch (_) {}
      showPartyMyStatus();
    };
    try {
      var forms = window.AYMPO.listMyPartyForms ? await window.AYMPO.listMyPartyForms() : [];
      var reqs = window.AYMPO.listMyPartyRequests ? await window.AYMPO.listMyPartyRequests() : [];
      /* one extra call for the whole trail; if it is not there yet the
         three-step strip still answers "where has it reached" */
      var trail = {};
      try {
        var events = window.AYMPO.myFormTrail ? await window.AYMPO.myFormTrail() : [];
        (events || []).forEach(function (e) { if (e && e.form_id) (trail[e.form_id] = trail[e.form_id] || []).push(e); });
      } catch (_) { trail = {}; }
      content.replaceChildren();
      var waiting = renderQueuedCards(content);
      if (!forms.length && !reqs.length && !waiting) {
        content.innerHTML = '<p>તમે હજુ સુધી કોઈ ઓનલાઇન અરજી કે વિનંતી મોકલી નથી. નવી વિનંતી મોકલવા નીચે “✉️ નવી વિનંતી મોકલો” દબાવો.</p>';
        return;
      }
      var fStatus = { pending: '⏳ નવી (બાકી)', reviewing: '🔍 તપાસમાં', approved: '✅ મંજૂર', rejected: '❌ નામંજૂર', withdrawn: '↩️ પાછી ખેંચેલી' };
      var rStatus = { new: '⏳ નવી (બાકી)', reviewing: '🔍 તપાસમાં', resolved: '✅ પૂર્ણ' };
      forms.forEach(function (f) {
        var d = f.payload || {}, isLoan = f.form_type === 'loan_application';
        var card = document.createElement('article'); card.className = 'aympr-card-item';
        /* the number the Party reads to the Admin on the phone, and the date by
           which the decision is expected */
        var numberLine = f.form_number ? '<div class="aympr-meta">અરજી નંબર: <b>' + esc(f.form_number) + '</b></div>' : '';
        var dueLine = (f.status === 'pending' || f.status === 'reviewing') && f.due_at
          ? '<div class="aympr-meta">અપેક્ષિત નિર્ણય: ' + esc(new Date(f.due_at).toLocaleDateString('gu-IN')) + '</div>' : '';
        var appliedLine = f.applied_at
          ? '<div class="aympr-meta aympr-applied"><b>✅ લેજરમાં નાખવામાં આવી</b> · ' + esc(new Date(f.applied_at).toLocaleDateString('gu-IN')) + '</div>'
          : (f.status === 'approved' ? '<div class="aympr-meta aympr-approved-pending"><b>⏳ ' + (isLoan ? 'એડમિન લેજરમાં નાખે એટલે હપ્તા દેખાશે' : 'જામીન ફેરફાર લેજરમાં લાગુ થવાની ખાતરી બાકી છે') + '</b></div>' : '');
        var cardActions = '';
        if (f.status === 'pending' || f.status === 'reviewing') cardActions += '<button type="button" class="aympr-secondary" data-withdraw>↩️ અરજી પાછી ખેંચો</button>';
        if (f.status === 'rejected') cardActions += '<button type="button" data-resubmit>✏️ સુધારીને ફરી મોકલો</button>';
        card.innerHTML = '<strong>' + esc(isLoan ? '💰 લોન અરજી' : '🔁 જામીનદાર ફેરફાર') + ' — ' + esc(fStatus[f.status] || f.status) + '</strong>' +
          '<div class="aympr-meta">તારીખ: ' + esc(new Date(f.created_at).toLocaleString('gu-IN')) + ' · અપડેટ: ' + esc(new Date(f.updated_at || f.created_at).toLocaleString('gu-IN')) + '</div>' +
          numberLine + dueLine + appliedLine +
          '<div class="aympr-message">' + esc(isLoan ? ('રકમ: ₹ ' + Number(d.amount || 0).toLocaleString('en-IN') + ' · હેતુ: ' + (d.purpose || '')) : ('લોન: ' + (d.loan_reference || '') + ' · નવા જામીનદાર: ' + (d.new_guarantor || ''))) + '</div>' +
          /* who decided: the Admin or the member he authorised — the trigger puts
             the name on the row, so the Party reads a fact, not a claim */
          (f.reviewed_at ? '<div class="aympr-meta">નિર્ણય: ' + esc(fStatus[f.status] || f.status) +
            (f.reviewed_by_name ? ' — ' + esc(f.reviewed_by_name) : '') +
            ' · ' + esc(new Date(f.reviewed_at).toLocaleString('gu-IN')) + '</div>' : '') +
          (f.admin_note ? '<div class="aympr-message aympr-admin-note"><b>નિર્ણયની નોંધ:</b> ' + esc(f.admin_note) + '</div>' : '') +
          (trail[f.id] && trail[f.id].length ? trackHtml(f, trail[f.id]) : trackHtml(f)) +
          (cardActions ? '<div class="aympr-actions aympr-actions-start">' + cardActions + '</div>' : '');
        content.appendChild(card);
        /* a decision not yet taken belongs to the Party: he may take it back, or
           send a corrected one after a refusal, without calling the Admin */
        var withdrawBtn = card.querySelector('[data-withdraw]');
        if (withdrawBtn) withdrawBtn.onclick = async function () {
          if (typeof window.confirm === 'function' && !window.confirm('આ અરજી પાછી ખેંચવી છે? પછી એના પર નિર્ણય થશે નહીં.')) return;
          withdrawBtn.disabled = true; withdrawBtn.textContent = 'પાછી ખેંચાઈ રહી છે…';
          try { await window.AYMPO.withdrawPartyForm(f.id); showPartyMyStatus(); }
          catch (e) {
            withdrawBtn.disabled = false; withdrawBtn.textContent = '↩️ અરજી પાછી ખેંચો';
            if (typeof window.showToast === 'function') window.showToast(e.message || 'અરજી પાછી ખેંચી શકાઈ નથી.');
          }
        };
        var resubmitBtn = card.querySelector('[data-resubmit]');
        if (resubmitBtn) resubmitBtn.onclick = function () { showApplicationForm(f.form_type, d); };
      });
      reqs.forEach(function (r) {
        var card = document.createElement('article'); card.className = 'aympr-card-item';
        card.innerHTML = '<strong>✉️ ' + esc(r.subject) + ' — ' + esc(rStatus[r.status] || r.status) + '</strong>' +
          '<div class="aympr-meta">તારીખ: ' + esc(new Date(r.created_at).toLocaleString('gu-IN')) + ' · અપડેટ: ' + esc(new Date(r.updated_at || r.created_at).toLocaleString('gu-IN')) + '</div>' +
          '<div class="aympr-message">' + esc(r.message) + '</div>';
        content.appendChild(card);
      });
    } catch (e) {
      content.textContent = e.message || 'અરજીઓની સ્થિતિ લાવી શકાઈ નથી.';
    }
  }

  async function showPartyForm() {
    var wrap = shell('એડમિનને વિનંતી મોકલો'), content = wrap.querySelector('.aympr-content');
    content.innerHTML = '<p>આ ફોર્મ એડમિનને તરત મોકલાશે. તમારી અગાઉ મોકલેલી અરજીઓની સ્થિતિ જોવા નીચે “📋 મારી અરજીઓની સ્થિતિ” દબાવો.</p><label for="aymprSubject">વિષય</label><input id="aymprSubject" maxlength="120" required placeholder="જેમ કે: હિસાબ અંગે પૂછપરછ"><label for="aymprMessage">વિગતો</label><textarea id="aymprMessage" maxlength="4000" required placeholder="તમારી વિનંતી લખો"></textarea><div class="aympr-error" aria-live="polite"></div>';
    wrap.querySelector('.aympr-actions').insertAdjacentHTML('afterbegin','<button type="button" class="aympr-secondary" id="aymprMyStatusBtn">📋 મારી અરજીઓની સ્થિતિ</button><button type="button" id="aymprSend">મોકલો</button>');
    wrap.querySelector('#aymprMyStatusBtn').onclick = showPartyMyStatus;
    wrap.querySelector('#aymprSend').onclick = async function () {
      var subject = wrap.querySelector('#aymprSubject').value.trim(), message = wrap.querySelector('#aymprMessage').value.trim(), error = wrap.querySelector('.aympr-error'), send = this;
      error.textContent = '';
      if (subject.length < 2 || message.length < 2) { error.textContent = 'વિષય અને વિગતો લખો.'; return; }
      send.disabled = true; send.textContent = 'મોકલાઈ રહ્યું છે…';
      try { await window.AYMPO.submitPartyRequest(subject,message); closeModal(); if (typeof window.showToast==='function') window.showToast('✅ તમારી વિનંતી એડમિનને મોકલાઈ.'); }
      catch (e) { error.textContent = e.message || 'વિનંતી મોકલી શકાઈ નથી.'; send.disabled = false; send.textContent = 'મોકલો'; }
    };
  }
  function field(id,label,placeholder,type,optional){return '<label for="'+id+'">'+label+'</label><input id="'+id+'" type="'+(type||'text')+'" maxlength="240" '+(optional?'':'required ')+'placeholder="'+esc(placeholder||'')+'">';}
  async function showApplicationForm(type, previous) {
    var isLoan=type==='loan_application', title=isLoan?'ઓનલાઇન લોન અરજી':'જામીનદાર ફેરફારની અરજી';
    var wrap=shell(title),content=wrap.querySelector('.aympr-content'), fields=isLoan
      ? field('aymfAmount','લોનની માંગેલી રકમ (₹)','ઉદાહરણ: 50000','number')+field('aymfPurpose','લોનનો હેતુ','લોન શા માટે જોઈએ છે?')+field('aymfAddress','સરનામું','તમારું હાલનું સરનામું')+field('aymfMobile','મોબાઇલ નંબર','10 અંકનો નંબર','tel')+field('aymfGuarantor1','જામીનદાર 1નું નામ','પૂર્ણ નામ')+field('aymfGuarantor2','જામીનદાર 2નું નામ (વૈકલ્પિક)','પૂર્ણ નામ','text',true)
      : field('aymfLoanRef','લોન/ખાતા નંબર અથવા ઓળખ','ઉદાહરણ: લોન નંબર')+field('aymfOldGuarantor','હાલના જામીનદારનું નામ','પૂર્ણ નામ')+field('aymfNewGuarantor','નવા જામીનદારનું નામ','પૂર્ણ નામ')+field('aymfNewMobile','નવા જામીનદારનો મોબાઇલ','10 અંકનો નંબર','tel')+field('aymfNewAddress','નવા જામીનદારનું સરનામું','હાલનું સરનામું')+field('aymfReason','બદલવાનું કારણ','કારણ લખો');
    content.innerHTML='<p>'+(previous?'તમારી અગાઉની અરજીની વિગતો ભરેલી છે — જે બદલવું હોય તે સુધારીને ફરી મોકલો.':'આ અરજી સુરક્ષિત રીતે એડમિનને મોકલાશે. એડમિનની મંજૂરી પછી જ ફેરફાર અમલમાં આવશે.')+'</p>'+fields+'<label for="aymfNote">વધારાની નોંધ (વૈકલ્પિક)</label><textarea id="aymfNote" maxlength="2000" placeholder="જરૂરી વધારાની માહિતી"></textarea><div class="aympr-error" aria-live="polite"></div>';
    if (previous) {
      var setv=function(id,value){var el=wrap.querySelector('#'+id);if(el&&value!==undefined&&value!==null&&value!=='')el.value=value;};
      if(isLoan){
        setv('aymfAmount',previous.amount);setv('aymfPurpose',previous.purpose);setv('aymfAddress',previous.address);
        setv('aymfMobile',previous.mobile);setv('aymfGuarantor1',(previous.guarantors||[])[0]);setv('aymfGuarantor2',(previous.guarantors||[])[1]);
      }else{
        setv('aymfLoanRef',previous.loan_reference);setv('aymfOldGuarantor',previous.old_guarantor);
        setv('aymfNewGuarantor',previous.new_guarantor);setv('aymfNewMobile',previous.new_guarantor_mobile);
        setv('aymfNewAddress',previous.new_guarantor_address);setv('aymfReason',previous.reason);
      }
      setv('aymfNote',previous.note);
    }
    wrap.querySelector('.aympr-actions').insertAdjacentHTML('afterbegin','<button type="button" id="aymfSend">અરજી મોકલો</button>');
    wrap.querySelector('#aymfSend').onclick=async function(){
      var send=this,error=wrap.querySelector('.aympr-error');error.textContent='';
      var val=function(id){var el=wrap.querySelector('#'+id);return el?el.value.trim():'';};
      var missing=Array.from(wrap.querySelectorAll('[required]')).find(function(el){return !el.value.trim();});
      if(missing){error.textContent='કૃપા કરીને “'+(missing.previousElementSibling.textContent||'')+'” ભરો.';missing.focus();return;}
      var payload=isLoan?{amount:Number(val('aymfAmount')),purpose:val('aymfPurpose'),address:val('aymfAddress'),mobile:val('aymfMobile'),guarantors:[val('aymfGuarantor1'),val('aymfGuarantor2')].filter(Boolean),note:val('aymfNote')}
        :{loan_reference:val('aymfLoanRef'),old_guarantor:val('aymfOldGuarantor'),new_guarantor:val('aymfNewGuarantor'),new_guarantor_mobile:val('aymfNewMobile'),new_guarantor_address:val('aymfNewAddress'),reason:val('aymfReason'),note:val('aymfNote')};
      if(isLoan&&(!payload.amount||payload.amount<1||payload.amount>100000000)){error.textContent='માન્ય લોન રકમ લખો.';return;}
      if(!isLoan&&payload.old_guarantor.toLowerCase()===payload.new_guarantor.toLowerCase()){error.textContent='નવા જામીનદારનું નામ અલગ લખો.';return;}
      send.disabled=true;send.textContent='મોકલાઈ રહ્યું છે…';
      try{await window.AYMPO.submitPartyForm(type,payload);closeModal();if(typeof window.showToast==='function')window.showToast('✅ અરજી એડમિનને મોકલાઈ.');}
      catch(e){error.textContent=e.message||'અરજી મોકલી શકાઈ નથી.';send.disabled=false;send.textContent='અરજી મોકલો';}
    };
  }
  function showPartyFormMenu(){var wrap=shell('ઓનલાઇન ફોર્મ પસંદ કરો'),content=wrap.querySelector('.aympr-content');content.innerHTML='<p>તમારી અરજી એડમિનની સમીક્ષા માટે મોકલાશે.</p><div class="aympr-actions aympr-actions-start"><button type="button" data-form="loan_application">💰 લોન અરજી</button><button type="button" data-form="guarantor_change">🔁 જામીનદાર ફેરફાર</button></div><div class="aympr-error" aria-live="polite"></div>';content.querySelectorAll('[data-form]').forEach(function(b){b.onclick=function(){showApplicationForm(b.dataset.form);};});}
  // Cloud Party users use their task tiles for secured server-side forms.
  function openCloudTaskForm(type) {
    if (!cloudPartySession()) return false;
    var current = null;
    try { current = typeof window.CS === 'function' ? window.CS() : window.currentSession; } catch (_) {}
    if (!current || current.role !== 'party') return false;
    // Use the same full-screen form editors as Admin. Cloud Party submissions
    // are intercepted below and sent to the reviewed, server-side form inbox.
    if (type === 'loan_application') {
      if (typeof window.sidebarAction === 'function') window.sidebarAction('loanForm');
      /* the tile promises a form, not a list: the editor opens straight away */
      setTimeout(function () {
        try { if (typeof window.startNewLoanForm === 'function') window.startNewLoanForm(); } catch (_) {}
        try { refreshPartyFormActions(); } catch (_) {}
        setTimeout(function () { try { restoreLoanDraft(); } catch (_) {} }, 40);
      }, 120);
    } else if (type === 'guarantor_change') {
      if (typeof window.sidebarAction === 'function') window.sidebarAction('guarantorChange');
      if (typeof window.backToGcList === 'function') window.backToGcList();
    } else return false;
    setTimeout(refreshPartyFormActions, 80);
    return true;
  }
  /* the one line that saves a Party an afternoon: his application is still open,
     so this form would be refused at the end. Said on the form itself, with its
     number, and only when the server really has one. */
  function paintOpenApplicationHint() {
    if (!cloudPartySession() || !window.AYMPO || typeof window.AYMPO.myOpenPartyForm !== 'function') return;
    var anchor = document.getElementById('btnLoanSubmit');
    if (!anchor || document.getElementById('aymprOpenHint')) return;
    Promise.resolve(window.AYMPO.myOpenPartyForm('loan_application')).then(function (open) {
      if (!open) return;
      var btn = document.getElementById('btnLoanSubmit');
      if (!btn || document.getElementById('aymprOpenHint')) return;
      var span = document.createElement('span');
      span.id = 'aymprOpenHint';
      span.className = 'aympr-meta';
      span.classList.add('aympr-open-application-hint');
      span.textContent = 'ℹ️ તમારી અરજી ' + (open.form_number || '') + ' હજી નિર્ણય બાકી છે — નવી અરજી નિર્ણય પછી જ મોકલાશે.';
      btn.insertAdjacentElement('beforebegin', span);
    }).catch(function () {});
  }
  function refreshPartyFormActions() {
    if (!cloudPartySession()) return;
    var draft = document.getElementById('btnLoanSaveDraft');
    var loanSubmit = document.getElementById('btnLoanSubmit');
    if (draft) draft.classList.add('is-hidden');
    if (loanSubmit) loanSubmit.innerHTML = '<i class="fas fa-paper-plane"></i> અરજી એડમિનને મોકલો';
    var gcSave = document.querySelector('#gcEditorView button[data-aym-click="7ba76288"]');
    if (gcSave) gcSave.innerHTML = '<i class="fas fa-paper-plane"></i> અરજી એડમિનને મોકલો';
    /* v1.2.171 — એક જ પ્રકારની અરજી પહેલેથી ખુલ્લી હોય તો નવી સર્વર પર જતી નથી.
       એ વાત ફોર્મ ભરાયા પછી નહીં, ફોર્મ પર જ લખાય છે. */
    try { paintOpenApplicationHint(); } catch (_) {}
    /* Deleting a projection row only confuses a read-only device: the next live
       sync brings it back, so the control is removed rather than faked. */
    var gcDelete = document.getElementById('btnGcDelete');
    if (gcDelete) gcDelete.classList.add('is-hidden');
    try { if (loanEditorOpen()) prepareLoanFormUx(); } catch (_) {}
  }
  /* ==================================================================
     ઓનલાઇન ફોર્મ સરળતા (v1.2.166) — પાર્ટી ફોનમાં ફોર્મ ભરે એ માટે
       ૧. અધૂરું ફોર્મ ફોનમાં જ સેવ થાય, ખોવાય નહીં
       ૨. એડમિનની વિગતો (ફોર્મ નંબર, ફાઇલ ચાર્જ, ચેક, પાસ તારીખ) દેખાય નહીં
       ૩. ચાર પગથિયાંની પટ્ટી — કઈ વિગત પૂરી થઈ એ તરત દેખાય
       ૪. મોકલતાં પહેલાં "ઝલક" — ખાતરી કરીને મોકલો
     ================================================================== */
  var LOAN_DRAFT_KEY = 'aym_party_loan_draft_v1';

  function uxStyle() {
    if (document.getElementById('aymPartyFormUxStyle')) return;
    var style = document.createElement('style');
    style.id = 'aymPartyFormUxStyle';
    style.textContent = [
      '.lf-steps{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 10px}',
      '.lf-step{display:inline-flex;align-items:center;gap:6px;border:1px solid #D6DED9;background:#fff;color:#33463E;border-radius:999px;padding:6px 10px;font:inherit;font-size:.68rem;cursor:pointer}',
      '.lf-step .n{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:50%;background:#EDF1EE;font-size:.62rem;font-weight:700}',
      '.lf-step.is-done{border-color:#9BD3B4;background:#EFFAF3;color:#14603C}',
      '.lf-step.is-done .n{background:#1B7F4B;color:#fff}',
      '.lf-draft-banner{display:flex;flex-wrap:wrap;gap:8px;align-items:center;background:#FFF8E5;border:1px solid #E3C56B;border-radius:10px;padding:8px 10px;margin:0 0 10px;font-size:.68rem;color:#6B4E08;line-height:1.5}',
      '.lf-draft-banner button{margin-left:auto;border:1px solid #E3C56B;background:#fff;border-radius:8px;padding:5px 9px;font:inherit;font-size:.66rem;color:#6B4E08;cursor:pointer}',
      '.lf-problem{outline:2px solid #C2410C !important;outline-offset:1px;border-radius:6px}',
      '#aymprReview{position:fixed;inset:0;z-index:100000;background:rgba(8,20,16,.62);display:flex;align-items:center;justify-content:center;padding:14px}',
      '#aymprReview .rv-card{background:#fff;border-radius:14px;max-width:460px;width:100%;max-height:88vh;overflow:auto;padding:16px 16px 12px;box-shadow:0 18px 50px rgba(0,0,0,.28)}',
      '#aymprReview h2{margin:0 0 4px;font-size:.98rem;color:#0E3B33}',
      '#aymprReview .rv-sub{margin:0 0 10px;font-size:.68rem;color:#5B6B64;line-height:1.6}',
      '#aymprReview dl{margin:0;display:grid;grid-template-columns:auto 1fr;gap:6px 10px;font-size:.72rem}',
      '#aymprReview dt{color:#5B6B64;font-weight:600}',
      '#aymprReview dd{margin:0;color:#12302A;font-weight:700;word-break:break-word}',
      '#aymprReview .rv-note{margin:10px 0 0;font-size:.64rem;color:#7A6A2A;background:#FFF8E5;border:1px solid #E3C56B;border-radius:8px;padding:7px 9px;line-height:1.55}',
      '#aymprReview .rv-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}',
      '#aymprReview .rv-actions button{border-radius:9px;padding:9px 14px;font:inherit;font-size:.74rem;font-weight:700;cursor:pointer;border:1px solid #CBD8D1;background:#fff;color:#33463E}',
      '#aymprReview .rv-actions button[data-send]{background:#0E7569;border-color:#0E7569;color:#fff}',
      /* v1.2.167 — the party's own trail, the waiting queue and the signature pad */
      '.aympr-track{list-style:none;margin:10px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:0}',
      '.aympr-track li{position:relative;flex:1 1 86px;min-width:82px;padding-top:15px;font-size:.62rem;color:#7C8A83;line-height:1.45}',
      '.aympr-track li:before{content:"";position:absolute;top:3px;left:0;width:9px;height:9px;border-radius:50%;background:#D6DED9}',
      '.aympr-track li:after{content:"";position:absolute;top:7px;left:12px;right:3px;height:2px;background:#E3EAE6}',
      '.aympr-track li:last-child:after{display:none}',
      '.aympr-track li.done{color:#14603C;font-weight:700}',
      '.aympr-track li.done:before{background:#1B7F4B}',
      '.aympr-track li.now{color:#0E7569;font-weight:700}',
      '.aympr-track li.now:before{background:#0E7569;box-shadow:0 0 0 3px rgba(14,117,105,.18)}',
      '.aympr-events{list-style:none;margin:8px 0 0;padding:0;border-top:1px dashed #DDE7E1}',
      '.aympr-events li{padding:7px 0;border-bottom:1px dashed #E8EFEB;font-size:.66rem;color:#3E4F48;line-height:1.5}',
      '.aympr-events li:last-child{border-bottom:0}',
      '.aympr-events-when{display:block;color:#7C8A83;font-size:.6rem}',
      '.aympr-events-note{margin-top:3px;color:#0B5D51}',
      '.aympr-card-item.aympr-queued{border:1px solid #E3C56B;background:#FFF8E5}',
      '.aympr-card-item.aympr-queued .aympr-actions{margin-top:8px;display:flex;gap:8px;flex-wrap:wrap}',
      '.aympr-card-item.aympr-queued button{border-radius:8px;border:1px solid #E3C56B;background:#fff;color:#6B4E08;padding:6px 10px;font:inherit;font-size:.66rem;cursor:pointer}',
      '.lf-sign-box .lf-sign-cap{display:block;font-size:.55rem;letter-spacing:.04em;text-transform:uppercase;color:#6B7A73;margin-bottom:2px}',
      '.lf-sign-box .lf-sign-svg{display:block;width:100%;max-width:170px;height:40px;margin:0 auto}',
      '.lf-sign-box .lf-sign-btn{margin-top:2px;border:1px dashed #9BB3A8;background:#fff;border-radius:8px;padding:4px 9px;font:inherit;font-size:.6rem;color:#0E7569;cursor:pointer}',
      '#aymprSignPad{position:fixed;inset:0;z-index:100001;background:rgba(8,20,16,.66);display:flex;align-items:center;justify-content:center;padding:12px}',
      '#aymprSignPad .sp-card{background:#fff;border-radius:14px;width:100%;max-width:420px;padding:14px;box-shadow:0 18px 50px rgba(0,0,0,.3)}',
      '#aymprSignPad h2{margin:0 0 4px;font-size:.94rem;color:#0E3B33}',
      '#aymprSignPad .sp-sub{margin:0 0 8px;font-size:.66rem;color:#5B6B64;line-height:1.55}',
      '#aymprSignPad canvas{display:block;width:100%;height:auto;background:#fff;border:1px solid #C6D5CE;border-radius:10px;touch-action:none}',
      '#aymprSignPad .sp-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:10px;flex-wrap:wrap}',
      '#aymprSignPad .sp-actions button{border-radius:9px;padding:8px 12px;font:inherit;font-size:.7rem;font-weight:700;cursor:pointer;border:1px solid #CBD8D1;background:#fff;color:#33463E}',
      '#aymprSignPad .sp-actions button[data-save]{background:#0E7569;border-color:#0E7569;color:#fff}',
      '#aymprReview .rv-sign-wrap{margin-top:10px;padding:8px 10px;border:1px dashed #C6D5CE;border-radius:9px;text-align:center}',
      '#aymprReview .rv-sign-cap{display:block;font-size:.58rem;letter-spacing:.05em;text-transform:uppercase;color:#6B7A73;margin-bottom:2px}',
      '#aymprReview .rv-sign{display:block;width:100%;max-width:200px;height:48px;margin:0 auto}'
    ].join('');
    document.head.appendChild(style);
  }

  function draftOwner() {
    var session = null;
    try { session = typeof window.CS === 'function' ? window.CS() : window.currentSession; } catch (_) {}
    return String((session && (session.userId || session.id || session.name)) || 'party');
  }
  function loanEditorOpen() {
    var host = document.getElementById('loanFormEditorView');
    return !!(host && !host.classList.contains('is-hidden') && document.getElementById('loanFormPaper'));
  }
  function loanDraftClear() { try { localStorage.removeItem(LOAN_DRAFT_KEY); } catch (_) {} }
  function loanDraftRead() {
    try {
      var raw = localStorage.getItem(LOAN_DRAFT_KEY);
      if (!raw) return null;
      var saved = JSON.parse(raw);
      if (!saved || saved.owner !== draftOwner() || !saved.form) return null;
      return saved;
    } catch (_) { return null; }
  }
  function loanDraftWrite(force) {
    if (!cloudPartySession() || (!force && !loanEditorOpen())) return;
    if (typeof window.collectLoanFormFromUI !== 'function') return;
    try {
      var form = window.collectLoanFormFromUI();
      var copy = JSON.parse(JSON.stringify(form || {}));
      if (copy.photo && String(copy.photo).length > 1400000) delete copy.photo;
      localStorage.setItem(LOAN_DRAFT_KEY, JSON.stringify({ owner: draftOwner(), at: new Date().toISOString(), form: copy }));
      var mark = document.getElementById('lfDraftState');
      if (mark) mark.textContent = 'આપોઆપ સેવ · ' + new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    } catch (_) {}
  }

  function showDraftBanner(saved) {
    var host = document.getElementById('loanFormPaper');
    if (!host || document.getElementById('lfDraftBanner')) return;
    var when = '';
    try { when = saved && saved.at ? new Date(saved.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''; } catch (_) {}
    var bar = document.createElement('div');
    bar.id = 'lfDraftBanner';
    bar.className = 'lf-draft-banner';
    bar.innerHTML = '<b>📝 તમારું અધૂરું ફોર્મ ફોનમાંથી પાછું આવ્યું' + (when ? ' (' + esc(when) + ')' : '') +
      '</b><span id="lfDraftState">જ્યાં છોડ્યું ત્યાંથી ચાલુ છે</span>' +
      '<button type="button" id="lfDraftStartOver">નવેસરથી શરૂ કરો</button>';
    host.insertBefore(bar, host.firstChild);
    var again = document.getElementById('lfDraftStartOver');
    if (again) again.onclick = function () {
      loanDraftClear();
      bar.remove();
      try { if (typeof window.startNewLoanForm === 'function') window.startNewLoanForm(); } catch (_) {}
      setTimeout(function () { prepareLoanFormUx(); paintLoanSteps(); }, 80);
    };
  }

  function restoreLoanDraft() {
    if (!cloudPartySession() || !loanEditorOpen()) return;
    var saved = loanDraftRead();
    if (!saved) return;
    var form = saved.form || {};
    var touched = !!(
      String(form.borrowerName || '').trim() &&
      (String(form.reason || '').trim() ||
        Number(form.planIdx) >= 0 ||
        (form.guarantors || []).some(function (g) { return g && String(g.name || '').trim(); }))
    );
    if (!touched) return;
    try { if (typeof window.loadLoanFormIntoUI === 'function') window.loadLoanFormIntoUI(form); } catch (_) { return; }
    showDraftBanner(saved);
    paintLoanSteps();
  }

  var LOAN_STEPS = [
    { n: '૧', label: 'વિગત', target: '#lfApplicantSection' },
    { n: '૨', label: 'લોન રકમ', target: '.loan-form-plan-selector' },
    { n: '૩', label: 'જામીન', target: '#lfGuarantorsSection' },
    { n: '૪', label: 'શરતો', target: '#lfTermsSection' }
  ];
  function buildLoanSteps() {
    if (document.getElementById('lfPartySteps')) return;
    var paper = document.getElementById('loanFormPaper');
    if (!paper) return;
    var host = paper.querySelector('.loan-form-body') || paper;
    var bar = document.createElement('div');
    bar.id = 'lfPartySteps';
    bar.className = 'lf-steps';
    bar.innerHTML = LOAN_STEPS.map(function (step, index) {
      return '<button type="button" class="lf-step" data-lfstep="' + index + '">' +
        '<span class="n">' + step.n + '</span><span class="t">' + step.label + '</span></button>';
    }).join('');
    host.insertBefore(bar, host.firstChild);
    bar.querySelectorAll('[data-lfstep]').forEach(function (btn) {
      btn.onclick = function () {
        var step = LOAN_STEPS[Number(btn.getAttribute('data-lfstep'))];
        var target = step ? paper.querySelector(step.target) : null;
        if (target && target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      };
    });
  }

  function paintLoanSteps() {
    var bar = document.getElementById('lfPartySteps');
    if (!bar) return;
    var valueOf = function (id) { var el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; };
    var mobile = valueOf('lfBorrowerMobile').replace(/\D/g, '');
    var detailDone = valueOf('lfBorrowerName').length >= 2 && mobile.length >= 10 && valueOf('lfReason').length >= 2;
    var picker = document.getElementById('loanPlanMobileSelect');
    var planDone = !!((picker && picker.value !== '') || document.querySelector('#loanPlansTbody tr.selected'));
    var guarantorNames = Array.prototype.slice.call(document.querySelectorAll('#lfGuarantorSlots input[id$="Name"]'));
    var guarantorsDone = guarantorNames.length > 0 && guarantorNames.every(function (el) { return String(el.value || '').trim().length >= 2; });
    var terms = document.getElementById('lfTermsAccept');
    var done = [detailDone, planDone, guarantorsDone, !!(terms && terms.checked)];
    bar.querySelectorAll('[data-lfstep]').forEach(function (btn, index) {
      var isDone = !!done[index];
      btn.classList.toggle('is-done', isDone);
      var mark = btn.querySelector('.n');
      if (mark) mark.textContent = isDone ? '✓' : LOAN_STEPS[index].n;
    });
  }

  /* The same paper form is the Admin's; the Party-facing extras must disappear the
     moment this device is used by an Admin again, so visibility follows the role. */
  function syncLoanUxRole() {
    var party = cloudPartySession();
    var details = document.getElementById('lfApplicationDetailsSection');
    if (details) details.classList.toggle('is-hidden', party);
    var bar = document.getElementById('lfPartySteps');
    if (bar) bar.classList.toggle('is-hidden', !party);
    var banner = document.getElementById('lfDraftBanner');
    if (banner && !party) banner.remove();
  }
  function prepareLoanFormUx() {
    uxStyle();
    syncLoanUxRole();
    if (cloudPartySession()) {
      buildLoanSteps();
      paintLoanSteps();
      wireLoanDraftAutosave();
      paintSignatureBox();
      applyGuarantorDirectory();
      if (!directoryFresh()) loadPartyDirectory().then(function () { applyGuarantorDirectory(); }).catch(function () {});
    }
  }

  function wireLoanDraftAutosave() {
    if (window.__aymLoanDraftWired) return;
    window.__aymLoanDraftWired = true;
    /* the role can change on the same phone; the Party extras follow it */
    setInterval(function () { if (loanEditorOpen()) { try { syncLoanUxRole(); } catch (_) {} } }, 1500);
    var timer = null;
    var queue = function () {
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () { timer = null; loanDraftWrite(); paintLoanSteps(); }, 700);
    };
    var insidePaper = function (target) {
      return !!(target && target.closest && target.closest('#loanFormPaper'));
    };
    var directoryTimer = null;
    document.addEventListener('input', function (event) {
      if (!cloudPartySession() || !insidePaper(event.target)) return;
      queue();
      /* a name typed or picked from the list carries its mobile and address */
      if (event.target && /Name$/.test(String(event.target.id || ''))) {
        if (directoryTimer) clearTimeout(directoryTimer);
        directoryTimer = setTimeout(function () { directoryTimer = null; applyGuarantorDirectory(); }, 350);
      }
    }, true);
    document.addEventListener('change', function (event) {
      if (!cloudPartySession() || !insidePaper(event.target)) return;
      queue();
    }, true);
    document.addEventListener('click', function (event) {
      if (!cloudPartySession()) return;
      var target = event.target && event.target.closest ? event.target : null;
      if (!target) return;
      if (target.closest('#loanPlansTbody tr') || target.closest('#lfPhotoBox') || target.closest('#lfTermsAccept')) queue();
    }, true);
  }

  function scrollToLoanPart(selector) {
    var paper = document.getElementById('loanFormPaper');
    var target = paper && selector ? paper.querySelector(selector) : null;
    if (target && target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function flagProblem(el) {
    if (!el) return;
    try { el.classList.add('lf-problem'); } catch (_) {}
    if (el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    try { if (el.focus) el.focus({ preventScroll: true }); } catch (_) {}
    setTimeout(function () { try { el.classList.remove('lf-problem'); } catch (_) {} }, 2600);
  }
  /* "કઈ વિગત બાકી છે" — સંદેશ સાંભળીને સીધું એ જ ફીલ્ડ સુધી લઈ જાય */
  function highlightLoanProblem(message) {
    var text = String(message || '');
    var guarantor = text.match(/જામીનદાર નં\.?\s*(\d)/);
    if (guarantor) return flagProblem(document.getElementById('lfG' + guarantor[1] + 'Name'));
    if (/શરતો/.test(text)) return flagProblem(document.getElementById('lfTermsAccept'));
    if (/સ્લેબ|લોન રકમ/.test(text)) { flagProblem(document.getElementById('loanPlanMobileSelect')); return scrollToLoanPart('.loan-form-plan-selector'); }
    if (/નામ/.test(text)) return flagProblem(document.getElementById('lfBorrowerName'));
    if (/તારીખ/.test(text)) { var d = document.getElementById('lfDate'); if (d) { flagProblem(d); if (d.showPicker) { try { d.showPicker(); } catch (_) {} } } return; }
    if (/મોબાઇલ|મોબાઈલ/.test(text)) return flagProblem(document.getElementById('lfBorrowerMobile'));
    if (/કારણ|કારણો|હેતુ/.test(text)) return flagProblem(document.getElementById('lfReason'));
    if (/સરનામ/.test(text)) return flagProblem(document.getElementById('lfAddress'));
    if (/લોન પસંદ/.test(text)) return flagProblem(document.getElementById('gcLoanSelect'));
  }

  function money(value) {
    var number = Number(value || 0);
    return '₹' + (isFinite(number) ? number.toLocaleString('en-IN') : '0');
  }
  function reviewCard(title, subtitle, rows, note, extraHtml) {
    uxStyle();
    return new Promise(function (resolve) {
      var old = document.getElementById('aymprReview');
      if (old) old.remove();
      var wrap = document.createElement('div');
      wrap.id = 'aymprReview';
      wrap.setAttribute('role', 'dialog');
      wrap.setAttribute('aria-modal', 'true');
      wrap.setAttribute('aria-label', title);
      wrap.innerHTML = '<div class="rv-card"><h2>' + esc(title) + '</h2>' +
        (subtitle ? '<p class="rv-sub">' + esc(subtitle) + '</p>' : '') +
        '<dl>' + rows.map(function (row) {
          return '<dt>' + esc(row[0]) + '</dt><dd>' + esc(row[1] || '—') + '</dd>';
        }).join('') + '</dl>' +
        (extraHtml || '') +
        (note ? '<p class="rv-note">' + esc(note) + '</p>' : '') +
        '<div class="rv-actions"><button type="button" data-back>✏️ સુધારો</button>' +
        '<button type="button" data-send>✅ મોકલો</button></div></div>';
      document.body.appendChild(wrap);
      var finish = function (answer) {
        var node = document.getElementById('aymprReview');
        if (node) node.remove();
        document.removeEventListener('keydown', onKey);
        resolve(answer);
      };
      var onKey = function (event) { if (event.key === 'Escape') finish(false); };
      document.addEventListener('keydown', onKey);
      wrap.querySelector('[data-back]').onclick = function () { finish(false); };
      wrap.querySelector('[data-send]').onclick = function () { finish(true); };
      wrap.addEventListener('click', function (event) { if (event.target === wrap) finish(false); });
      var sendBtn = wrap.querySelector('[data-send]');
      if (sendBtn) { try { sendBtn.focus(); } catch (_) {} }
    });
  }

  function loanReviewRows(payload) {
    var valueOf = function (id) { var el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; };
    var data = payload.form_data || {};
    var guarantors = (payload.guarantor_details || []).map(function (g) { return String(g && g.name || '').trim(); }).filter(Boolean);
    /* the paper form is the source; the payload is the fallback, so a review
       card never shows a dash where the Party did type something */
    var name = valueOf('lfBorrowerName');
    if (!name) { try { name = String((window.editingLoanForm && window.editingLoanForm.borrowerName) || '').trim(); } catch (_) {} }
    var rows = [
      ['અરજદાર', name],
      ['મોબાઇલ', valueOf('lfBorrowerMobile') || String(payload.mobile || '')],
      ['સરનામું', valueOf('lfAddress') || String(payload.address || '')],
      ['લોન રકમ', money(payload.amount)]
    ];
    if (Number(data.installments) > 0) {
      rows.push(['હપ્તા', data.installments + ' × ' + money(data.installmentAmount) +
        (Number(data.lastAmount) > 0 && Number(data.lastAmount) !== Number(data.installmentAmount) ? ' (છેલ્લો ' + money(data.lastAmount) + ')' : '')]);
    }
    rows.push(['જામીનદાર', guarantors.join(', ')]);
    rows.push(['કારણ', payload.purpose]);
    if (payload.application_number) rows.push(['અરજી નંબર', payload.application_number]);
    rows.push(['સહી', (data.signature && data.signature.s && data.signature.s.length) ? '✍️ કરેલી છે' : 'બાકી (વૈકલ્પિક)']);
    return rows;
  }
  function guarantorReviewRows(payload) {
    var rows = [
      ['લોન', payload.loan_reference],
      ['હાલના જામીનદાર', payload.old_guarantor],
      ['નવા જામીનદાર', payload.new_guarantor]
    ];
    if (payload.new_guarantor_mobile) rows.push(['નવા જામીનદારનો મોબાઇલ', payload.new_guarantor_mobile]);
    rows.push(['કારણ', payload.reason]);
    return rows;
  }
  window.AYMPartyRequests = window.AYMPartyRequests || {};
  window.AYMPartyRequests.openCloudTaskForm = openCloudTaskForm;
  window.AYMPartyRequests.showPartyForm = showPartyForm;
  /* Messages stays strictly for chat messages; formal requests and form status
     live in the Form section (#loanFormListView, #gcListView, and Party form tiles). */
  function ensurePartyFormActions() {
    var legacyChatBtn = document.getElementById('aymprChatRequestBtn');
    if (legacyChatBtn) legacyChatBtn.remove();
    var legacyMsgBar = document.getElementById('aymprMessageActions');
    if (legacyMsgBar) legacyMsgBar.remove();
    if (!window.aymPartyReadOnlyCloud) return;
    var counts = window.aymPartySubmissionCounts || {};
    var total = Number(counts.forms || 0) + Number(counts.requests || 0);
    var html = '<button type="button" class="btn btn-sm aympr-form-action-new" data-party-request-new>✉️ એડમિનને નવી વિનંતી</button>' +
      '<button type="button" class="btn btn-sm aympr-form-action-status" data-party-my-status>📋 મારી અરજીઓની સ્થિતિ' + (total ? ' (' + total + ')' : '') + '</button>';
    ['loanFormListView', 'gcListView'].forEach(function (hostId) {
      var host = document.getElementById(hostId);
      if (!host) return;
      var card = host.querySelector('.card');
      if (!card) return;
      var barId = 'aymprFormActions_' + hostId;
      var bar = document.getElementById(barId);
      if (!bar) {
        bar = document.createElement('div');
        bar.id = barId;
        bar.classList.add('aympr-form-actions-bar');
        var header = card.querySelector('.card-header');
        if (header && header.parentNode === card) header.insertAdjacentElement('afterend', bar);
        else card.insertBefore(bar, card.firstChild);
      }
      if (bar.dataset.bound !== '1') {
        bar.dataset.bound = '1';
        bar.addEventListener('click', function (event) {
          var btn = event.target && event.target.closest ? event.target.closest('[data-party-request-new],[data-party-my-status]') : null;
          if (!btn) return;
          if (btn.hasAttribute('data-party-request-new')) showPartyForm(); else showPartyMyStatus();
        });
      }
      if (bar.dataset.sig === html) return;
      bar.dataset.sig = html;
      bar.innerHTML = html;
    });
  }
  window.AYMPartyRequests.ensurePartyFormActions = ensurePartyFormActions;
  window.AYMPartyRequests.showMyStatus = showPartyMyStatus;
  window.AYMPartyRequests.showRequestForm = showPartyForm;
  window.AYMPartyRequests.showApplicationForm = showApplicationForm;
  window.AYMPartyRequests.openInLedger = openApplicationInLedger;
  window.AYMPartyRequests.refreshAdminInboxCount = refreshAdminInboxCount;
  window.AYMPartyRequests.showAdminInbox = openAdminRequestInbox;
  window.AYMPartyRequests.paintInboxBadge = nsPaintAdminInboxBadge;
  window.AYMPartyRequests.mountNotifySwitch = mountPartyNotifySwitch;
  window.AYMPartyRequests.ensureMessageActions = ensurePartyFormActions;
  document.addEventListener('click', function (event) {
    if (!cloudPartySession()) return;
    var target=event.target&&event.target.closest?event.target:null;
    if (!target) return;
    if (target.closest('#btnNewLoanForm') || target.closest('#gcListView button[data-aym-click="4dcbaac9"]')) {
      setTimeout(refreshPartyFormActions, 80);
    }
  }, true);
  document.addEventListener('click', function (event) {
    if (!cloudPartySession()) return;
    var tile = event.target && event.target.closest ? event.target.closest('#nsPartyTasks [data-ns-task]') : null;
    if (!tile) return;
    var action = tile.getAttribute('data-ns-task');
    var type = action === 'loanForm' ? 'loan_application' : action === 'guarantorChange' ? 'guarantor_change' : '';
    if (!type) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.stopImmediatePropagation) event.stopImmediatePropagation();
    openCloudTaskForm(type);
  }, true);
  /* A Cloud Party's page is a projection of the Admin's ledger: a save that
     stays on the phone is erased by the next pull, and the Admin never learns
     that a loan was ever asked for. That is what used to happen whenever the
     send button was reached by a path that skipped the interceptor below (a
     keyboard Enter, a delegated handler that ran first, a session restored
     before the portal arrived). So the sending itself lives here, in one place,
     and both the button and the ledger's own save functions call it. */
  function cloudPartySession() {
    try {
      var c = typeof window.CS === 'function' ? window.CS() : window.currentSession;
      if (!c || c.role !== 'party') return false;
      return !!(window.aymPartyReadOnlyCloud || String(c.id || '').indexOf('cloud:') === 0);
    } catch (_) { return false; }
  }
  window.aymprIsCloudParty = cloudPartySession;

  function loanApplicationPayload() {
    if (typeof window.collectLoanFormFromUI !== 'function') throw new Error('લોન ફોર્મ તૈયાર નથી. પેજ ફરી ખોલો.');
    var form = window.collectLoanFormFromUI();
    var payload = {
      amount: Number(form.amount || 0), purpose: String(form.reason || '').trim(),
      address: String(form.address || '').trim(), mobile: String(form.borrowerMobile || '').trim(),
      guarantors: (form.guarantors || []).map(function (g) { return String(g && g.name || '').trim(); }).filter(Boolean),
      note: '', application_number: String(form.comNo || ''), date: String(form.date || ''),
      guardian_name: String(form.guardianName || ''), occupation: String(form.occupation || ''),
      guarantor_details: (form.guarantors || []).map(function (g) { return { name: g.name || '', mobile: g.mobile || '', address: g.address || '' }; }),
      form_data: {
        comNo: form.comNo || '', date: form.date || '', chequeNo: form.chequeNo || '',
        guardianName: form.guardianName || '', guardianMobile: form.guardianMobile || '',
        occupation: form.occupation || '', planIdx: form.planIdx, fileFee: Number(form.fileFee || 0),
        installments: Number(form.installments || 0), installmentAmount: Number(form.installmentAmount || 0),
        lastAmount: Number(form.lastAmount || 0), land: form.land || '',
        termsAccepted: !!form.termsAccepted, guarantors: form.guarantors || [],
        /* strokes, not a picture: the whole application still fits the server's limit */
        signature: (form.signature && Array.isArray(form.signature.s) && form.signature.s.length)
          ? { v: 1, w: Number(form.signature.w) || 100, h: Number(form.signature.h) || 40, s: form.signature.s } : null
      }
    };
    if (!form.borrowerName || !String(form.borrowerName).trim()) throw new Error('લોન લેનારનું નામ લખો.');
    if (!form.date) throw new Error('અરજીની તારીખ પસંદ કરો.');
    if (Number(form.planIdx) < 0 || !payload.amount) throw new Error('લોન રકમનો સ્લેબ પસંદ કરો.');
    if (!form.termsAccepted) throw new Error('લોનની શરતો વાંચીને સ્વીકારો.');
    for (var gi = 0; gi < Number(form.guarantorsCount || 0); gi++) {
      if (!form.guarantors[gi] || !String(form.guarantors[gi].name || '').trim()) throw new Error('જામીનદાર નં. ' + (gi + 1) + 'નું નામ લખો.');
    }
    if (payload.purpose.length < 2) throw new Error('લોન લેવાનું કારણ લખો.');
    if (payload.purpose.length > 500) throw new Error('લોન લેવાનું કારણ ૫૦૦ અક્ષર સુધીનું રાખો.');
    if (String(payload.address || '').length > 500) throw new Error('સરનામું ૫૦૦ અક્ષર સુધીનું રાખો.');
    /* the database accepts 10 to 13 digits and one or two guarantors; saying so
       here means the Party reads it in Gujarati instead of an English refusal */
    var loanDigits = String(payload.mobile || '').replace(/\D/g, '');
    if (loanDigits.length < 10 || loanDigits.length > 13) throw new Error('લોન અરજીમાં ૧૦ અંકનો મોબાઇલ નંબર લખો.');
    var loanGuarantors = Array.isArray(payload.guarantors) ? payload.guarantors : [];
    if (loanGuarantors.length < 1) throw new Error('ઓછામાં ઓછો એક જામીનદાર ઉમેરો.');
    if (loanGuarantors.length > 2) throw new Error('વધુમાં વધુ બે જામીનદાર ઉમેરી શકાય.');
    return { kind: 'loan_application', payload: payload };
  }

  function guarantorChangePayload() {
    if (typeof window.collectGcFormFromUI !== 'function') throw new Error('જામીન ફોર્મ તૈયાર નથી. પેજ ફરી ખોલો.');
    var form = window.collectGcFormFromUI();
    var replacing = (form.oldGuarantors || []).filter(function (g) { return g && g.replace; });
    var replacements = (form.newGuarantors || []).filter(function (g) { return g && String(g.name || '').trim(); });
    var payload = {
      loan_reference: String(form.comNo || form.applicantName || '').trim(),
      old_guarantor: replacing.map(function (g) { return g.name; }).join(', ').trim(),
      new_guarantor: replacements.map(function (g) { return g.name; }).join(', ').trim(),
      new_guarantor_mobile: replacements.map(function (g) { return g.mobile || ''; }).join(', '),
      new_guarantor_address: replacements.map(function (g) { return g.address || ''; }).join(' | '),
      reason: String(form.reason || '').trim(), note: '',
      loan_amount: Number(form.loanAmount || 0), outstanding: Number(form.outstanding || 0),
      applicant_name: String(form.applicantName || ''), date: String(form.date || ''),
      old_guarantors: form.oldGuarantors || [], new_guarantors: replacements,
      form_data: {
        comNo: form.comNo || '', date: form.date || '', loanDate: form.loanDate || '',
        loanRecordId: form.loanRecordId || '', loanFormId: form.loanFormId || '',
        partyId: form.partyId || '',
        applicantName: form.applicantName || '', loanAmount: Number(form.loanAmount || 0),
        paidInstallments: Number(form.paidInstallments || 0), paidAmount: Number(form.paidAmount || 0),
        outstanding: Number(form.outstanding || 0), reason: form.reason || '',
        oldGuarantors: form.oldGuarantors || [], newGuarantors: replacements
      }
    };
    if (!form.loanRecordId) throw new Error('લોન પસંદ કરો.');
    var records = window.LedgerRuntime && window.LedgerRuntime.read('moduleRecords') || [];
    var loan = records.find(function (r) { return r && r.id === form.loanRecordId; });
    var partyId = typeof window.getCurrentPartyId === 'function' ? window.getCurrentPartyId() : '';
    if (!loan || !partyId || loan.partyId !== partyId) throw new Error('પસંદ કરેલી લોન તમારી નથી અથવા ઉપલબ્ધ નથી.');
    if (!payload.old_guarantor) throw new Error('બદલવાના હાલના જામીનદાર પસંદ કરો.');
    if (!payload.new_guarantor || replacements.length !== replacing.length || replacements.length !== (form.newGuarantors || []).length) throw new Error('પસંદ કરેલા દરેક જૂના જામીનદાર માટે એક નવો જામીનદાર ભરો.');
    var normalized = function (v) { return String(v || '').trim().replace(/\s+/g, ' ').toLowerCase(); };
    var parties = window.LedgerRuntime.read('parties') || [];
    var borrower = parties.find(function (p) { return p && p.id === partyId; });
    if (!borrower || normalized(form.applicantName) !== normalized(borrower.name)) throw new Error('અરજદારનું નામ લોન સાથે મેળ ખાતું નથી.');
    var names = replacements.map(function (g) { return normalized(g.name); });
    if (new Set(names).size !== names.length) throw new Error('એક જ નવા જામીનદારનું નામ બે વાર ન લખો.');
    if (names.indexOf(normalized(form.applicantName)) !== -1) throw new Error('લોન લેનાર પોતે જામીનદાર ન બની શકે.');
    if (payload.reason.length < 2 || payload.reason.length > 1000) throw new Error('બદલવાનું કારણ ૨ થી ૧૦૦૦ અક્ષરમાં લખો.');
    return { kind: 'guarantor_change', payload: payload };
  }

  function sendPartyForm(build, review) {
    var built;
    try {
      built = build();
      if (!window.AYMPO || typeof window.AYMPO.submitPartyForm !== 'function') throw new Error('ઓનલાઇન અરજી તૈયાર નથી — પેજ ફરી ખોલો.');
    } catch (error) { return Promise.reject(error); }
    var step = typeof review === 'function' ? Promise.resolve().then(function () { return review(built); }) : Promise.resolve(true);
    return step.then(function (go) {
      if (!go) {
        var cancel = new Error('અરજી મોકલાઈ નથી — તમે સુધારવાનું પસંદ કર્યું.');
        cancel.aymprCancelled = true;
        throw cancel;
      }
      /* the draft stays on the phone until the server has really taken the
         form, so a failed send does not cost the Party his typing */
      return window.AYMPO.submitPartyForm(built.kind, built.payload).then(function (result) {
        loanDraftClear();
        return result;
      }, function (error) {
        /* no network is not a mistake the Party made: the finished form waits on
           the phone and goes by itself the moment the signal comes back */
        if (looksOffline(error)) {
          queuePush(built.kind, built.payload);
          loanDraftClear();
          var waiting = new Error('📴 ઇન્ટરનેટ નથી — અરજી ફોનમાં સેવ થઈ છે. ઇન્ટરનેટ આવતાં જ જાતે મોકલાશે.');
          waiting.aymprQueued = true;
          throw waiting;
        }
        throw error;
      });
    });
  }
  window.aymprSendLoanApplication = function () {
    return sendPartyForm(loanApplicationPayload, function (built) {
      var sig = built.payload && built.payload.form_data ? built.payload.form_data.signature : null;
      var svg = signatureSvg(sig, 'rv-sign');
      return reviewCard('અરજી મોકલતાં પહેલાં ઝલક', 'નીચેની વિગત એડમિને જશે. બરાબર હોય તો જ મોકલો.',
        loanReviewRows(built.payload), 'મોકલ્યા પછી એડમિન સમીક્ષા કરશે અને નિર્ણય થતાં તમને ખબર પડશે.',
        svg ? '<div class="rv-sign-wrap"><span class="rv-sign-cap">લોન લેનારની સહી</span>' + svg + '</div>' : '');
    });
  };
  window.aymprSendGuarantorChange = function () {
    return sendPartyForm(guarantorChangePayload, function (built) {
      return reviewCard('જામીન ફેરફાર — ઝલક', 'આ અરજી એડમિનની મંજૂરી પછી જ અમલમાં આવશે.',
        guarantorReviewRows(built.payload), 'મંજૂરી પહેલાં જૂના જામીનદાર જ જવાબદાર રહેશે.');
    });
  };

  /* one place that says what happened, so the button and the ledger's own save
     speak with the same voice */
  window.aymprDeliverPartyForm = function (send) {
    return Promise.resolve().then(send).then(function (result) {
      if (typeof window.showToast === 'function') window.showToast('✅ અરજી એડમિનની સમીક્ષા માટે મોકલાઈ.');
      try { if (typeof window.sidebarAction === 'function') window.sidebarAction('home'); } catch (_) {}
      /* a Party who has just sent a form must land on that form, not on a home
         screen that never mentions it: the counts refresh and his own list opens. */
      try {
        var live = window.AYMPartyCloud && typeof window.AYMPartyCloud.syncLive === 'function' ? window.AYMPartyCloud.syncLive(true, false) : null;
        if (live && typeof live.then === 'function') live.then(paintPartyApplications, paintPartyApplications);
      } catch (_) { paintPartyApplications(); }
      setTimeout(function () { try { showPartyMyStatus(); } catch (_) {} }, 420);
      return result;
    }).catch(function (error) {
      if (error && error.aymprCancelled) {
        if (typeof window.showToast === 'function') window.showToast('✏️ સુધારા માટે ફોર્મ ખુલ્લું છે');
        throw error;
      }
      if (error && error.aymprQueued) {
        if (typeof window.showToast === 'function') window.showToast(error.message);
        setTimeout(function () { try { showPartyMyStatus(); } catch (_) {} }, 320);
        throw error;
      }
      try { highlightLoanProblem(error && error.message); } catch (_) {}
      if (typeof window.showToast === 'function') window.showToast((error && error.message) || 'અરજી મોકલી શકાઈ નથી.');
      throw error;
    });
  };

  /* ==================================================================
     v1.2.167 — ત્રણ વસ્તુ જે ફોન પર જ થવી જોઈએ:
       ૧. ઇન્ટરનેટ ન હોય તો અરજી ફોનમાં ઊભી રહે અને પાછું આવતાં જાતે જાય
       ૨. મોકલ્યા પછી ક્યાં પહોંચી એ દાણા-દાણા દેખાય (મોકલાયું → જોયું → નિર્ણય)
       ૩. સ્ક્રીન પર આંગળીથી સહી — જે ફોર્મ સાથે એડમિન સુધી પહોંચે
     ================================================================== */

  /* ---- ૧. the waiting queue: a form that could not go now goes later ---- */
  var FORM_QUEUE_KEY = 'aym_party_form_queue_v1';
  var FORM_QUEUE_MAX = 5;

  function queueRead() {
    try {
      var raw = localStorage.getItem(FORM_QUEUE_KEY);
      if (!raw) return [];
      var all = JSON.parse(raw);
      if (!Array.isArray(all)) return [];
      var me = draftOwner();
      return all.filter(function (entry) { return entry && entry.owner === me; });
    } catch (_) { return []; }
  }
  function queueWrite(list) {
    try {
      var all = [];
      try { all = JSON.parse(localStorage.getItem(FORM_QUEUE_KEY) || '[]') || []; } catch (_) { all = []; }
      if (!Array.isArray(all)) all = [];
      var me = draftOwner();
      all = all.filter(function (entry) { return entry && entry.owner !== me; }).concat(list);
      localStorage.setItem(FORM_QUEUE_KEY, JSON.stringify(all.slice(-20)));
    } catch (_) {}
  }
  function queuePush(kind, payload) {
    var list = queueRead();
    list.push({ id: 'q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), owner: draftOwner(), kind: kind, payload: payload, at: new Date().toISOString(), tries: 0 });
    while (list.length > FORM_QUEUE_MAX) list.shift();
    queueWrite(list);
    if (typeof window.showToast === 'function') window.showToast('📴 ઇન્ટરનેટ નથી — અરજી ફોનમાં સેવ થઈ છે. ઇન્ટરનેટ આવતાં જ જાતે મોકલાશે.');
    return list.length;
  }
  function queueDrop(id) {
    queueWrite(queueRead().filter(function (entry) { return entry.id !== id; }));
  }
  /* the difference between "the phone has no network" and "the server said no"
     decides whether we keep the form waiting or tell the Party to fix it */
  function looksOffline(error) {
    try { if (typeof navigator !== 'undefined' && navigator && navigator.onLine === false) return true; } catch (_) {}
    var text = String((error && (error.message || error.name)) || error || '');
    if (!text) return false;
    if (/ono value|permission denied|jwt|token|invalid|valid|required|too large|not linked|sign-in|sign in|already/i.test(text)) return false;
    return /failed to fetch|networkerror|network request failed|load failed|err_internet|err_network|offline|timed? ?out|timeout|fetch failed|ઇન્ટરનેટ|નેટવર્ક|સર્વર સાથે જોડાણ/i.test(text);
  }
  function queueFlush() {
    if (!cloudPartySession() || !window.AYMPO || typeof window.AYMPO.submitPartyForm !== 'function') return Promise.resolve(0);
    var list = queueRead();
    if (!list.length) return Promise.resolve(0);
    var sent = 0, index = 0;
    function step() {
      if (index >= list.length) return Promise.resolve(sent);
      var entry = list[index];
      return Promise.resolve().then(function () { return window.AYMPO.submitPartyForm(entry.kind, entry.payload); }).then(function () {
        sent += 1; queueDrop(entry.id); index += 1; return step();
      }, function (error) {
        if (looksOffline(error)) return sent;     /* still nowhere to go: keep it */
        queueDrop(entry.id); index += 1;          /* the server refused it: it will never pass */
        if (typeof window.showToast === 'function') window.showToast((error && error.message) || 'અરજી મોકલી શકાઈ નથી.');
        return step();
      });
    }
    return step().then(function (count) {
      if (count > 0) {
        if (typeof window.showToast === 'function') window.showToast('✅ બાકી રહેલી ' + count + ' અરજી મોકલાઈ.');
        try { if (typeof window.aymSyncPartyTasks === 'function') window.aymSyncPartyTasks(); } catch (_) {}
      }
      return count;
    }).catch(function () { return sent; });
  }
  window.aymprFlushFormQueue = queueFlush;
  window.aymprQueuedCount = function () { try { return queueRead().length; } catch (_) { return 0; } };

  /* ---- ૨. the trail: where the form has reached ---- */
  function trackHtml(f, events) {
    var decided = !!(f && f.reviewed_at);
    var takenBack = !!(f && f.status === 'withdrawn');
    var seen = decided || takenBack || (f && f.status === 'reviewing');
    var last = takenBack ? '↩️ પાછી ખેંચેલી'
      : decided ? (f.status === 'approved' ? '✅ મંજૂર' : f.status === 'rejected' ? '❌ નામંજૂર' : 'નિર્ણય')
      : 'નિર્ણય બાકી';
    var html = '<ol class="aympr-track">' +
      '<li class="done">મોકલાયું</li>' +
      '<li class="' + (seen ? (decided || takenBack ? 'done' : 'now') : '') + '">એડમિને જોયું</li>' +
      '<li class="' + (decided || takenBack ? 'done' : '') + '">' + esc(last) + '</li>' +
      '</ol>';
    /* every status change is on the server with its actor and its note — show
       them in order, so "who decided and when" is a record and not a guess */
    if (Array.isArray(events) && events.length) html += trailHtml(events);
    return html;
  }
  function trailHtml(events) {
    var roleWords = { party: 'પાર્ટી', reviewer: 'ચકાસનાર', admin: 'એડમિન' };
    var stateWords = { pending: 'નવી', reviewing: 'તપાસમાં', approved: 'મંજૂર', rejected: 'નામંજૂર', withdrawn: 'પાછી ખેંચેલી' };
    return '<ul class="aympr-events">' + events.map(function (e) {
      var ev = e || {};
      var when = ev.at ? new Date(ev.at).toLocaleString('gu-IN') : '';
      var who = ev.actor ? esc(ev.actor) : '';
      return '<li><b>' + esc(stateWords[ev.status] || ev.status || '') + '</b>' +
        (ev.role ? ' · ' + esc(roleWords[ev.role] || ev.role) : '') +
        (who ? ' — ' + who : '') +
        '<span class="aympr-events-when">' + esc(when) + '</span>' +
        (ev.note ? '<div class="aympr-events-note">' + esc(ev.note) + '</div>' : '') + '</li>';
    }).join('') + '</ul>';
  }

  /* ---- ૩. the signature: strokes, not a picture — a few hundred bytes ---- */
  var SIGN_W = 100, SIGN_H = 40, SIGN_MAX_POINTS = 300;

  function signatureSvg(sig, cls) {
    try {
      if (!sig || !Array.isArray(sig.s)) return '';
      var w = Number(sig.w) || SIGN_W, h = Number(sig.h) || SIGN_H;
      var paths = '';
      sig.s.forEach(function (stroke) {
        if (!Array.isArray(stroke) || stroke.length < 4) return;
        var d = 'M' + Math.round(stroke[0]) + ' ' + Math.round(stroke[1]);
        for (var i = 2; i + 1 < stroke.length; i += 2) d += 'L' + Math.round(stroke[i]) + ' ' + Math.round(stroke[i + 1]);
        paths += '<path d="' + d + '"/>';
      });
      if (!paths) return '';
      return '<svg class="' + (cls || 'lf-sign-svg') + '" viewBox="0 0 ' + w + ' ' + h +
        '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="સહી">' +
        '<g fill="none" stroke="#12302A" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + paths + '</g></svg>';
    } catch (_) { return ''; }
  }
  /* the Admin's ledger form paints what the Party drew, from this one renderer */
  window.aymprSignatureSvg = function (sig) { return signatureSvg(sig); };

  function currentSignature() {
    try { return (window.editingLoanForm && window.editingLoanForm.signature) || null; } catch (_) { return null; }
  }
  function paintSignatureBox() {
    var box = document.querySelector('#lfApplicantDeclarationSection .loan-sign-box');
    if (!box) return;
    var svg = signatureSvg(currentSignature());
    box.innerHTML = '<span class="lf-sign-cap">લોન લેનારની સહી</span>' + svg +
      '<button type="button" class="lf-sign-btn" id="lfSignBtn">' + (svg ? '✍️ સહી ફરી કરો' : '✍️ સહી કરો') + '</button>';
    var btn = box.querySelector('#lfSignBtn');
    if (btn) btn.onclick = function (event) { if (event) event.preventDefault(); openSignaturePad(); };
  }

  function openSignaturePad() {
    uxStyle();
    var old = document.getElementById('aymprSignPad');
    if (old) old.remove();
    var wrap = document.createElement('div');
    wrap.id = 'aymprSignPad';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.innerHTML = '<div class="sp-card"><h2>✍️ તમારી સહી કરો</h2>' +
      '<p class="sp-sub">આંગળીથી સહી કરો. સહી ફોર્મ સાથે એડમિન સુધી જશે.</p>' +
      '<canvas id="aymprSignCanvas" width="600" height="240" aria-label="સહી કરવાની જગ્યા"></canvas>' +
      '<div class="sp-actions"><button type="button" data-clear>ચોખ્ખું કરો</button>' +
      '<button type="button" data-cancel>રદ કરો</button>' +
      '<button type="button" data-save>સહી સેવ કરો</button></div></div>';
    document.body.appendChild(wrap);

    var canvas = wrap.querySelector('canvas');
    var ctx = canvas.getContext ? canvas.getContext('2d') : null;
    var strokes = [], points = 0, drawing = false, lastX = 0, lastY = 0;
    var restoreExisting = function () {
      var sig = currentSignature();
      if (sig && Array.isArray(sig.s)) { strokes = JSON.parse(JSON.stringify(sig.s)); points = strokes.reduce(function (n, st) { return n + st.length / 2; }, 0); }
    };
    restoreExisting();
    function repaint() {
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.lineWidth = 3.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#12302A';
      strokes.forEach(function (stroke) {
        if (stroke.length < 4) return;
        ctx.beginPath();
        ctx.moveTo(stroke[0] * canvas.width / SIGN_W, stroke[1] * canvas.height / SIGN_H);
        for (var i = 2; i + 1 < stroke.length; i += 2) ctx.lineTo(stroke[i] * canvas.width / SIGN_W, stroke[i + 1] * canvas.height / SIGN_H);
        ctx.stroke();
      });
    }
    function pointOf(event) {
      var rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : { left: 0, top: 0, width: canvas.width, height: canvas.height };
      var cx = event.clientX, cy = event.clientY;
      if (event.touches && event.touches[0]) { cx = event.touches[0].clientX; cy = event.touches[0].clientY; }
      var x = (cx - rect.left) * SIGN_W / (rect.width || 1);
      var y = (cy - rect.top) * SIGN_H / (rect.height || 1);
      return [Math.max(0, Math.min(SIGN_W, Math.round(x))), Math.max(0, Math.min(SIGN_H, Math.round(y)))];
    }
    function start(event) {
      if (event.cancelable) event.preventDefault();
      drawing = true;
      var p = pointOf(event); lastX = p[0]; lastY = p[1];
      if (points < SIGN_MAX_POINTS) { strokes.push([p[0], p[1], p[0], p[1]]); points += 2; repaint(); }
    }
    function move(event) {
      if (!drawing) return;
      if (event.cancelable) event.preventDefault();
      var p = pointOf(event);
      var dx = p[0] - lastX, dy = p[1] - lastY;
      if (dx * dx + dy * dy < 0.9) return;              /* a straight line, not a hairball */
      var stroke = strokes[strokes.length - 1];
      if (!stroke || points >= SIGN_MAX_POINTS) return;
      stroke.push(p[0], p[1]); points += 2;
      lastX = p[0]; lastY = p[1];
      repaint();
    }
    function end() { drawing = false; }
    if (canvas.addEventListener) {
      canvas.addEventListener('pointerdown', start);
      canvas.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end);
      canvas.addEventListener('touchstart', start, { passive: false });
      canvas.addEventListener('touchmove', move, { passive: false });
      canvas.addEventListener('touchend', end);
    }
    repaint();

    var close = function () { wrap.remove(); };
    wrap.querySelector('[data-clear]').onclick = function () { strokes = []; points = 0; repaint(); };
    wrap.querySelector('[data-cancel]').onclick = close;
    wrap.addEventListener('click', function (event) { if (event.target === wrap) close(); });
    document.addEventListener('keydown', function onEsc(event) {
      if (event.key === 'Escape') { document.removeEventListener('keydown', onEsc); close(); }
    });
    wrap.querySelector('[data-save]').onclick = function () {
      var drawn = strokes.filter(function (st) { return st.length >= 4; });
      if (!drawn.length) { if (typeof window.showToast === 'function') window.showToast('પહેલા સહી કરો.'); return; }
      try {
        if (window.editingLoanForm) window.editingLoanForm.signature = { v: 1, w: SIGN_W, h: SIGN_H, s: drawn };
      } catch (_) {}
      loanDraftWrite(true);
      paintSignatureBox();
      close();
      if (typeof window.showToast === 'function') window.showToast('✍️ સહી સેવ થઈ');
    };
  }
  window.aymprSignLoanForm = function () { try { openSignaturePad(); return true; } catch (_) { return false; } };
  /* v1.2.173 — every place that loads a loan form into the editor rewrites the
     signature box, so the button to sign had to be put back by whoever drew it;
     a rejected application the Party reopened could not be signed again at all. */
  window.aymprPaintSignBox = function () { try { paintSignatureBox(); return true; } catch (_) { return false; } };

  /* the queue wakes up on its own: when the phone says it is online again, and
     quietly every so often for the case where the signal came back unseen */
  try {
    window.addEventListener('online', function () { setTimeout(function () { try { queueFlush(); } catch (_) {} }, 1200); });
    setInterval(function () {
      try {
        if (!cloudPartySession() || !queueRead().length) return;
        if (typeof navigator !== 'undefined' && navigator && navigator.onLine === false) return;
        queueFlush();
      } catch (_) {}
    }, 45000);
  } catch (_) {}

  /* ---- ૪. the ledger's names: name + mobile + address, and nothing else ----
     A Party's phone holds a projection of its own record, so the guarantor
     datalist was empty there and every guarantor had to be typed by hand. One
     narrow server function (aym_party_directory) fills it; picking a name then
     fills that guarantor's mobile and address. */
  var DIRECTORY_KEY = 'aym_party_directory_v1';
  var DIRECTORY_TTL = 6 * 60 * 60 * 1000;
  var applyingDirectory = false;

  function directoryCache() {
    try {
      var raw = localStorage.getItem(DIRECTORY_KEY);
      if (!raw) return null;
      var saved = JSON.parse(raw);
      if (!saved || saved.owner !== draftOwner() || !Array.isArray(saved.list)) return null;
      return saved;
    } catch (_) { return null; }
  }
  function directoryList() {
    var saved = directoryCache();
    return saved ? saved.list : [];
  }
  function directoryFresh() {
    var saved = directoryCache();
    return !!(saved && (Date.now() - Number(saved.at || 0)) < DIRECTORY_TTL);
  }
  function directorySave(list) {
    try { localStorage.setItem(DIRECTORY_KEY, JSON.stringify({ owner: draftOwner(), at: Date.now(), list: list })); } catch (_) {}
  }
  function loadPartyDirectory(force) {
    if (!cloudPartySession()) return Promise.resolve([]);
    if (!force && directoryFresh()) return Promise.resolve(directoryList());
    if (!window.AYMPO || typeof window.AYMPO.listPartyDirectory !== 'function') return Promise.resolve(directoryList());
    return Promise.resolve().then(function () { return window.AYMPO.listPartyDirectory(); }).then(function (rows) {
      var clean = (Array.isArray(rows) ? rows : []).map(function (row) {
        return {
          name: String((row && row.name) || '').replace(/\s+/g, ' ').trim(),
          mobile: String((row && row.mobile) || '').trim(),
          address: String((row && row.address) || '').trim()
        };
      }).filter(function (row) { return !!row.name; });
      directorySave(clean);
      return clean;
    }).catch(function () { return directoryList(); });
  }
  function directoryFind(name) {
    var key = String(name || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!key) return null;
    var list = directoryList();
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].name || '').replace(/\s+/g, ' ').trim().toLowerCase() === key) return list[i];
    }
    return null;
  }
  /* the ledger keeps a mobile as +91…; a Party's field wants the ten digits */
  function tenDigits(value) {
    var digits = String(value || '').replace(/\D/g, '');
    if (digits.length === 12 && digits.indexOf('91') === 0) return digits.slice(2);
    if (digits.length === 11 && digits.charAt(0) === '0') return digits.slice(1);
    return digits || String(value || '').trim();
  }
  function fireField(el) {
    try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
  }
  function applyGuarantorDirectory() {
    if (applyingDirectory) return 0;
    var list = directoryList();
    if (!list.length) return 0;
    applyingDirectory = true;
    try {
      var dl = document.getElementById('loanFormGuarantorList');
      if (!dl) { dl = document.createElement('datalist'); dl.id = 'loanFormGuarantorList'; document.body.appendChild(dl); }
      var have = {};
      Array.prototype.forEach.call(dl.options || [], function (option) { have[String(option.value || '').trim().toLowerCase()] = 1; });
      list.forEach(function (row) {
        var key = row.name.toLowerCase();
        if (have[key]) return;
        var option = document.createElement('option');
        option.value = row.name;
        option.label = row.mobile ? row.name + ' · ' + row.mobile : row.name;
        dl.appendChild(option);
        have[key] = 1;
      });
      /* a picked name carries its two fields with it — never overwriting typing */
      for (var i = 1; i <= 6; i++) {
        var nameEl = document.getElementById('lfG' + i + 'Name');
        if (!nameEl) continue;
        var match = directoryFind(nameEl.value);
        if (!match) continue;
        var mobileEl = document.getElementById('lfG' + i + 'Mobile');
        var addressEl = document.getElementById('lfG' + i + 'Address');
        if (mobileEl && !mobileEl.value.trim() && match.mobile) { mobileEl.value = tenDigits(match.mobile); fireField(mobileEl); }
        if (addressEl && !addressEl.value.trim() && match.address) { addressEl.value = match.address; fireField(addressEl); }
      }
    } finally { applyingDirectory = false; }
    return list.length;
  }
  window.aymprPartyDirectory = function () { return directoryList(); };
  window.aymprRefreshPartyDirectory = function () {
    return loadPartyDirectory(true).then(function (list) { applyGuarantorDirectory(); return list; });
  };

  function paintPartyApplications() {
    try { if (typeof window.aymSyncPartyTasks === 'function') window.aymSyncPartyTasks(); } catch (_) {}
  }

  // Never run the local Admin ledger save/approval path for a Cloud Party.
  // Submit only the fields needed by the validated online application RPC.
  document.addEventListener('click', function (event) {
    if (!cloudPartySession()) return;
    var target = event.target && event.target.closest ? event.target : null;
    var loanButton = target && target.closest('#btnLoanSubmit');
    var gcButton = target && target.closest('#gcEditorView button[data-aym-click="7ba76288"]');
    if (!loanButton && !gcButton) return;
    event.preventDefault(); event.stopPropagation();
    if (event.stopImmediatePropagation) event.stopImmediatePropagation();
    var button = loanButton || gcButton;
    var original = button.innerHTML;
    button.disabled = true;
    button.innerHTML = '<i class="fas fa-spinner fa-spin"></i> મોકલાઈ રહ્યું છે…';
    window.aymprDeliverPartyForm(loanButton ? window.aymprSendLoanApplication : window.aymprSendGuarantorChange)
      .catch(function () {})
      .finally(function () { button.disabled = false; button.innerHTML = original; });
  }, true);
  function restrictCloudPartyReportFilter() {
    if (!cloudPartySession()) return;
    var session = null;
    try { session = typeof window.CS === 'function' ? window.CS() : window.currentSession; } catch (_) {}
    if (!session || session.role !== 'party') return;
    var input = document.getElementById('reportPartySearch');
    var list = document.getElementById('reportPartyList');
    if (!input || !list) return;
    var ownName = String(session.name || '').trim();
    list.replaceChildren();
    if (ownName) {
      var option = document.createElement('option');
      option.value = ownName;
      list.appendChild(option);
    }
    input.value = ownName;
    input.readOnly = true;
    input.setAttribute('aria-label', 'ફક્ત તમારો પાર્ટી રિપોર્ટ');
    input.placeholder = ownName || 'તમારો પાર્ટી રિપોર્ટ';
  }
  async function showAdminInbox() {
    var wrap = shell('પાર્ટીની ઓનલાઇન વિનંતીઓ'), content = wrap.querySelector('.aympr-content'); content.textContent = 'લોડ થાય છે…';
    /* while this card is on the screen a new Party request must appear in it,
       not behind it: the live tick re-renders whatever is open */
    window.__aymprOpenScreen = showAdminInbox;
    /* looking at them is the acknowledgement: the badge was a count of waiting rows, not a debt */
    try { if (window.aymPushNotify) window.aymPushNotify.badge(0); } catch (_) {}
    try {
      var rows = await window.AYMPO.listAdminPartyRequests(); content.replaceChildren();
      if (!rows.length) { content.textContent = 'હજુ કોઈ વિનંતી આવી નથી.'; return; }
      rows.forEach(function (r) {
        var card = document.createElement('article'); card.className = 'aympr-card-item';
        card.innerHTML = '<strong>'+esc(r.subject)+'</strong><div class="aympr-meta">'+esc(r.party_name)+' · '+esc(r.party_email)+' · '+esc(new Date(r.created_at).toLocaleString('gu-IN'))+'</div><div class="aympr-message">'+esc(r.message)+'</div><label>સ્થિતિ</label><select aria-label="વિનંતીની સ્થિતિ"><option value="new">નવી</option><option value="reviewing">ચાલુ</option><option value="resolved">પૂર્ણ</option></select><div class="aympr-error" aria-live="polite"></div><div class="aympr-actions"><button type="button">સ્થિતિ સેવ કરો</button></div>';
        var select = card.querySelector('select'), error = card.querySelector('.aympr-error'), save = card.querySelector('button'); select.value = r.status;
        save.onclick = async function () { save.disabled = true; error.textContent = ''; try { var updated = await window.AYMPO.updateAdminPartyRequest(r.id,select.value,r.updated_at); if (!updated) throw new Error('વિનંતી બીજા ઉપકરણ પર બદલાઈ છે. ફરી લોડ કરો.'); r.updated_at = updated.updated_at; r.status = updated.status; error.classList.add('aympr-feedback-success'); error.textContent='સેવ થયું · પાર્ટીને તરત દેખાશે'; refreshAdminInboxCount(); } catch (e) { error.classList.remove('aympr-feedback-success'); error.textContent=e.message||'સેવ થઈ શક્યું નહીં.'; } finally { save.disabled=false; } };
        content.appendChild(card);
      });
    } catch (e) { content.textContent = e.message || 'વિનંતીઓ લાવી શકાઈ નથી. Supabaseમાં migration લાગુ છે અને Admin જોડાયેલ છે તે તપાસો.'; }
  }
  /* v1.2.174 — શબ્દો, ચાલો અને અંતિમ સ્થિતિ હવે આ ફાઇલમાં નથી: બધું
     window.AYMLoanCore માંથી આવે છે (index.html). એટલે એક જ લોનને એડમિનની
     સ્ક્રીન, પાર્ટીની સ્ક્રીન અને લેજર — ત્રણે એક જ નામ આપે. */
  var LOAN_CORE = window.AYMLoanCore || null;
  var formLabels={loan_application:'લોન અરજી',guarantor_change:'જામીનદાર ફેરફાર'};
  var statusLabels=(LOAN_CORE&&LOAN_CORE.CLOUD_LABEL)||{};
  /* v1.2.169 — a decision is final. The screen offers only the moves the server
     allows, so a stale card cannot walk an approved application back to pending. */
  var FORM_FLOW=(LOAN_CORE&&LOAN_CORE.MOVES)||{};
  function formStatusOptions(status){var list=[status].concat(FORM_FLOW[status]||[]);return list.map(function(s){return '<option value="'+s+'">'+esc(statusLabels[s]||s)+'</option>';}).join('');}
  function formClosed(status){return LOAN_CORE?LOAN_CORE.isFinal(status):(status==='approved'||status==='rejected'||status==='withdrawn');}
  function loanStageLabel(row){try{return LOAN_CORE&&LOAN_CORE.stageLabel?LOAN_CORE.stageLabel(row):(statusLabels[row&&row.status]||row&&row.status||'');}catch(_){return '';}}
  /* ==================================================================
     v1.2.171 — “અરજી આવી જ નથી” એ વાક્ય હવે ત્યારે જ કહેવાય જ્યારે સર્વર પણ એ જ
     કહે. અગાઉ ખાલી યાદીનો મતલબ ફક્ત "આ સ્ક્રીન પર કંઈ નથી" હતો — સર્વર પર ત્રણ
     અરજી પડી હોય તો પણ. હવે સ્ક્રીન પોતે ગણતરી માંગે છે, ખાલી યાદી સાથે કારણ
     લખે છે, જાતે તાજી થાય છે, અને એડમિનના ફોન પર સૂચના ચાલુ છે કે નહીં એ પણ
     બતાવે છે.
     ================================================================== */
  /* ==================================================================
     v1.2.172 — પાર્ટીની ઓનલાઇન અરજી હવે લેજરની “લોન અરજીઓ” યાદીમાં પણ દેખાય.
     એ યાદી ફક્ત એડમિને પોતે બનાવેલા લોન ફોર્મ બતાવે છે; પાર્ટીની અરજી બીજા
     લેજર દ્વારા (aym_party_forms) આવે છે, એટલે અરજી બાકી હોવા છતાં યાદી
     “કોઈ લોન અરજી નથી” કહેતી. હવે એ જ યાદીની ઉપર એક કાર્ડ બતાવે છે કે
     પાર્ટી તરફથી શું આવ્યું છે — અને એ જ જગ્યાએથી નિર્ણયની સ્ક્રીન ખૂલે.
     ================================================================== */
  function loanInboxHost(){
    var list=document.getElementById('loanFormListView');
    if(!list)return null;
    var host=document.getElementById('aymprLoanInbox');
    if(!host){
      host=document.createElement('div');
      host.id='aymprLoanInbox';
      var card=list.querySelector('.card');
      if(card&&card.parentNode===list)list.insertBefore(host,card);
      else list.insertBefore(host,list.firstChild);
    }
    return host;
  }
  function loanInboxHide(host){
    if(!host)return;
    host.replaceChildren();
    host.classList.add('is-hidden');
  }
  async function paintPartyInboxCard(force){
    var host=loanInboxHost();
    if(!host)return false;
    if(typeof window.isAdmin!=='function'||!window.isAdmin()){loanInboxHide(host);return false;}
    if(!window.AYMPO||typeof window.AYMPO.listAdminPartyForms!=='function')return false;
    /* the loan list is re-rendered on every view switch: one read per half minute is
       enough, and a forced read is what the refresh button asks for */
    if(!force&&window.__aymprLoanInboxAt&&Date.now()-window.__aymprLoanInboxAt<20000&&host.querySelector('table'))return true;
    if(window.__aymprLoanInboxBusy)return false;
    window.__aymprLoanInboxBusy=true;
    try{
      var rows=await window.AYMPO.listAdminPartyForms();
      window.__aymprLoanInboxAt=Date.now();
      /* a withdrawn or rejected application is not work, and one already posted to the
         ledger is history: the card carries only what still needs the Admin */
      var list=(Array.isArray(rows)?rows:[]).filter(function(r){return r&&r.status!=='withdrawn'&&r.status!=='rejected'&&!r.applied_at;});
      var rank=function(s){return s==='pending'?0:s==='reviewing'?1:2;};
      list.sort(function(a,b){
        var d=rank(a.status)-rank(b.status);
        if(d!==0)return d;
        return String(b.created_at||'').localeCompare(String(a.created_at||''));
      });
      if(!list.length){loanInboxHide(host);return false;}
      host.classList.remove('is-hidden');
      host.replaceChildren();
      var card=document.createElement('div');card.className='card';
      var head=document.createElement('div');head.className='card-header';
      head.innerHTML='<span><span class="dot"></span> 🧾 પાર્ટી તરફથી આવેલી ઓનલાઇન અરજી<span id="aymprLoanInboxCount"></span></span>';
      var right=document.createElement('div');right.className='header-actions-right';
      var openBtn=document.createElement('button');openBtn.type='button';openBtn.className='btn';openBtn.textContent='નિર્ણય કરો';
      openBtn.onclick=function(){try{showAdminForms();}catch(_){}};
      var againBtn=document.createElement('button');againBtn.type='button';againBtn.className='btn';againBtn.textContent='🔄 તાજું કરો';
      againBtn.onclick=function(){var b=againBtn;b.disabled=true;paintPartyInboxCard(true).then(function(){b.disabled=false;},function(){b.disabled=false;});};
      right.appendChild(openBtn);right.appendChild(againBtn);head.appendChild(right);
      card.appendChild(head);
      var lead=document.createElement('div');lead.className='summary-line';
      lead.innerHTML='<span class="summary-item aympr-inbox-pending">બાકી: '+list.filter(function(r){return r.status==='pending'||r.status==='reviewing';}).length+'</span>';
      card.appendChild(lead);
      var wrap=document.createElement('div');wrap.className='table-wrapper';
      var table=document.createElement('table');
      table.innerHTML='<thead><tr><th scope="col">ફોર્મ નંબર</th><th scope="col">તારીખ</th><th scope="col">નામ</th><th scope="col">રકમ</th><th scope="col">સ્થિતિ</th></tr></thead>';
      var tbody=document.createElement('tbody');
      list.slice(0,12).forEach(function(r){
        var p=r.payload||{};
        var tr=document.createElement('tr');
        var td1=document.createElement('td');td1.innerHTML='<strong>'+esc(r.form_number||'—')+'</strong>';
        var td2=document.createElement('td');td2.textContent=new Date(r.created_at||Date.now()).toLocaleDateString('gu-IN');
        var td3=document.createElement('td');td3.textContent=r.party_name||'—';
        var td4=document.createElement('td');td4.className='amount-expense';td4.textContent='₹'+Number(p.amount||0).toLocaleString('en-IN');
        var td5=document.createElement('td');td5.textContent=statusLabels[r.status]||r.status;
        [td1,td2,td3,td4,td5].forEach(function(td){tr.appendChild(td);});
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);wrap.appendChild(table);card.appendChild(wrap);
      var note=document.createElement('div');note.className='summary-line aympr-inbox-note';
      note.textContent='આ અરજી પાર્ટીએ ઓનલાઇન મોકલી છે — “નિર્ણય કરો” દબાવો, અને મંજૂરી પછી “⚡ એક ક્લિકમાં લેજરમાં નાખો” થી લોન લેજરમાં ઊઠશે.';
      card.appendChild(note);
      host.appendChild(card);
      var count=host.querySelector('#aymprLoanInboxCount');
      if(count)count.textContent=' ('+list.length+')';
      return true;
    }catch(e){
      host.classList.remove('is-hidden');
      host.replaceChildren();
      var fail=document.createElement('div');fail.className='summary-line aympr-inbox-error';
      fail.textContent='અરજી લાવી શકાઈ નહીં — ફરી પ્રયત્ન કરો: '+((e&&e.message)||'');
      host.appendChild(fail);
      return false;
    }finally{
      window.__aymprLoanInboxBusy=false;
    }
  }
  window.aymprPaintLoanInbox=paintPartyInboxCard;

  function formsStateText(state){
    if(!state)return 'સર્વરનો જવાબ મળ્યો નહીં';
    if(state.error)return 'સર્વરનો જવાબ મળ્યો નહીં — '+state.error;
    return 'સર્વર પર: '+Number(state.awaiting||0)+' બાકી · '+Number(state.total||0)+' કુલ · '+esc(state.viewer||'');
  }
  async function adminFormsState(){
    try{
      if(!window.AYMPO||typeof window.AYMPO.adminPartyFormState!=='function')return {error:'આ વર્ઝનમાં ગણતરી ઉપલબ્ધ નથી'};
      return await window.AYMPO.adminPartyFormState();
    }catch(e){return {error:(e&&e.message)||'ગણતરી ન આવી'};}
  }
  function paintAdminFormsState(state){
    var el=document.getElementById('aymprFormsState');
    if(!el)return;
    el.textContent=formsStateText(state);
    el.classList.toggle('aympr-forms-state-ok',!!(state&&!state.error)); el.classList.toggle('aympr-forms-state-error',!(state&&!state.error));
  }
  /* the Admin's own phone: a notice can only arrive if this device is registered.
     The row says which of the three is missing — browser support, permission, or the
     subscription itself — instead of leaving a silent switch behind. */
  async function paintAdminPushRow(){
    var box=document.getElementById('aymprFormsPushOn'),label=document.getElementById('aymprFormsPushState'),kit=pushKit();
    if(!box||!label)return;
    if(!kit||!kit.supports()){
      box.disabled=true;box.checked=false;
      label.textContent=/iPhone|iPad|iPod/i.test(String((window.navigator&&window.navigator.userAgent)||''))
        ?'iPhone પર Safari → Share → “Add to Home Screen” પછી ખોલો'
        :'આ બ્રાઉઝરમાં આધાર નથી';
      return;
    }
    var st=null;
    try{st=await kit.status();}catch(e){}
    if(!st){label.textContent='તપાસી શકાયું નથી';return;}
    box.disabled=!st.supported;
    box.checked=!!(st.on&&st.subscribed);
    if(!st.supported)label.textContent='આ બ્રાઉઝરમાં આધાર નથી';
    else if(st.permission==='denied')label.textContent='બ્રાઉઝરે પરવાનગી અટકાવી છે — સેટિંગમાંથી આપો';
    else if(st.on&&st.subscribed)label.textContent='ચાલુ · '+(Number(st.devices)||1)+' ડિવાઇસ';
    else label.textContent='બંધ — ટિક કરો';
  }
  function adminFormsChrome(wrap){
    var content=wrap.querySelector('.aympr-content');
    if(!content)return;
    var bar=document.createElement('div');
    bar.className='aympr-meta';bar.id='aymprFormsBar';
    bar.innerHTML='<span id="aymprFormsState">સર્વર તપાસાય છે…</span> '+
      '<button type="button" id="aymprFormsRefresh" class="aympr-secondary">🔄 તાજું કરો</button> '+
      '<button type="button" id="aymprFormsMenu" class="aympr-secondary">⬅️ બીજા વિકલ્પો</button> '+
      '<label class="aympr-filter-toggle"><input type="checkbox" id="aymprFormsClosed"> રદ થયેલી પણ બતાવો</label>';
    content.parentNode.insertBefore(bar,content);
    var push=document.createElement('div');
    push.className='aympr-meta';push.id='aymprFormsPush';
    push.innerHTML='<label class="aympr-push-toggle"><input type="checkbox" id="aymprFormsPushOn"> 🔔 નવી અરજીની ફોન સૂચના <span id="aymprFormsPushState">…</span></label>';
    bar.parentNode.insertBefore(push,bar.nextSibling);
    wrap.querySelector('#aymprFormsRefresh').onclick=function(){this.disabled=true;try{showAdminForms();}catch(_){this.disabled=false;}};
    wrap.querySelector('#aymprFormsMenu').onclick=function(){try{openAdminRequestInbox(false);}catch(_){}};
    wrap.querySelector('#aymprFormsClosed').onchange=function(){try{showAdminForms();}catch(_){}};
    var on=wrap.querySelector('#aymprFormsPushOn');
    if(on)on.onchange=async function(){
      var box=on,label=wrap.querySelector('#aymprFormsPushState'),kit=pushKit();
      if(!kit)return;
      if(box.checked){
        box.disabled=true;if(label)label.textContent='પરવાનગી માંગવામાં આવે છે…';
        var res=null;
        try{res=await kit.enable();}catch(e){res={error:'unreachable'};}
        box.disabled=false;
        if(res&&res.error){
          box.checked=false;
          if(label)label.textContent=res.error==='denied'?'પરવાનગી આપવી પડશે':res.error==='realtime-off'?'પહેલાં તરત સિંક ચાલુ કરો':'ચાલુ થઈ શક્યું નથી';
          if(typeof window.showToast==='function')window.showToast('🔕 ફોન સૂચના ચાલુ થઈ શકી નથી');
          return;
        }
        if(typeof window.showToast==='function')window.showToast('🔔 આ ફોન પર સૂચના ચાલુ — પાર્ટી અરજી મોકલશે ત્યારે ખબર પડશે');
      }else{
        try{await kit.disable();}catch(e){}
        if(typeof window.showToast==='function')window.showToast('🔕 ફોન સૂચના બંધ');
      }
      paintAdminPushRow();
    };
    paintAdminPushRow();
    /* a list that is open while a form arrives must move on its own — but never
       under the Admin's fingers: a half-typed note or an open picker holds it back */
    if(window.__aymprFormsTimer){clearInterval(window.__aymprFormsTimer);window.__aymprFormsTimer=null;}
    window.__aymprFormsTimer=setInterval(function(){
      if(!document.getElementById('aymprFormsBar')){
        clearInterval(window.__aymprFormsTimer);window.__aymprFormsTimer=null;return;
      }
      if(document.hidden||adminFormsBusy())return;
      try{showAdminForms();}catch(_){}
    },45000);
  }
  function adminFormsBusy(){
    var active=document.activeElement;
    if(active&&active.tagName&&/^(INPUT|TEXTAREA|SELECT)$/.test(String(active.tagName)))return true;
    var notes=document.querySelectorAll('#aymPartyRequestModal textarea');
    for(var i=0;i<notes.length;i++){if(String(notes[i].value||'').trim())return true;}
    return false;
  }
  async function adminFormsEmpty(content,wrap,all,state){
    content.replaceChildren();
    var p=document.createElement('p');
    var waiting=(state&&!state.error)?Number(state.awaiting||0):-1;
    if(waiting>0){
      p.className='aympr-warning-text';
      p.textContent='⚠️ સર્વર પર '+waiting+' અરજી બાકી છે, પણ આ સ્ક્રીન તેને લાવી શકી નહીં. “🔄 તાજું કરો” દબાવો; ન આવે તો એડમિન ખાતાથી ફરી સાઇન-ઇન કરો.';
    }else if(state&&state.error){
      p.className='aympr-warning-text';
      p.textContent='અરજીઓની યાદી ન આવી અને સર્વરનો જવાબ પણ નહીં — '+state.error;
    }else if(all&&all.length){
      p.textContent='બધી અરજી પર નિર્ણય થઈ ગયો છે — “રદ થયેલી પણ બતાવો” ટિક કરો.';
    }else{
      p.textContent='હજુ કોઈ અરજી આવી નથી. પાર્ટી ફોર્મ મોકલે એટલે અહીં તરત દેખાશે.';
    }
    content.appendChild(p);
  }
  async function showAdminForms(){
    var wrap=shell('પાર્ટીની લોન અને જામીનદાર અરજીઓ'),content=wrap.querySelector('.aympr-content');content.textContent='લોડ થાય છે…';
    window.__aymprOpenScreen=showAdminForms;
    adminFormsChrome(wrap);
    var state=await adminFormsState();
    paintAdminFormsState(state);
    try{var rows=await window.AYMPO.listAdminPartyForms();
      /* a withdrawn application is history, not work: it stays one tick away */
      var closedBox=wrap.querySelector('#aymprFormsClosed'),showClosed=!!(closedBox&&closedBox.checked);
      var all=Array.isArray(rows)?rows:[];
      rows=all.filter(function(r){return showClosed||r.status!=='withdrawn';});
      content.replaceChildren();
      if(!rows.length){await adminFormsEmpty(content,wrap,all,state);return;}
      rows.forEach(function(r){try{var details=r.payload||{},loan=r.form_type==='loan_application';var lines=loan?[
        ['માંગેલી રકમ','₹ '+Number(details.amount||0).toLocaleString('en-IN')],['હેતુ',details.purpose],['સરનામું',details.address],['મોબાઇલ',details.mobile],['જામીનદાર',Array.isArray(details.guarantors)?details.guarantors.join(', '):''],['નોંધ',details.note]
      ]:[['લોન/ખાતા',details.loan_reference],['હાલના જામીનદાર',details.old_guarantor],['નવા જામીનદાર',details.new_guarantor],['મોબાઇલ',details.new_guarantor_mobile],['સરનામું',details.new_guarantor_address],['કારણ',details.reason],['નોંધ',details.note]];
      var extra=details.form_data||{},extraLabels={comNo:'ફોર્મ નંબર',date:'તારીખ',chequeNo:'ચેક નંબર',guardianName:'વાલીનું નામ',guardianMobile:'વાલીનો મોબાઇલ',occupation:'વ્યવસાય',fileFee:'ફાઇલ ચાર્જ',installments:'કુલ હપ્તા',installmentAmount:'હપ્તાની રકમ',lastAmount:'છેલ્લો હપ્તો',land:'જમીન',loanDate:'લોન પાસ તારીખ',applicantName:'અરજદાર',loanAmount:'લોન રકમ',paidInstallments:'ભરેલા હપ્તા',paidAmount:'ભરેલી રકમ',outstanding:'બાકી રકમ'};
      Object.keys(extraLabels).forEach(function(key){var value=extra[key];if(value!==undefined&&value!==null&&value!=='')lines.push([extraLabels[key],value]);});
      (loan?(extra.guarantors||[]):(extra.newGuarantors||[])).forEach(function(g,i){if(g&&g.name)lines.push(['જામીનદાર '+(i+1),[g.name,g.mobile,g.address].filter(Boolean).join(' · ')]);});
      if(!loan)(extra.oldGuarantors||[]).filter(function(g){return g&&g.replace;}).forEach(function(g,i){lines.push(['બદલવાના જૂના જામીનદાર',g.name]);});
      var appliedLine=r.applied_at
        ? '<div class="aympr-meta aympr-applied"><b>✅ લેજરમાં નાખેલી</b> · '+esc(new Date(r.applied_at).toLocaleString('gu-IN'))+'</div>'
        : (r.status==='approved'?'<div class="aympr-meta aympr-approved-pending"><b>⏳ '+(loan?'લેજરમાં નાખવાની બાકી':'મંજૂરીથી જામીન આપમેળે બદલાતા નથી — લેજર ફોર્મમાં ચકાસી લાગુ કરો')+'</b></div>':'');
      var card=document.createElement('article');card.className='aympr-card-item';card.innerHTML='<strong>'+esc(formLabels[r.form_type]||r.form_type)+'</strong><div class="aympr-meta">'+esc(r.party_name)+' · '+esc(r.party_email)+' · '+esc(new Date(r.created_at).toLocaleString('gu-IN'))+'</div>'+(r.reviewed_at?'<div class="aympr-meta">છેલ્લો નિર્ણય: '+esc(r.reviewed_by_name||'એડમિન')+' · '+esc(new Date(r.reviewed_at).toLocaleString('gu-IN'))+'</div>':'')+lines.filter(function(x){return x[1]!==undefined&&x[1]!=='';}).map(function(x){return '<div class="aympr-message"><b>'+esc(x[0])+':</b> '+esc(x[1])+'</div>';}).join('')+appliedLine+'<label>અરજીની સ્થિતિ</label><select aria-label="અરજીની સ્થિતિ">'+formStatusOptions(r.status)+'</select><label>એડમિનની નોંધ</label><textarea maxlength="2000" placeholder="પાર્ટી માટે નોંધ">'+esc(r.admin_note||'')+'</textarea><div class="aympr-error" aria-live="polite"></div><div class="aympr-actions">'+(loan&&r.status==='approved'&&!r.applied_at?'<button type="button" data-apply-loan>⚡ એક ક્લિકમાં લેજરમાં નાખો</button>':'')+'<button type="button" data-open-ledger>📄 લેજર ફોર્મમાં ખોલો</button><button type="button" data-save-status>સ્થિતિ સેવ કરો</button></div><div class="aympr-meta">મંજૂર કર્યા પછી “⚡ એક ક્લિકમાં લેજરમાં નાખો” દબાવો — લોન સીધી લેજરમાં ઊઠશે.</div>';
      var select=card.querySelector('select'),note=card.querySelector('textarea'),error=card.querySelector('.aympr-error'),openLedger=card.querySelector('[data-open-ledger]'),save=card.querySelector('[data-save-status]');select.value=r.status;
      if(formClosed(r.status)){select.disabled=true;note.disabled=true;if(save){save.disabled=true;save.textContent='નિર્ણય પૂરો થયો';}}if(openLedger)openLedger.onclick=function(){closeModal();openApplicationInLedger(r);};
      var applyLoan=card.querySelector('[data-apply-loan]');if(applyLoan)applyLoan.onclick=function(){applyApprovedForm(r,applyLoan,error);};
      save.onclick=async function(){save.disabled=true;error.textContent='';try{await window.AYMPO.updateAdminPartyForm(r.id,select.value,note.value,r.updated_at);error.classList.add('aympr-feedback-success');error.textContent='સેવ થયું · પાર્ટીને તરત દેખાશે';refreshAdminInboxCount();openLedgerAfterApproval(r,select.value);}catch(e){error.classList.remove('aympr-feedback-success');error.textContent=e.message||'સેવ થઈ શક્યું નહીં.';}finally{save.disabled=false;}};content.appendChild(card);}catch(rowError){/* one unreadable application must not empty the whole inbox: the Admin sees
   which one failed and can still decide the rest */var failed=document.createElement('article');failed.className='aympr-card-item';failed.textContent='આ અરજી વાંચી શકાઈ નહીં — '+(rowError&&rowError.message||'અજાણી ભૂલ')+' · '+(r&&r.form_type||'')+' · '+String((r&&r.id)||'').slice(0,8);content.appendChild(failed);}});
    }catch(e){content.textContent=e.message||'અરજીઓ લાવી શકાઈ નથી. Supabase migration અને Admin જોડાણ તપાસો.';}
  }
  function makeInviteToken(){var bytes=new Uint8Array(32);crypto.getRandomValues(bytes);return Array.from(bytes).map(function(b){return b.toString(16).padStart(2,'0');}).join('');}
  async function inviteDigest(token){var hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));return Array.from(new Uint8Array(hash)).map(function(b){return b.toString(16).padStart(2,'0');}).join('');}
  async function createPartyInvite(){
    var wrap=shell('નવી Party માટે રજિસ્ટ્રેશન લિંક'),content=wrap.querySelector('.aympr-content');content.textContent='સુરક્ષિત લિંક બનાવાઈ રહી છે…';
    try{
      if(!window.AYMPO||!window.AYMPO.createPartyRegistrationInvite)throw new Error('નવી સુવિધા માટે app refresh કરો.');
      var token=makeInviteToken(),expires=await window.AYMPO.createPartyRegistrationInvite(await inviteDigest(token));
      var link=new URL(location.href);link.search='';link.hash='';link.searchParams.set('party_invite',token);
      content.innerHTML='<p>આ લિંક એક જ Partyને share કરો. Party પોતાનું નામ, મોબાઇલ અને વિગતો ભરીને ઈમેલ OTP verify કરશે. પછી તેની વિગતો Admin ledgerમાં સીધી સેવ થશે અને Admin app online/Auto Sync ચાલુ હોય ત્યારે આપમેળે દેખાશે. આ લિંક એક રજિસ્ટ્રેશન માટે અને 1 વર્ષ સુધી માન્ય છે. નવી લિંક બનાવશો તો હાલની લિંક બંધ થશે.</p><label for="aymprInviteUrl">Party registration link</label><input id="aymprInviteUrl" readonly value="'+esc(link.href)+'"><div class="aympr-meta">સમાપ્તિ: '+esc(new Date(expires).toLocaleDateString('gu-IN'))+'</div><div class="aympr-error" aria-live="polite"></div><div class="aympr-actions"><button type="button" data-copy>લિંક copy કરો</button></div>';
      content.querySelector('[data-copy]').onclick=async function(){try{await navigator.clipboard.writeText(link.href);content.querySelector('.aympr-error').classList.add('aympr-feedback-success');content.querySelector('.aympr-error').textContent='લિંક copy થઈ ગઈ.';}catch(_){var input=content.querySelector('#aymprInviteUrl');input.focus();input.select();content.querySelector('.aympr-error').textContent='લિંક પસંદ કરી છે—Copy કરો.';}};
    }catch(e){content.innerHTML='<div class="aympr-error" aria-live="polite"></div>';content.querySelector('.aympr-error').textContent=e.message||'Invite link બનાવી શકાઈ નથી. Supabase migration અને Admin login તપાસો.';}
  }

  /* ---- Admin helpers: live inbox badge + one-click "open in ledger form" -- */
  async function refreshAdminInboxCount() {
    try {
      if (!window.AYMPO) return;
      var pending = 0, open = 0, measured = false;
      if (typeof window.AYMPO.countAdminPartyInbox === 'function') {
        var counts = await window.AYMPO.countAdminPartyInbox();
        if (counts) { pending = Number(counts.forms || 0); open = Number(counts.requests || 0); measured = true; }
      }
      if (!measured) {
        if (!window.AYMPO.listAdminPartyForms || !window.AYMPO.listAdminPartyRequests) return;
        var forms = await window.AYMPO.listAdminPartyForms();
        var reqs = await window.AYMPO.listAdminPartyRequests();
        pending = (forms || []).filter(function (r) { return r.status === 'pending' || r.status === 'reviewing'; }).length;
        open = (reqs || []).filter(function (r) { return r.status === 'new'; }).length;
      }
      window.aymAdminInboxCount = pending + open;
      mount();
      nsPaintAdminInboxBadge();
      /* the same number, on the icon: an installed PWA has no other way to say "still waiting"
         once the tab is closed, and opening the inbox clears it again below */
      try { if (window.aymPushNotify) window.aymPushNotify.badge(pending + open); } catch (_) {}
    } catch (_) {}
  }
  /* The Admin's Home tile badge is the only signal that a Party is waiting, and it
     used to move only when the inbox itself was opened — so a Party could send and
     the Admin would never know. The count is now refreshed on the same mount tick
     that paints it, at most every 30 seconds. */
  var inboxCountAt = 0, inboxCountBusy = false;
  function scheduleAdminInboxCount() {
    if (!(window.isAdmin && window.isAdmin())) return;
    var now = Date.now();
    if (inboxCountBusy || now - inboxCountAt < 30000) return;
    inboxCountAt = now; inboxCountBusy = true;
    try { refreshAdminInboxCount().then(function () { inboxCountBusy = false; }, function () { inboxCountBusy = false; }); }
    catch (_) { inboxCountBusy = false; }
  }
  /* ---- the Admin's half of "live" -------------------------------------------
     A Party's message, request or loan application is not part of the ledger, so
     the ledger's own 3.5s peek never notices it: the Admin stayed blind until the
     requests card was opened. Two counts (a few bytes each) are asked every four
     seconds, and immediately when the realtime channel rings. The badge and the
     open screens only move when the answer really changed, so nothing is redrawn
     on a quiet phone. */
  var adminLiveSig = '', adminLiveAt = 0, adminLiveBusy = false;
  function paintAdminWaiting(total) {
    try {
      window.aymAdminInboxCount = total;
      mount();
      nsPaintAdminInboxBadge();
      if (window.aymPushNotify && typeof window.aymPushNotify.badge === 'function') window.aymPushNotify.badge(total);
    } catch (_) {}
  }
  function refreshOpenAdminScreen() {
    try {
      if (typeof window.__aymprOpenScreen === 'function') window.__aymprOpenScreen();
    } catch (_) {}
  }
  async function adminLiveTick(force) {
    try {
      if (!(window.isAdmin && window.isAdmin())) return false;
      if (!window.AYMPO || typeof window.AYMPO.countAdminPartyInbox !== 'function') return false;
      if (document.hidden && !force) return false;
      if (adminLiveBusy) return false;
      var now = Date.now();
      if (!force && now - adminLiveAt < 4000) return false;
      adminLiveAt = now; adminLiveBusy = true;
      try {
        var counts = await window.AYMPO.countAdminPartyInbox();
        if (!counts) return false;
        var total = Number(counts.forms || 0) + Number(counts.requests || 0);
        if (total !== Number(window.aymAdminInboxCount || 0)) paintAdminWaiting(total);
        var sig = String(counts.forms || 0) + ':' + String(counts.requests || 0);
        if (sig === adminLiveSig) return false;
        var first = !adminLiveSig;
        adminLiveSig = sig;
        if (first) return false;              /* the first read is the baseline */
        refreshOpenAdminScreen();
        try { if (window.aymRefreshPartyReqFeed) window.aymRefreshPartyReqFeed(true); } catch (_) {}
        return true;
      } finally { adminLiveBusy = false; }
    } catch (_) { adminLiveBusy = false; return false; }
  }
  window.aymAdminPartyBeat = function (force) { return adminLiveTick(force !== false); };
  function firstText() {
    for (var i = 0; i < arguments.length; i++) {
      var v = arguments[i];
      if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
    }
    return '';
  }
  /* LOAN_PLANS lives inside the ledger's own scope and never reaches this file, so
     the ledger lends the lookup: without it every application opened with no slab
     chosen and the form refused to save with "લોન સ્લેબ પસંદ કરો". */
  function planIndexForAmount(amount) {
    try {
      if (LOAN_CORE && LOAN_CORE.planIndexForAmount) return LOAN_CORE.planIndexForAmount(amount);
      if (typeof window.aymLoanPlanIndexForAmount === 'function') return window.aymLoanPlanIndexForAmount(amount);
      var plans = (typeof LOAN_PLANS !== 'undefined' && Array.isArray(LOAN_PLANS)) ? LOAN_PLANS : [];
      var want = Number(amount || 0);
      if (!want || !plans.length) return -1;
      return plans.findIndex(function (pl) { return Number(pl.amount) === want; });
    } catch (_) { return -1; }
  }
  function fill(id, value) {
    var el = document.getElementById(id);
    if (!el) return false;
    if (value === undefined || value === null) return false;
    el.value = String(value);
    return true;
  }
  /* Approving is half the job: the money reaches the Party's account only when the
     ledger entry is accepted. So the approval itself opens the prefilled form —
     the Admin never has to walk to a second menu and find the same application
     again. */
  /* Approving an application is the whole job now: the ledger books the loan in
     the same tap and the cloud row is marked, so nothing is typed twice. If the
     ledger cannot book it (no matching slab, or the ledger is not open yet) the
     old, safe road stays: open the prefilled form for the Admin to finish. */
  function openLedgerAfterApproval(row, status) {
    if (!row || row.form_type !== 'loan_application' || status !== 'approved') return;
    setTimeout(function () {
      try { closeModal(); } catch (_) {}
      /* v1.2.173 — the card still carried the old "pending", so the booking refused
         it and the Admin silently got a blank form instead of a loan in the ledger.
         The decision he just made is what the ledger is asked to honour. */
      var approved = row;
      try { approved = Object.assign({}, row, { status: 'approved' }); } catch (_) {}
      var booked = null;
      try { booked = (typeof window.aymApplyPartyForm === 'function') ? window.aymApplyPartyForm(approved) : null; } catch (_) { booked = null; }
      var entryId = booked && booked.entryId ? booked.entryId : '';
      if (!entryId && booked && booked.error === 'already' && typeof window.aymprBookedLoanFor === 'function') {
        var known = window.aymprBookedLoanFor(row.id);
        entryId = (known && known.entryId) || '';
      }
      if (entryId) {
        Promise.resolve(window.AYMPO.markPartyFormApplied(row.id, entryId)).then(function () {
          if (typeof window.showToast === 'function') window.showToast('✅ મંજૂર લોન લેજરમાં નાખી — પાર્ટીને દેખાશે');
          try { showAdminForms(); } catch (_) {}
        }).catch(function () {
          if (typeof window.showToast === 'function') window.showToast('⚠️ લેજરમાં નાખી પણ ક્લાઉડ પર નોંધ ન થઈ — “લેજરમાં નાખો” ફરી દબાવો');
          try { showAdminForms(); } catch (_) {}
        });
        return;
      }
      /* the ledger could not post it by itself (no matching slab, say): the form
         opens filled so the Admin can finish it by hand */
      try { openApplicationInLedger(approved); } catch (_) {}
    }, 150);
  }

  /* the same booking, but started by hand from an approved application's card */
  async function applyApprovedForm(row, btn, errorEl) {
    var label = '⚡ એક ક્લિકમાં લેજરમાં નાખો';
    if (btn) { btn.disabled = true; btn.textContent = 'લેજરમાં નાખાઈ રહી છે…'; }
    try {
      if (typeof window.aymApplyPartyForm !== 'function') throw new Error('લેજર હજી તૈયાર નથી — પેજ ફરી ખોલો.');
      var booked = window.aymApplyPartyForm(row);
      /* the ledger already carries this application (an earlier tap whose cloud
         mark failed): repair the mark instead of booking a second loan */
      if (booked && booked.ok === false && booked.error === 'already') {
        var known = (typeof window.aymprBookedLoanFor === 'function' ? window.aymprBookedLoanFor(row.id) : null) || booked;
        if (known && known.entryId) {
          await window.AYMPO.markPartyFormApplied(row.id, known.entryId);
          if (typeof window.showToast === 'function') window.showToast('✅ લોન પહેલેથી લેજરમાં છે — ક્લાઉડ પર પણ નોંધાઈ');
          try { closeModal(); } catch (_) {}
          try { showAdminForms(); } catch (_) {}
          return;
        }
      }
      if (!booked || !booked.ok || !booked.entryId) throw new Error((booked && booked.message) || 'લોન લેજરમાં નાખી શકાઈ નથી.');
      await window.AYMPO.markPartyFormApplied(row.id, booked.entryId);
      if (typeof window.showToast === 'function') window.showToast('✅ મંજૂર લોન લેજરમાં નાખી — પાર્ટીને દેખાશે');
      try { closeModal(); } catch (_) {}
      try { showAdminForms(); } catch (_) {}
    } catch (err) {
      if (btn) { btn.disabled = false; btn.textContent = label; }
      if (errorEl) { errorEl.classList.remove('aympr-feedback-success'); errorEl.textContent = (err && err.message) || 'લેજરમાં નાખી શકાયું નહીં.'; }
      if (typeof window.showToast === 'function') window.showToast((err && err.message) || 'લેજરમાં નાખી શકાયું નહીં.');
    }
  }

  /* The loan is in the books: the Party's own application now says so instead of
     standing at "approved" for ever, so he never has to wonder whether the money
     is in his account. */
  window.aymprLoanBooked = async function (partyId, loan) {
    try {
      if (typeof window.isAdmin !== 'function' || !window.isAdmin()) return false;
      if (!window.AYMPO || typeof window.AYMPO.listAdminPartyForms !== 'function') return false;
      var rows = await window.AYMPO.listAdminPartyForms();
      var name = String((loan && loan.name) || '').trim().toLowerCase();
      var one = String((loan && loan.formId) || '');
      var mine = (rows || []).filter(function (f) {
        if (f.form_type !== 'loan_application' || f.status !== 'approved') return false;
        /* an entry booked from a known application speaks to that row alone; the
           name fallback is only for a loan the Admin filled in by hand */
        if (one) return String(f.id || '') === one;
        if (String(f.party_ref || '') === String(partyId || '')) return true;
        return !!name && String(f.party_name || '').trim().toLowerCase() === name;
      });
      if (!mine.length) return false;
      var note = '✅ લોન લેજરમાં ઉમેરાઈ' +
        (loan && loan.comNo ? ' · ફોર્મ ' + loan.comNo : '') +
        (loan && loan.amount ? ' · ₹ ' + Number(loan.amount).toLocaleString('en-IN') : '') +
        (loan && loan.date ? ' · ' + new Date(loan.date).toLocaleDateString('gu-IN') : '') +
        '. હવે હપ્તા “લોન” વિભાગમાં દેખાશે.';
      var done = 0;
      for (var i = 0; i < mine.length; i++) {
        try { await window.AYMPO.updateAdminPartyForm(mine[i].id, 'approved', note, mine[i].updated_at); done++; } catch (_) {}
        /* v1.2.173 — the loan is in the books; saying so only in a note left the
           application standing at “લેજરમાં નાખવાની બાકી” and invited a second loan */
        try {
          if (typeof window.AYMPO.markPartyFormApplied === 'function' && loan && loan.entryId) {
            await window.AYMPO.markPartyFormApplied(mine[i].id, loan.entryId);
          }
        } catch (_) {}
      }
      if (done) { try { refreshAdminInboxCount(); } catch (_) {} }
      return done > 0;
    } catch (e) { return false; }
  };

  /* One place turns a Party's application into the ledger's own loan-form shape:
     the Admin opening it by hand and the one-tap posting of an approved
     application must never drift apart. */
  function loanFormFromApplication(row) {
    if (!row || row.form_type !== 'loan_application') return null;
    var d = row.payload || {}, fd = d.form_data || {};
    var guarantors = Array.isArray(fd.guarantors) ? fd.guarantors : (Array.isArray(d.guarantor_details) ? d.guarantor_details : []);
    var names = Array.isArray(d.guarantors) ? d.guarantors : [];
    var amount = d.amount;
    return {
      comNo: firstText(fd.comNo, d.application_number),
      date: firstText(fd.date, d.date),
      fileFee: Number(fd.fileFee || 0),
      chequeNo: firstText(fd.chequeNo),
      guardianName: firstText(fd.guardianName, d.guardian_name),
      guardianMobile: firstText(fd.guardianMobile),
      borrowerName: firstText(row.party_name, d.applicant_name, d.borrower_name),
      address: firstText(d.address),
      borrowerMobile: firstText(d.mobile),
      occupation: firstText(fd.occupation, d.occupation),
      reason: firstText(d.purpose),
      photo: null,
      signature: fd.signature && Array.isArray(fd.signature.s) ? fd.signature : null,
      // Saved indexes can change when the administrator reorders slabs. Resolve the requested amount again.
      planIdx: typeof planIndexForAmount === 'function' ? planIndexForAmount(amount) : -1,
      guarantors: guarantors.length
        ? guarantors.map(function (g) { return { name: firstText(g && g.name), mobile: firstText(g && g.mobile), address: firstText(g && g.address) }; })
        : names.filter(Boolean).map(function (n) { return { name: String(n), mobile: '', address: '' }; }),
      land: firstText(fd.land),
      /* the cloud row this came from, so the mark afterwards names one application */
      cloudFormId: String(row.id || '')
    };
  }
  window.aymprLoanFormFromApplication = loanFormFromApplication;

  function openApplicationInLedger(row) {
    if (typeof window.sidebarAction !== 'function') return showToast('⚠️ પહેલા મુખ્ય menu ખોલો');
    var d = row.payload || {}, fd = d.form_data || {};
    if (row.form_type === 'loan_application') {
      window.sidebarAction('loanForm');
      if (typeof window.startNewLoanForm === 'function') window.startNewLoanForm();
      setTimeout(function () {
        var form = loanFormFromApplication(row);
        if (!form) return;
        if (typeof window.loadLoanFormIntoUI === 'function') {
          window.loadLoanFormIntoUI(form);
          /* the editor keeps the cloud row it came from and the strokes the Party
             drew: saving must not turn this application into an anonymous loan */
          try {
            if (window.editingLoanForm) {
              window.editingLoanForm.cloudFormId = String(row.id || '');
              if (form.signature) window.editingLoanForm.signature = form.signature;
            }
          } catch (_) {}
          if (typeof showToast === 'function') showToast('📄 અરજી લેજર ફોર્મમાં ખુલી — તપાસીને સેવ કરો');
        } else if (typeof showToast === 'function') {
          showToast('⚠️ ફોર્મ ભરાઈ શક્યું નહીં — પેજ ફરી ખોલો');
        }
      }, 120);
      return;
    }
    var records = window.LedgerRuntime && window.LedgerRuntime.read('moduleRecords') || [];
    var record = records.find(function (r) { return r && String(r.id) === firstText(fd.loanRecordId); });
    if (!row.party_ref || !record || String(record.partyId) !== String(row.party_ref)) {
      if (typeof showToast === 'function') showToast('⚠️ અરજીની પાર્ટી અને લોન મેળ ખાતાં નથી — સિંક કરીને તપાસો');
      return;
    }
    window.sidebarAction('guarantorChange');
    if (typeof window.startNewGuarantorChangeForm === 'function') window.startNewGuarantorChangeForm();
    setTimeout(function () {
      var recId = firstText(fd.loanRecordId);
      var sel = document.getElementById('gcLoanSelect');
      if (sel && recId) {
        sel.value = recId;
        if (typeof window.onGcLoanSelect === 'function') window.onGcLoanSelect();
      }
      /* v1.2.173 — the guarantor slots are drawn from the editor's own form, so
         typing into ids that do not exist yet filled nothing at all. The form is
         loaded the same way the ledger loads its own, then the slots appear. */
      var fresh = (Array.isArray(fd.newGuarantors) ? fd.newGuarantors : []).filter(function (g) { return g && g.name; });
      var mobiles = String(d.new_guarantor_mobile || '').split(/[,\n]/).map(function (v) { return v.trim(); });
      var addresses = String(d.new_guarantor_address || '').split('|').map(function (v) { return v.trim(); });
      var replacements = fresh.length ? fresh.map(function (g, i) {
        return { name: g.name || '', mobile: (g.mobile || mobiles[i] || '').trim(), address: (g.address || addresses[i] || '').trim() };
      }) : String(d.new_guarantor || '').split(',').map(function (n, i) {
        return { name: n.trim(), mobile: (mobiles[i] || '').trim(), address: (addresses[i] || '').trim() };
      }).filter(function (g) { return g.name; });
      var hasDetailedOld = Array.isArray(fd.oldGuarantors) && fd.oldGuarantors.length > 0;
      var oldOnes = (hasDetailedOld ? fd.oldGuarantors : String(d.old_guarantor || '').split(',')
        .map(function (n) { return { name: n.trim() }; }).filter(function (g) { return g.name; }))
        .map(function (g) { return { name: firstText(g && g.name), mobile: firstText(g && g.mobile), address: firstText(g && g.address), replace: hasDetailedOld ? !!g.replace : true }; });
      var paint = function () {
        var editor = window.editingGcForm;
        if (!editor) {
          if (typeof showToast === 'function') showToast('⚠️ ફોર્મ ભરાઈ શક્યું નહીં — પેજ ફરી ખોલો');
          return;
        }
        editor.comNo = firstText(fd.comNo, d.loan_reference);
        editor.date = firstText(fd.date, d.date);
        editor.loanRecordId = recId;
        editor.reason = firstText(d.reason, fd.reason);
        editor.applicantName = firstText(d.applicant_name, fd.applicantName, row.party_name);
        if (oldOnes.length) editor.oldGuarantors = oldOnes;
        editor.newGuarantors = replacements;
        if (typeof window.loadGcFormIntoUI === 'function') window.loadGcFormIntoUI(editor);
        if (typeof showToast === 'function') showToast('🔁 જામીનદાર ફેરફાર ફોર્મમાં અરજી ભરાઈ — તપાસીને સેવ કરો');
      };
      if (window.editingGcForm) paint(); else setTimeout(paint, 260);
    }, 160);
  }
  function nsPaintAdminInboxBadge(){
    try {
      var count = Number(window.aymAdminInboxCount || 0);
      var tiles = document.querySelectorAll('[data-ns-task="partyRequests"]');
      for (var i = 0; i < tiles.length; i++) {
        var badge = tiles[i].querySelector('[data-ns-task-badge]');
        if (badge) { badge.textContent = count > 0 ? String(count) : ''; badge.classList.toggle('is-hidden', count <= 0); }
        if (tiles[i].classList && tiles[i].classList.toggle) tiles[i].classList.toggle('ns-task-alert', count > 0);
      }
    } catch (_) {}
  }
  async function openAdminRequestInbox(autoOpen){
    var wrap=shell('પાર્ટી અરજીઓ'),content=wrap.querySelector('.aympr-content');content.innerHTML='<p>પાર્ટી તરફથી આવેલ અરજીઓ જુઓ અથવા નવી Party માટે રજિસ્ટ્રેશન લિંક બનાવો.</p><div class="aympr-actions aympr-actions-start"><button type="button" data-open-invite>નવી Party રજિસ્ટ્રેશન લિંક</button><button type="button" data-open-forms>લોન / જામીન ફોર્મ</button><button type="button" class="aympr-secondary" data-open-requests>સામાન્ય વિનંતીઓ</button><button type="button" class="aympr-secondary" data-open-reviewers>અરજી ચકાસવાની સત્તા</button></div>';wrap.querySelector('[data-open-invite]').onclick=createPartyInvite;wrap.querySelector('[data-open-forms]').onclick=showAdminForms;wrap.querySelector('[data-open-requests]').onclick=showAdminInbox;wrap.querySelector('[data-open-reviewers]').onclick=showReviewerAdmin;
    /* a loan application waiting for a decision is the one thing an Admin must
       not miss: the count is written on both buttons the moment this opens */
    try{
      var counts=window.AYMPO&&window.AYMPO.countAdminPartyInbox?await window.AYMPO.countAdminPartyInbox():null;
      if(counts){
        var formsBtn=wrap.querySelector('[data-open-forms]'),reqBtn=wrap.querySelector('[data-open-requests]');
        if(formsBtn&&counts.forms)formsBtn.textContent='લોન / જામીન ફોર્મ · '+counts.forms;
        if(reqBtn&&counts.requests)reqBtn.textContent='સામાન્ય વિનંતીઓ · '+counts.requests;
        /* an application waiting for a decision is the reason this screen exists:
           the Admin should land on it, not on a menu that asks him to find it */
        if(autoOpen!==false&&Number(counts.forms)>0){try{showAdminForms();}catch(_){}}
      }
    }catch(_){}
  }

  /* ---- the reviewing job the Admin hands to a member ------------------------
     A reviewer is an ordinary Party with a flag on his membership. He sees every
     loan and guarantor application of the ledger, decides it, and never touches
     the ledger itself: the loan entry stays the Admin's work, which the screen
     says in as many words. */
  function reviewerDetails(row) {
    var d = row.payload || {}, fd = d.form_data || {};
    if (row.form_type === 'loan_application') {
      return [
        ['માંગેલી રકમ', d.amount ? '₹ ' + Number(d.amount).toLocaleString('en-IN') : ''],
        ['હેતુ', d.purpose],
        ['સરનામું', d.address],
        ['મોબાઇલ', d.mobile],
        ['જામીનદાર', Array.isArray(d.guarantors) ? d.guarantors.join(', ') : ''],
        ['ફોર્મ નંબર', fd.comNo || d.application_number]
      ];
    }
    return [
      ['લોન / ખાતા', d.loan_reference],
      ['હાલના જામીનદાર', d.old_guarantor],
      ['નવા જામીનદાર', d.new_guarantor],
      ['નવા જામીનદારનો મોબાઇલ', d.new_guarantor_mobile],
      ['કારણ', d.reason]
    ];
  }
  async function showReviewerInbox() {
    var wrap = shell('લોન / જામીન અરજીઓ — નિર્ણય'), content = wrap.querySelector('.aympr-content');
    content.textContent = 'અરજીઓ લવાઈ રહી છે…';
    window.__aymprOpenScreen = showReviewerInbox;
    try {
      var rows = await window.AYMPO.listReviewForms();
      var actions = wrap.querySelector('.aympr-actions');
      if (actions && !wrap.querySelector('#aymprReviewRefresh')) {
        actions.insertAdjacentHTML('afterbegin', '<button type="button" class="aympr-secondary" id="aymprReviewRefresh">🔄 તાજું કરો</button>');
        wrap.querySelector('#aymprReviewRefresh').onclick = function () {
          this.disabled = true;
          try { showReviewerInbox(); } catch (_) { this.disabled = false; }
        };
        /* an Admin may decide while the reviewer is reading: coming back to the
           tab must not show him yesterday's list — but only while the screen is
           still open, and the listener leaves with it. */
        window.removeEventListener('focus', reviewerFocusRefresh);
        window.addEventListener('focus', reviewerFocusRefresh);
      }
      content.replaceChildren();
      var lead = document.createElement('p');
      lead.className = 'aympr-meta';
      lead.textContent = 'તમને આ લેજરની અરજી ચકાસવાની સત્તા એડમિને આપી છે. તમે અરજી મંજૂર કે નામંજૂર કરી શકો — લોનની એન્ટ્રી એડમિન લેજરમાં કરશે.';
      content.appendChild(lead);
      if (!rows.length) {
        var empty = document.createElement('p');
        empty.textContent = 'હજુ કોઈ અરજી આવી નથી.';
        content.appendChild(empty);
        return;
      }
      var labels = { pending: 'નવી', reviewing: 'તપાસમાં', approved: 'મંજૂર', rejected: 'નામંજૂર' };
      rows.forEach(function (r) {
        try {
          var card = document.createElement('article');
          card.className = 'aympr-card-item';
          var head = document.createElement('strong');
          head.textContent = (r.form_type === 'loan_application' ? '💰 લોન અરજી' : '🔁 જામીનદાર ફેરફાર') + ' — ' + (labels[r.status] || r.status);
          card.appendChild(head);
          var who = document.createElement('div');
          who.className = 'aympr-meta';
          who.textContent = (r.party_name || '') + ' · ' + new Date(r.created_at).toLocaleString('gu-IN');
          card.appendChild(who);
          reviewerDetails(r).forEach(function (pair) {
            if (pair[1] === undefined || pair[1] === null || pair[1] === '') return;
            var line = document.createElement('div');
            line.className = 'aympr-message';
            var b = document.createElement('b');
            b.textContent = pair[0] + ': ';
            line.appendChild(b);
            line.appendChild(document.createTextNode(String(pair[1])));
            card.appendChild(line);
          });
          if (r.reviewed_at) {
            var last = document.createElement('div');
            last.className = 'aympr-meta';
            last.textContent = 'છેલ્લો નિર્ણય: ' + (r.reviewed_by_name || 'એડમિન') + ' · ' + new Date(r.reviewed_at).toLocaleString('gu-IN');
            card.appendChild(last);
          }
          var selectLabel = document.createElement('label');
          selectLabel.textContent = 'નિર્ણય';
          card.appendChild(selectLabel);
          var select = document.createElement('select');
          select.setAttribute('aria-label', 'અરજીનો નિર્ણય');
          [r.status].concat(FORM_FLOW[r.status] || []).forEach(function (value) {
            var o = document.createElement('option');
            o.value = value; o.textContent = statusLabels[value] || value;
            select.appendChild(o);
          });
          select.value = r.status;
          card.appendChild(select);
          var noteLabel = document.createElement('label');
          noteLabel.textContent = 'પાર્ટી માટે નોંધ';
          card.appendChild(noteLabel);
          var note = document.createElement('textarea');
          note.maxLength = 2000;
          note.placeholder = 'નિર્ણયનું કારણ કે ટીપ્પણી';
          note.value = r.admin_note || '';
          card.appendChild(note);
          var msg = document.createElement('div');
          msg.className = 'aympr-error';
          msg.setAttribute('aria-live', 'polite');
          card.appendChild(msg);
          var actions = document.createElement('div');
          actions.className = 'aympr-actions';
          var save = document.createElement('button');
          save.type = 'button';
          save.textContent = formClosed(r.status) ? 'નિર્ણય પૂરો થયો' : 'નિર્ણય સેવ કરો';
          if (formClosed(r.status)) { select.disabled = true; save.disabled = true; }
          actions.appendChild(save);
          card.appendChild(actions);
          save.onclick = async function () {
            save.disabled = true; msg.textContent = '';
            try {
              await window.AYMPO.decideReviewForm(r.id, select.value, note.value);
              msg.classList.add('aympr-feedback-success');
              msg.textContent = 'સેવ થયું · પાર્ટીને તરત દેખાશે';
              /* the header of the card carries the status, so it is re-read rather
                 than guessed: a second reviewer may have moved it meanwhile */
              setTimeout(function () { try { showReviewerInbox(); } catch (_) {} }, 700);
            } catch (error) {
              msg.classList.remove('aympr-feedback-success');
              msg.textContent = (error && error.message) || 'નિર્ણય સેવ થયો નથી.';
            } finally { save.disabled = false; }
          };
          content.appendChild(card);
        } catch (rowError) { /* one unreadable row must not empty the list */ }
      });
    } catch (error) {
      content.textContent = (error && error.message) || 'અરજીઓ લાવી શકાઈ નથી.';
    }
  }
  function reviewerFocusRefresh() {
    if (!document.getElementById(modalId)) { window.removeEventListener('focus', reviewerFocusRefresh); return; }
    try { showReviewerInbox(); } catch (_) {}
  }
  window.aymReviewerOpen = showReviewerInbox;

  /* ---- the Admin's side: who may review ------------------------------------ */
  async function showReviewerAdmin() {
    var wrap = shell('અરજી ચકાસવાની સત્તા'), content = wrap.querySelector('.aympr-content');
    content.textContent = 'યાદી લવાઈ રહી છે…';
    try {
      var rows = await window.AYMPO.listReviewers();
      content.innerHTML = '<p>જેને અરજી ચકાસવાની સત્તા આપવી હોય તેનો મોબાઇલ કે ઈમેલ લખો. તે વ્યક્તિ પાર્ટી તરીકે લોગિન કરે એટલે તેને “અરજી ચકાસો” ટાઇલ દેખાશે — લેજરનો હિસાબ એને દેખાશે નહીં.</p>' +
        '<label for="aymprReviewerContact">મોબાઇલ અથવા ઈમેલ</label><input id="aymprReviewerContact" type="text" placeholder="9876543210 કે name@gmail.com">' +
        '<div class="aympr-error" aria-live="polite"></div>' +
        '<div class="aympr-actions"><button type="button" data-grant>સત્તા આપો</button></div>' +
        '<div data-list></div>';
      var input = content.querySelector('#aymprReviewerContact');
      var msg = content.querySelector('.aympr-error');
      var list = content.querySelector('[data-list]');
      var paint = function (items) {
        list.replaceChildren();
        var title = document.createElement('p');
        title.innerHTML = '<b>હાલ સત્તા ધરાવે છે</b>';
        list.appendChild(title);
        if (!items.length) { var none = document.createElement('p'); none.className = 'aympr-meta'; none.textContent = 'કોઈ નહીં.'; list.appendChild(none); return; }
        items.forEach(function (item) {
          var card = document.createElement('article');
          card.className = 'aympr-card-item';
          var name = document.createElement('strong');
          name.textContent = item.name || '(નામ નથી)';
          card.appendChild(name);
          var meta = document.createElement('div');
          meta.className = 'aympr-meta';
          meta.textContent = (item.email || '') + (item.can_review ? ' · સત્તા ચાલુ' : ' · નિર્ણય લીધો છે');
          card.appendChild(meta);
          if (item.can_review) {
            var actions = document.createElement('div');
            actions.className = 'aympr-actions';
            var off = document.createElement('button');
            off.type = 'button';
            off.className = 'aympr-secondary';
            off.textContent = 'સત્તા પાછી લો';
            off.onclick = async function () {
              off.disabled = true;
              try { await window.AYMPO.setPartyReviewer(item.email || item.party_ref, false); showReviewerAdmin(); }
              catch (error) { off.disabled = false; msg.textContent = (error && error.message) || 'સત્તા પાછી લેવાઈ નથી.'; }
            };
            actions.appendChild(off);
            card.appendChild(actions);
          }
          list.appendChild(card);
        });
      };
      paint(rows);
      content.querySelector('[data-grant]').onclick = async function () {
        var button = this;
        button.disabled = true; msg.textContent = '';
        try {
          var result = await window.AYMPO.setPartyReviewer(String(input.value || '').trim(), true);
          msg.classList.add('aympr-feedback-success');
          msg.textContent = '✅ સત્તા આપી દીધી' + (result && result.name ? ' — ' + result.name : '');
          input.value = '';
          paint(await window.AYMPO.listReviewers());
        } catch (error) {
          msg.classList.remove('aympr-feedback-success');
          msg.textContent = (error && error.message) || 'સત્તા આપી શકાઈ નથી.';
        } finally { button.disabled = false; }
      };
    } catch (error) {
      content.textContent = (error && error.message) || 'યાદી લાવી શકાઈ નથી.';
    }
  }

  function mount() {
    if (!window.AYMPO) return;
    // Remove the duplicate fixed launcher; the dashboard already has the form tasks.
    document.querySelectorAll('button,a,[role="button"]').forEach(function (el) {
      var label = String(el.innerText || el.getAttribute('aria-label') || '').trim();
      if (!/ઓનલાઇન\s*ફોર્મ|ઓનલાઈન\s*ફોર્મ/.test(label)) return;
      var rect = el.getBoundingClientRect();
      var style = window.getComputedStyle(el);
      if ((style.position === 'fixed' || rect.right > window.innerWidth * 0.72) && rect.bottom > window.innerHeight * 0.58) el.remove();
    });
    var isParty = !!window.aymPartyReadOnlyCloud;
    var isAdmin = false; try { isAdmin = !!(window.isAdmin && window.isAdmin()); } catch (_) {}
    restrictCloudPartyReportFilter();
    if (isParty) {
      /* No corner pill for a Party either. It floated over the task tiles and the
         dock, and a Party asked for it to go. The request form itself is untouched:
         it still opens from the સંદેશા tile and from the loan / guarantor forms, and
         a pill left behind by a cached build is removed here. */
      var cachedPill = document.getElementById(buttonId);
      if (cachedPill) cachedPill.remove();
      ensurePartyFormActions();
      /* The ledger re-renders loan/guarantor editors on its own schedule, so the
         Party-only action labels are re-applied on every mount tick. */
      refreshPartyFormActions();
      /* the reviewing flag is the server's answer, asked once and remembered */
      if (!window.aymPartyReviewChecked && window.AYMPO && typeof window.AYMPO.myReviewScope === 'function') {
        window.aymPartyReviewChecked = true;
        Promise.resolve().then(function () { return window.AYMPO.myReviewScope(); }).then(function (scope) {
          var can = !!scope;
          if (window.aymPartyCanReview !== can) {
            window.aymPartyCanReview = can;
            try { if (typeof window.aymSyncPartyTasks === 'function') window.aymSyncPartyTasks(); } catch (_) {}
          }
        }).catch(function () { window.aymPartyReviewChecked = false; });
      }
      return;
    }
    var button = document.getElementById(buttonId);
    if (!isAdmin) { if (button) button.remove(); return; }
    /* Admin no longer gets a fixed pill in the bottom-right corner: it covered the
       ledger cards and the dock on phones. The inbox lives in the Home task menu
       (પાર્ટી અરજીઓ); only its unread count is painted on that tile. */
    if (button) button.remove();
    nsPaintAdminInboxBadge();
    scheduleAdminInboxCount();
    adminLiveTick(false);
  }
  /* Messages stays strictly for chat messages; forms and formal requests live in
     the Form section (ensurePartyFormActions + Party form tiles). */
  setInterval(function () { if (!document.hidden) mount(); }, 1000); document.addEventListener('DOMContentLoaded', mount);
})();
