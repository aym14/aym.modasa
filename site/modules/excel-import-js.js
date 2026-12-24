
/* ================= Excel / CSV ફાઇલમાંથી એન્ટ્રી ઉમેરો =================
   • .xlsx (કોઈ લાઇબ્રેરી વગર — ZIP + inflate જાતે ખોલે) અને .csv બંને ચાલે
   • કોલમ ગમે તે ક્રમમાં હોય — હેડર પરથી ઓળખી લે (ગુજરાતી/અંગ્રેજી બંને)
   • પહેલાં પૂર્વદર્શન બતાવે, પછી "ઉમેરો" દબાવો ત્યારે જ ડેટા ઉમેરાય
   • નવા સભ્ય/કેટેગરી જાતે બની જાય; ડુપ્લિકેટ પંક્તિ છોડી દે
 ડેટા ફોનમાં જ રહે છે — કંઈ પણ બહાર મોકલાતું નથી. */
(function () {
  'use strict';
  var MAX_ROWS = 3000;
  var state = { rows: [], valid: [], skipped: [], fileName: '', header: [], mode: '', members: [] };

  function $(id) { return document.getElementById(id); }
  function toast(m, t) { try { showToast(m, t); } catch (e) {} }
  function pad(y, m, d) {
    y = +y; m = +m; d = +d;
    if (!y || !m || !d || m > 12 || d > 31) return '';
    return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  }

  /* ---------------- ZIP + inflate (કોઈ બહારની લાઇબ્રેરી નહીં) ---------------- */
  function inflateRaw(input) {
    var out = [], pos = 0, bitbuf = 0, bitcnt = 0;
    var LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
    var LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
    var DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
    var DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
    var CLORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
    function bits(n) {
      var v = 0;
      for (var i = 0; i < n; i++) {
        if (bitcnt === 0) { bitbuf = input[pos++]; bitcnt = 8; }
        var b = bitbuf & 1; bitbuf >>>= 1; bitcnt--; v |= b << i;
      }
      return v;
    }
    function buildHuff(lengths) {
      var counts = new Array(16).fill(0), offs = new Array(16).fill(0);
      for (var i = 0; i < lengths.length; i++) counts[lengths[i]]++;
      counts[0] = 0;
      for (var k = 1; k < 16; k++) offs[k] = offs[k - 1] + counts[k - 1];
      var symbols = new Array(lengths.length);
      for (var j = 0; j < lengths.length; j++) if (lengths[j]) symbols[offs[lengths[j]]++] = j;
      return { counts: counts, symbols: symbols };
    }
    function decode(h) {
      var code = 0, first = 0, index = 0;
      for (var len = 1; len < 16; len++) {
        code |= bits(1);
        var count = h.counts[len];
        if (code - first < count) return h.symbols[index + (code - first)];
        index += count; first += count; first <<= 1; code <<= 1;
      }
      throw new Error('ફાઇલ ખૂલી શકી નહીં');
    }
    function block(lit, dist) {
      for (;;) {
        var sym = decode(lit);
        if (sym < 256) out.push(sym);
        else if (sym === 256) return;
        else {
          sym -= 257;
          var len = LBASE[sym] + bits(LEXT[sym]);
          var ds = decode(dist);
          var d = DBASE[ds] + bits(DEXT[ds]);
          var start = out.length - d;
          for (var i = 0; i < len; i++) out.push(out[start + i]);
        }
      }
    }
    var last = 0;
    while (!last) {
      last = bits(1);
      var type = bits(2);
      if (type === 0) {
        bitbuf = 0; bitcnt = 0;
        var l = input[pos] | (input[pos + 1] << 8); pos += 4;
        for (var n = 0; n < l; n++) out.push(input[pos++]);
      } else if (type === 1) {
        var lens = new Array(288);
        for (var i = 0; i < 144; i++) lens[i] = 8;
        for (var i2 = 144; i2 < 256; i2++) lens[i2] = 9;
        for (var i3 = 256; i3 < 280; i3++) lens[i3] = 7;
        for (var i4 = 280; i4 < 288; i4++) lens[i4] = 8;
        block(buildHuff(lens), buildHuff(new Array(30).fill(5)));
      } else if (type === 2) {
        var hlit = bits(5) + 257, hdist = bits(5) + 1, hclen = bits(4) + 4;
        var clens = new Array(19).fill(0);
        for (var c = 0; c < hclen; c++) clens[CLORDER[c]] = bits(3);
        var clh = buildHuff(clens);
        var lens2 = [];
        while (lens2.length < hlit + hdist) {
          var s2 = decode(clh);
          if (s2 < 16) lens2.push(s2);
          else if (s2 === 16) { var prev = lens2[lens2.length - 1], r1 = 3 + bits(2); while (r1--) lens2.push(prev); }
          else if (s2 === 17) { var r2 = 3 + bits(3); while (r2--) lens2.push(0); }
          else { var r3 = 11 + bits(7); while (r3--) lens2.push(0); }
        }
        block(buildHuff(lens2.slice(0, hlit)), buildHuff(lens2.slice(hlit)));
      } else throw new Error('ફાઇલ ખૂલી શકી નહીં');
    }
    return new Uint8Array(out);
  }

  function unzip(buf) {
    var dv = new DataView(buf), u8 = new Uint8Array(buf), files = {};
    var eocd = -1;
    for (var i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('આ એક્સેલ ફાઇલ નથી');
    var count = dv.getUint16(eocd + 10, true), off = dv.getUint32(eocd + 16, true), p = off;
    for (var n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      var nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      var lho = dv.getUint32(p + 42, true);
      var name = new TextDecoder('utf-8').decode(u8.subarray(p + 46, p + 46 + nlen));
      p += 46 + nlen + elen + clen;
      var lnlen = dv.getUint16(lho + 26, true), lelen = dv.getUint16(lho + 28, true);
      var start = lho + 30 + lnlen + lelen;
      files[name] = { method: method, raw: u8.subarray(start, start + csize) };
    }
    return files;
  }

  function inflateAuto(raw, method) {
    if (method === 0) return Promise.resolve(raw);
    if (typeof DecompressionStream === 'function') {
      try {
        var stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new Response(stream).arrayBuffer().then(function (b) { return new Uint8Array(b); });
      } catch (e) {}
    }
    return Promise.resolve(inflateRaw(raw));
  }

  function entryText(entry) {
    return inflateAuto(entry.raw, entry.method).then(function (bytes) { return new TextDecoder('utf-8').decode(bytes); });
  }

  /* ---------------- ફાઇલ વાંચો → પંક્તિઓ ---------------- */
  function colIndex(ref) {
    var m = String(ref).match(/^([A-Z]+)/i);
    if (!m) return 0;
    var s = m[1].toUpperCase(), n = 0;
    for (var i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64);
    return n - 1;
  }

  function parseXlsx(buf) {
    var files = unzip(buf), names = Object.keys(files);
    var ssName = names.filter(function (n) { return /^xl\/sharedStrings\.xml$/i.test(n); })[0];
    var ss = [];
    var p1 = ssName ? entryText(files[ssName]).then(function (xml) {
      var doc = new DOMParser().parseFromString(xml, 'application/xml');
      Array.prototype.forEach.call(doc.getElementsByTagName('si'), function (si) {
        var t = '';
        Array.prototype.forEach.call(si.getElementsByTagName('t'), function (n) { t += n.textContent; });
        ss.push(t);
      });
    }) : Promise.resolve();

    return p1.then(function () {
      var sheets = names.filter(function (n) { return /^xl\/worksheets\/sheet\d+\.xml$/i.test(n); })
        .sort(function (a, b) { return (+a.match(/sheet(\d+)/)[1]) - (+b.match(/sheet(\d+)/)[1]); });
      if (!sheets.length) throw new Error('એક્સેલમાં શીટ મળી નહીં');
      return entryText(files[sheets[0]]);
    }).then(function (xml) {
      var doc = new DOMParser().parseFromString(xml, 'application/xml');
      var rows = [];
      Array.prototype.forEach.call(doc.getElementsByTagName('row'), function (r) {
        var cells = [];
        Array.prototype.forEach.call(r.getElementsByTagName('c'), function (c) {
          var col = colIndex(c.getAttribute('r') || '');
          var t = c.getAttribute('t') || '';
          var v = c.getElementsByTagName('v')[0];
          var is = c.getElementsByTagName('is')[0];
          var val = '';
          if (t === 's' && v) val = ss[+v.textContent] || '';
          else if (t === 'inlineStr' && is) val = is.textContent;
          else if (v) val = v.textContent;
          else if (is) val = is.textContent;
          cells[col] = val;
        });
        rows.push(cells);
      });
      return rows;
    });
  }

  function parseCsv(text) {
    text = text.replace(/^\uFEFF/, '');
    var rows = [], row = [], cur = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) {
        if (ch === '"') {
          if (text[i + 1] === '"') { cur += '"'; i++; } else q = false;
        } else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === ',' || ch === ';' || ch === '\t') { row.push(cur); cur = ''; }
      else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else if (ch !== '\r') cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }

  /* ---------------- કોલમ ઓળખ ---------------- */
  var MAP = {
    date: ['date', 'તારીખ', 'dt', 'din', 'તારીખ (date)'],
    party: ['party', 'સભ્ય', 'નામ', 'name', 'member', 'સભ્યનું નામ', 'partyname', 'સભ્ય નામ'],
    category: ['category', 'કેટેગરી', 'વિભાગ', 'હિસાબ', 'કેટેગરી નામ', 'cat'],
    type: ['type', 'પ્રકાર', 'આવક/જાવક', 'income/expense', 'આવક કે જાવક'],
    amount: ['amount', 'રકમ', 'amt', 'value', 'રકમ (₹)'],
    account: ['account', 'ખાતું', 'acc', 'cash/bank', 'ખાતાનો પ્રકાર'],
    mode: ['paymentmode', 'payment', 'mode', 'ચુકવણી', 'પેમેન્ટ', 'ચુકવણી રીત'],
    voucher: ['voucher', 'voucherno', 'દસ્તાવેજ', 'બિલ નં', 'bill', 'doc', 'દસ્તાવેજ નં'],
    remarks: ['remarks', 'નોંધ', 'વિગત', 'note', 'details', 'વિગત/નોંધ'],
    mobile: ['mobile', 'મોબાઇલ', 'phone', 'નંબર', 'મોબાઈલ']
  };
  function normKey(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/[\s_\-.:()₹*]/g, '').trim();
  }
  function detectHeader(rows) {
    for (var r = 0; r < Math.min(6, rows.length); r++) {
      var row = rows[r] || [];
      var found = {};
      var hits = 0;
      for (var c = 0; c < row.length; c++) {
        var k = normKey(row[c]);
        if (!k) continue;
        Object.keys(MAP).forEach(function (field) {
          if (found[field] != null) return;
          if (MAP[field].some(function (a) { return normKey(a) === k; })) { found[field] = c; hits++; }
        });
      }
      if (found.amount != null && (found.date != null || found.party != null)) {
        return { index: r, map: found };
      }
    }
    return null;
  }

  var DATE_WORDS = ['date', 'તારીખ', 'dt', 'din'];
  function normDate(v) {
    if (v == null || v === '') return '';
    var s = String(v).trim();
    if (!s) return '';
    var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return pad(m[1], m[2], m[3]);
    m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
    if (m) {
      var a = +m[1], b = +m[2], y = +m[3];
      if (y < 100) y += 2000;
      var d = a, mo = b;
      if (mo > 12 && d <= 12) { d = b; mo = a; }
      return pad(y, mo, d);
    }
    if (/^\d{5}(\.\d+)?$/.test(s)) {
      var serial = +s;
      if (serial > 20000 && serial < 80000) {
        var dt = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
        return dt.toISOString().slice(0, 10);
      }
    }
    m = s.match(/^(\d{1,2})[\s\-]([A-Za-z\u0A80-\u0AFF]{3,})[\s\-,]+(\d{2,4})$/);
    if (m) {
      var months = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
      var mi = months[String(m[2]).slice(0, 3).toLowerCase()];
      if (mi) { var yy = +m[3]; if (yy < 100) yy += 2000; return pad(yy, mi, m[1]); }
    }
    var d2 = new Date(s);
    if (!isNaN(d2.getTime())) return d2.toISOString().slice(0, 10);
    return '';
  }

  function normAmt(v) {
    if (v == null || v === '') return NaN;
    var s = String(v).replace(/[₹,\s]/g, '');
    var neg = /^\(.*\)$/.test(s);
    s = s.replace(/[()]/g, '').replace(/[^0-9.\-]/g, '');
    var n = parseFloat(s);
    if (!isFinite(n)) return NaN;
    return neg ? -Math.abs(n) : n;
  }

  var IN_WORDS = ['income', 'આવક', 'જમા', 'જમાં', 'credit', 'in', 'cr', 'આવક (income)', 'recovery'];
  var OUT_WORDS = ['expense', 'જાવક', 'ખર્ચ', 'ઉધાર', 'debit', 'out', 'dr', 'જાવક (expense)', 'given'];
  function normType(v) {
    var s = normKey(v);
    if (!s) return '';
    if (IN_WORDS.some(function (w) { return normKey(w) === s; })) return 'income';
    if (OUT_WORDS.some(function (w) { return normKey(w) === s; })) return 'expense';
    return '';
  }

  /* ---------------- પંક્તિઓ તૈયાર કરો ---------------- */
  function buildRecords(rows, hdr) {
    var map = hdr.map, records = [], skipped = [];
    for (var r = hdr.index + 1; r < rows.length; r++) {
      var row = rows[r] || [];
      var blank = row.every(function (c) { return String(c == null ? '' : c).trim() === ''; });
      if (blank) continue;
      if (records.length + skipped.length >= MAX_ROWS) { skipped.push({ line: r + 1, reason: 'મર્યાદા ' + MAX_ROWS + ' પંક્તિ' }); break; }
      var get = function (f) { return map[f] == null ? '' : row[map[f]]; };
      var date = normDate(get('date'));
      var party = String(get('party') || '').trim();
      var cat = String(get('category') || '').trim();
      var amtRaw = normAmt(get('amount'));
      var typeWord = normType(get('type'));
      var line = r + 1;
      if (!date) { skipped.push({ line: line, reason: 'તારીખ ખોટી/ખાલી', raw: row }); continue; }
      if (!party) { skipped.push({ line: line, reason: 'સભ્યનું નામ ખાલી', raw: row }); continue; }
      if (!cat) { skipped.push({ line: line, reason: 'કેટેગરી ખાલી', raw: row }); continue; }
      if (!isFinite(amtRaw) || amtRaw === 0) { skipped.push({ line: line, reason: 'રકમ ખોટી/શૂન્ય', raw: row }); continue; }
      var amount = Math.abs(amtRaw);
      var type = typeWord;
      if (!type) type = amtRaw < 0 ? 'expense' : '';
      var existingCat = null;
      try {
        existingCat = (categories || []).find(function (c) { return normKey(c.name) === normKey(cat); }) || null;
      } catch (e) {}
      if (!type) type = existingCat ? existingCat.type : 'expense';
      if (existingCat && existingCat.type !== type) {
        skipped.push({ line: line, reason: 'કેટેગરી “' + cat + '” ' + (existingCat.type === 'income' ? 'આવક' : 'જાવક') + ' તરીકે છે, પંક્તિમાં ' + (type === 'income' ? 'આવક' : 'જાવક') + ' લખ્યું છે', raw: row });
        continue;
      }
      var acc = normKey(get('account'));
      var accountType = /bank|બેંક/.test(acc) ? 'bank' : 'cash';
      records.push({
        line: line, date: date, party: party, category: cat, type: type, amount: amount,
        accountType: accountType,
        paymentMode: String(get('mode') || (accountType === 'bank' ? 'Bank' : 'Cash')).trim(),
        voucherNo: String(get('voucher') || '').trim(),
        remarks: String(get('remarks') || '').trim(),
        mobile: String(get('mobile') || '').trim()
      });
    }
    return { records: records, skipped: skipped };
  }

  /* ---------------- ફક્ત-સભ્ય ફાઇલ (નામ કોલમ, તારીખ/રકમ વગર) ---------------- */
  function detectMemberHeader(rows) {
    for (var r = 0; r < Math.min(6, rows.length); r++) {
      var row = rows[r] || [];
      var found = {};
      for (var c = 0; c < row.length; c++) {
        var k = normKey(row[c]);
        if (!k) continue;
        ['party', 'mobile', 'date', 'amount', 'category'].forEach(function (field) {
          if (found[field] != null) return;
          if (MAP[field].some(function (a) { return normKey(a) === k; })) found[field] = c;
        });
      }
      /* સભ્ય કોલમ હોય અને તારીખ/રકમ/કેટેગરી ન હોય — એટલે ફક્ત સભ્ય ઉમેરવાની ફાઇલ */
      if (found.party != null && found.date == null && found.amount == null && found.category == null) {
        return { index: r, map: found };
      }
    }
    return null;
  }
  function buildMembers(rows, hdr) {
    var map = hdr.map, members = [], skipped = [], seen = {};
    for (var r = hdr.index + 1; r < rows.length; r++) {
      var row = rows[r] || [];
      var blank = row.every(function (c) { return String(c == null ? '' : c).trim() === ''; });
      if (blank) continue;
      if (members.length + skipped.length >= MAX_ROWS) { skipped.push({ line: r + 1, reason: 'મર્યાદા ' + MAX_ROWS + ' પંક્તિ' }); break; }
      var get = function (f) { return map[f] == null ? '' : row[map[f]]; };
      var name = String(get('party') || '').trim();
      var mobRaw = String(get('mobile') || '').trim();
      var mobile = mobRaw ? mobRaw.replace(/[^0-9+]/g, '') : '';
      var line = r + 1;
      if (!name) { skipped.push({ line: line, reason: 'સભ્યનું નામ ખાલી', raw: row }); continue; }
      var key = normKey(name);
      if (seen[key]) { skipped.push({ line: line, reason: 'ફાઇલમાં ડુપ્લિકેટ — “' + name + '” પહેલાં આવી ગઈ', raw: row }); continue; }
      seen[key] = true;
      members.push({ line: line, name: name, mobile: mobile });
    }
    return { members: members, skipped: skipped };
  }

  /* ---------------- ફાઇલ પસંદગી ---------------- */
  function handleFile(file) {
    if (!file) return;
    var name = (file.name || '').toLowerCase();
    if (/\.xls$/.test(name) && !/\.xlsx$/.test(name)) {
      return toast('⚠️ જૂની .xls ફાઇલ ચાલશે નહીં — Excel માં “Save As → .xlsx” કરો અથવા CSV', 'error', 6000);
    }
    state.fileName = file.name;
    var box = $('aymExcelPreview');
    if (box) box.innerHTML = '<p class="aym-excel-import-loading">⏳ વાંચી રહ્યા છીએ… (' + esc(file.name) + ')</p>';

    var p;
    if (/\.csv$/.test(name) || /text\/csv/.test(file.type)) {
      p = file.text().then(function (t) { return parseCsv(t); });
    } else {
      p = file.arrayBuffer().then(function (buf) { return parseXlsx(buf); });
    }
    p.then(function (rows) {
      if (!rows || !rows.length) throw new Error('ફાઇલમાં કોઈ પંક્તિ મળી નહીં');
      var hdr = detectHeader(rows);
      if (hdr) {
        var out = buildRecords(rows, hdr);
        state.mode = 'entries';
        state.valid = out.records;
        state.skipped = out.skipped;
        state.header = hdr;
        state.members = [];
        renderPreview();
        return;
      }
      var mhdr = detectMemberHeader(rows);
      if (!mhdr) throw new Error('હેડર પંક્તિ મળી નહીં — પહેલી લાઇનમાં “તારીખ, સભ્ય, કેટેગરી, રકમ” કે ફક્ત સભ્ય ઉમેરવા હોય તો “સભ્ય” જેવા શબ્દો હોવા જોઈએ');
      var mem = buildMembers(rows, mhdr);
      state.mode = 'members';
      state.members = mem.members;
      state.skipped = mem.skipped;
      state.valid = [];
      state.header = mhdr;
      renderPreview();
    }).catch(function (err) {
      if (box) box.innerHTML = '<div class="aym-excel-import-error">❌ ' + esc(err.message || err) + '</div>';
    });
  }

  function renderPreview() {
    var box = $('aymExcelPreview');
    if (!box) return;
    if (state.mode === 'members') return renderMemberPreview();
    var v = state.valid, sk = state.skipped;
    var inc = v.filter(function (r) { return r.type === 'income'; }).reduce(function (a, r) { return a + r.amount; }, 0);
    var exp = v.filter(function (r) { return r.type === 'expense'; }).reduce(function (a, r) { return a + r.amount; }, 0);
    var head = '<div class="aym-excel-import-summary">' +
      '<span class="chip aym-excel-import-chip aym-excel-import-chip--valid"><i class="fas fa-circle-check"></i> લેવાશે: ' + v.length + '</span>' +
      (sk.length ? '<span class="chip aym-excel-import-chip aym-excel-import-chip--skipped"><i class="fas fa-triangle-exclamation"></i> છોડાશે: ' + sk.length + '</span>' : '') +
      '<span class="chip aym-excel-import-chip aym-excel-import-chip--totals">આવક ₹' + fmt(inc) + ' · જાવક ₹' + fmt(exp) + '</span>' +
      '</div>';
    var rowsHtml = v.slice(0, 8).map(function (r) {
      return '<tr>' +
        '<td class="aym-excel-preview-cell aym-excel-preview-cell--date">' + esc(r.date) + '</td>' +
        '<td class="aym-excel-preview-cell">' + esc(r.party) + '</td>' +
        '<td class="aym-excel-preview-cell">' + esc(r.category) + '</td>' +
        '<td class="aym-excel-preview-cell">' + (r.type === 'income' ? 'આવક' : 'જાવક') + '</td>' +
        '<td class="aym-excel-preview-cell aym-excel-preview-cell--amount">₹' + fmt(r.amount) + '</td>' +
        '</tr>';
    }).join('');
    var skHtml = sk.slice(0, 6).map(function (s) {
      return '<li class="aym-excel-preview-skipped-item">લાઇન ' + s.line + ': ' + esc(s.reason) + '</li>';
    }).join('');
    box.innerHTML = head +
      (v.length ? '<div class="aym-excel-preview-table-wrap"><table class="aym-excel-preview-table">' +
        '<tr class="aym-excel-preview-head-row"><th class="aym-excel-preview-heading">તારીખ</th><th class="aym-excel-preview-heading">સભ્ય</th><th class="aym-excel-preview-heading">કેટેગરી</th><th class="aym-excel-preview-heading">પ્રકાર</th><th class="aym-excel-preview-heading aym-excel-preview-heading--amount">રકમ</th></tr>' +
        rowsHtml + '</table></div>' +
        (v.length > 8 ? '<p class="aym-excel-preview-more">… અને બીજી ' + (v.length - 8) + ' પંક્તિ</p>' : '') : '') +
      (sk.length ? '<details class="aym-excel-preview-skipped"><summary class="aym-excel-preview-skipped-summary">છોડાયેલી પંક્તિઓનું કારણ જુઓ (' + sk.length + ')</summary><ul class="aym-excel-preview-skipped-list">' + skHtml + '</ul></details>' : '') +
      '<div class="aym-excel-preview-actions">' +
      '<button type="button" class="btn btn-primary btn-sm" data-aym-click="8acdf1cb"' + (v.length ? '' : ' disabled') + '><i class="fas fa-check"></i> ' + v.length + ' એન્ટ્રી ઉમેરો</button>' +
      '<button type="button" class="btn btn-sm" data-aym-click="aa59c7af"><i class="fas fa-xmark"></i> રદ કરો</button>' +
      '<label class="aym-excel-preview-skip-duplicates"><input type="checkbox" id="aymExcelSkipDup" checked> એ જ એન્ટ્રી પહેલેથી હોય તો છોડી દો</label>' +
      '</div>';
  }

  /* ---------------- ફક્ત-સભ્ય પ્રીવ્યૂ ---------------- */
  function partyExists(name) {
    try { return !!(parties || []).find(function (p) { return normKey(p.name) === normKey(name); }); } catch (e) { return false; }
  }
  function renderMemberPreview() {
    var box = $('aymExcelPreview');
    if (!box) return;
    var mem = state.members, sk = state.skipped;
    var fresh = mem.filter(function (m) { return !partyExists(m.name); });
    var head = '<div class="aym-excel-import-summary">' +
      '<span class="chip aym-excel-import-chip aym-excel-import-chip--valid"><i class="fas fa-user-plus"></i> નવા સભ્ય: ' + fresh.length + '</span>' +
      (mem.length - fresh.length ? '<span class="chip aym-excel-import-chip aym-excel-import-chip--skipped"><i class="fas fa-user-check"></i> પહેલેથી યાદીમાં: ' + (mem.length - fresh.length) + '</span>' : '') +
      (sk.length ? '<span class="chip aym-excel-import-chip aym-excel-import-chip--skipped"><i class="fas fa-triangle-exclamation"></i> છોડાશે: ' + sk.length + '</span>' : '') +
      '<span class="chip aym-excel-import-chip aym-excel-import-chip--totals">ફક્ત સભ્ય-નામની ફાઇલ — એન્ટ્રી નહીં બને</span>' +
      '</div>';
    var rowsHtml = mem.slice(0, 8).map(function (m) {
      return '<tr>' +
        '<td class="aym-excel-preview-cell">' + esc(m.name) + '</td>' +
        '<td class="aym-excel-preview-cell">' + esc(m.mobile || '—') + '</td>' +
        '<td class="aym-excel-preview-cell">' + (partyExists(m.name) ? '<i class="fas fa-user-check"></i> પહેલેથી છે' : '<i class="fas fa-user-plus"></i> ઉમેરાશે') + '</td>' +
        '</tr>';
    }).join('');
    var skHtml = sk.slice(0, 6).map(function (s) {
      return '<li class="aym-excel-preview-skipped-item">લાઇન ' + s.line + ': ' + esc(s.reason) + '</li>';
    }).join('');
    box.innerHTML = head +
      (mem.length ? '<div class="aym-excel-preview-table-wrap"><table class="aym-excel-preview-table">' +
        '<tr class="aym-excel-preview-head-row"><th class="aym-excel-preview-heading">સભ્યનું નામ</th><th class="aym-excel-preview-heading">મોબાઇલ</th><th class="aym-excel-preview-heading">સ્થિતિ</th></tr>' +
        rowsHtml + '</table></div>' +
        (mem.length > 8 ? '<p class="aym-excel-preview-more">… અને બીજા ' + (mem.length - 8) + ' સભ્ય</p>' : '') : '') +
      (sk.length ? '<details class="aym-excel-preview-skipped"><summary class="aym-excel-preview-skipped-summary">છોડાયેલી પંક્તિઓનું કારણ જુઓ (' + sk.length + ')</summary><ul class="aym-excel-preview-skipped-list">' + skHtml + '</ul></details>' : '') +
      '<div class="aym-excel-preview-actions">' +
      '<button type="button" class="btn btn-primary btn-sm" data-aym-click="8acdf1cb"' + (fresh.length ? '' : ' disabled') + '><i class="fas fa-user-plus"></i> ' + fresh.length + ' સભ્ય ઉમેરો</button>' +
      '<button type="button" class="btn btn-sm" data-aym-click="aa59c7af"><i class="fas fa-xmark"></i> રદ કરો</button>' +
      '</div>';
  }

  function fmt(n) {
    try { return (Math.round(n * 100) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
    catch (e) { return String(n); }
  }

  /* ---------------- ખરેખર ઉમેરો ---------------- */
  window.aymExcelImport = function () {
    if (state.mode === 'members') return importMembers();
    if (!state.valid.length) return toast('⚠️ પહેલાં ફાઇલ પસંદ કરો');
    try { if (typeof isAdmin === 'function' && !isAdmin()) return toast('🔒 ફક્ત એડમિન'); } catch (e) {}
    var skipDup = $('aymExcelSkipDup') ? $('aymExcelSkipDup').checked : true;
    var added = 0, dup = 0, newParties = 0, newCats = 0;
    state.valid.forEach(function (r) {
      var party = (parties || []).find(function (p) { return normKey(p.name) === normKey(r.party); });
      if (!party) {
        party = { id: uid(), name: window.aymCapitalName(r.party), mobile: r.mobile ? String(r.mobile).replace(/[^0-9+]/g, '') : '' };
        parties.push(party);
        newParties++;
      }
      var cat = (categories || []).find(function (c) { return normKey(c.name) === normKey(r.category); });
      if (!cat) {
        cat = { id: uid(), name: r.category, type: r.type };
        categories.push(cat);
        newCats++;
      }
      if (skipDup) {
        var isDup = entries.some(function (e) {
          return e.date === r.date && e.partyId === party.id && e.categoryId === cat.id &&
            Math.round((+e.amount || 0) * 100) === Math.round(r.amount * 100);
        });
        if (isDup) { dup++; return; }
      }
      entries.push({
        id: uid(),
        date: r.date,
        partyId: party.id,
        categoryId: cat.id,
        type: cat.type,
        amount: r.amount,
        accountType: r.accountType,
        paymentMode: r.paymentMode || 'Cash',
        voucherNo: r.voucherNo || '',
        remarks: (r.remarks || '') + (r.remarks ? '' : ' (Excel આયાત)')
      });
      added++;
    });
    var ok = false;
    try { ok = persistAll(); } catch (e) {}
    try { refreshEntryViews(); } catch (e) {}
    try { populatePartyList(); } catch (e) {}
    try { refreshAllSelects(); } catch (e) {}
    try { if (typeof renderSettingsParties === 'function') renderSettingsParties(); } catch (e) {}
    try { if (typeof renderSettingsCategories === 'function') renderSettingsCategories(); } catch (e) {}
    try { if (typeof updateTotalEntriesCount === 'function') updateTotalEntriesCount(); } catch (e) {}
    state.valid = []; state.skipped = [];
    var box = $('aymExcelPreview');
    if (box) box.innerHTML =
      '<div class="aym-excel-import-result ' + (ok ? 'aym-excel-import-result--success' : 'aym-excel-import-result--failure') + '">' +
      (ok ? '<i class="fas fa-circle-check"></i> ' + added + ' એન્ટ્રી ઉમેરાઈ' : '<i class="fas fa-circle-xmark"></i> સેવ થઈ શક્યું નહીં — ફોનની મેમરી ભરાઈ હોઈ શકે') +
      (dup ? ' · <i class="fas fa-rotate-left"></i> ' + dup + ' ડુપ્લિકેટ છોડી' : '') +
      (newParties ? ' · <i class="fas fa-user-plus"></i> ' + newParties + ' નવા સભ્ય' : '') +
      (newCats ? ' · <i class="fas fa-tag"></i> ' + newCats + ' નવી કેટેગરી' : '') + '</div>';
    try { toast(ok ? ('✅ ' + added + ' એન્ટ્રી ઉમેરાઈ') : '❌ સેવ થઈ શક્યું નહીં'); } catch (e) {}
    var f = $('aymExcelFile'); if (f) f.value = '';
  };

  /* ---------------- સભ્ય ખરેખર ઉમેરો ---------------- */
  function importMembers() {
    if (!state.members || !state.members.length) return toast('⚠️ પહેલાં ફાઇલ પસંદ કરો');
    try { if (typeof isAdmin === 'function' && !isAdmin()) return toast('🔒 ફક્ત એડમિન'); } catch (e) {}
    var added = 0, exists = 0, mobInUse = 0;
    var cap = typeof window.aymCapitalName === 'function' ? window.aymCapitalName : function (s) { return s; };
    state.members.forEach(function (m) {
      if (partyExists(m.name)) { exists++; return; }
      var mob = m.mobile;
      try { if (mob && typeof normalizeMobile === 'function') mob = normalizeMobile(mob); } catch (e) {}
      try {
        if (mob && typeof mobileInUse === 'function' && mobileInUse(mob)) { mobInUse++; return; }
      } catch (e) {}
      parties.push({ id: uid(), name: cap(m.name), mobile: mob || '' });
      added++;
    });
    var ok = false;
    try { ok = persistAll(); } catch (e) {}
    try { populatePartyList(); } catch (e) {}
    try { refreshAllSelects(); } catch (e) {}
    try { if (typeof renderTable === 'function') renderTable(); } catch (e) {}
    try { if (typeof renderSettingsParties === 'function') renderSettingsParties(); } catch (e) {}
    try { if (typeof updateTotalEntriesCount === 'function') updateTotalEntriesCount(); } catch (e) {}
    state.members = []; state.skipped = []; state.mode = ''; state.valid = [];
    var box = $('aymExcelPreview');
    if (box) box.innerHTML =
      '<div class="aym-excel-import-result ' + (ok ? 'aym-excel-import-result--success' : 'aym-excel-import-result--failure') + '">' +
      (ok ? '<i class="fas fa-circle-check"></i> ' + added + ' સભ્ય ઉમેરાયા' : '<i class="fas fa-circle-xmark"></i> સેવ થઈ શક્યું નહીં — ફોનની મેમરી ભરાઈ હોઈ શકે') +
      (exists ? ' · <i class="fas fa-user-check"></i> ' + exists + ' પહેલેથી યાદીમાં હતા' : '') +
      (mobInUse ? ' · <i class="fas fa-phone"></i> ' + mobInUse + ' મોબાઇલ બીજા સભ્ય પાસે હતો' : '') + '</div>';
    try { toast(ok ? ('✅ ' + added + ' સભ્ય ઉમેરાયા') : '❌ સેવ થઈ શક્યું નહીં'); } catch (e) {}
    var f = $('aymExcelFile'); if (f) f.value = '';
  }

  window.aymExcelReset = function () {
    state = { rows: [], valid: [], skipped: [], fileName: '', header: [], mode: '', members: [] };
    var box = $('aymExcelPreview'); if (box) box.innerHTML = '';
    var f = $('aymExcelFile'); if (f) f.value = '';
  };

  window.aymExcelPick = function () {
    var f = $('aymExcelFile');
    if (f) f.click();
  };

  window.aymExcelTemplate = function () {
    var rows = [
      ['તારીખ', 'સભ્ય', 'કેટેગરી', 'પ્રકાર', 'રકમ', 'ખાતું', 'ચુકવણી રીત', 'દસ્તાવેજ નં', 'નોંધ'],
      ['2026-10-25', 'યુસુફ પટેલ', 'સભ્યપ્રવેશ ફી', 'આવક', '500', 'Cash', 'Cash', '101', 'ઉદાહરણ પંક્તિ'],
      ['25/10/2026', 'અબ્બાસ અંસારી', 'પ્રવાસ ખર્ચ', 'જાવક', '1200', 'Bank', 'UPI', '102', 'આ પંક્તિ કાઢી નાખો']
    ];
    var csv = rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n');
    var blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'AYM-entries-template.csv';
    a.click();
    toast('📥 નમૂનો ડાઉનલોડ થયો — Excel માં ખોલીને તમારો ડેટા ભરો');
  };

  window.aymExcelMembersTemplate = function () {
    var rows = [
      ['સભ્ય', 'મોબાઇલ'],
      ['યુસુફ પટેલ', '9876543210'],
      ['અબ્બાસ અંસારી', '']
    ];
    var csv = rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n');
    var blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'AYM-members-template.csv';
    a.click();
    toast('📥 સભ્ય-નમૂનો ડાઉનલોડ થયો — નામ (અને ઇચ્છો તો મોબાઇલ) ભરીને અપલોડ કરો');
  };

  window.aymExcelToggleHelp = function () {
    var h = $('aymExcelHelp');
    if (h) h.classList.toggle('is-hidden');
  };

  document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'aymExcelFile' && e.target.files && e.target.files[0]) {
      handleFile(e.target.files[0]);
    }
  });
})();
