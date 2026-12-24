'use strict';
const fs = require('fs');
const path = require('path');

// --- CRC32 (for a valid ZIP that Excel can open) ---
function crc32(buf) {
  let table = crc32.table || (crc32.table = (function () {
    const t = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })());
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ table[(crc ^ buf[i]) & 0xFF];
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

const cols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
function cell(col, row, value) {
  const ref = col + row;
  const v = esc(value);
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${v}</t></is></c>`;
}
function sheetRow(rowIdx, values) {
  const cells = values.map((v, i) => cell(cols[i], rowIdx, v)).join('');
  return `<row r="${rowIdx}">${cells}</row>`;
}

function buildWorkbook(sheetName, headers, rows, blankCount) {
  let rowXml = sheetRow(1, headers);
  rows.forEach((r, i) => { rowXml += sheetRow(2 + i, r); });
  const blanksStart = 2 + rows.length;
  for (let i = 0; i < blankCount; i++) {
    rowXml += sheetRow(blanksStart + i, new Array(headers.length).fill(''));
  }
  const sheetXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetData>' + rowXml + '</sheetData></worksheet>';
  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '</Types>';
  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';
  const workbook =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheets><sheet name="' + esc(sheetName) + '" sheetId="1" r:id="rId1"/></sheets></workbook>';
  const workbookRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    '</Relationships>';
  return {
    '[Content_Types].xml': contentTypes,
    '_rels/.rels': rootRels,
    'xl/workbook.xml': workbook,
    'xl/_rels/workbook.xml.rels': workbookRels,
    'xl/worksheets/sheet1.xml': sheetXml
  };
}

const entriesHeaders = ['તારીખ', 'સભ્ય', 'કેટેગરી', 'પ્રકાર', 'રકમ', 'ખાતું', 'ચુકવણી રીત', 'દસ્તાવેજ નં', 'નોંધ'];
const entriesSample = [
  ['2026-10-25', 'યુસુફ પટેલ', 'સભ્યપ્રવેશ ફી', 'આવક', '500', 'Cash', 'Cash', '101', 'ઉદાહરણ પંક્તિ'],
  ['25/10/2026', 'અબ્બાસ અંસારી', 'પ્રવાસ ખર્ચ', 'જાવક', '1200', 'Bank', 'UPI', '102', 'આ પંક્તિ કાઢી નાખો']
];

const membersHeaders = ['સભ્ય', 'મોબાઇલ'];
const membersSample = [
  ['યુસુફ પટેલ', '9876543210'],
  ['અબ્બાસ અંસારી', '']
];

const outputs = [
  {
    xlsx: 'AYM-entries-template.xlsx',
    csv: 'AYM-entries-template.csv',
    sheetName: 'AYM Entries',
    headers: entriesHeaders,
    sample: entriesSample
  },
  {
    xlsx: 'AYM-members-template.xlsx',
    csv: 'AYM-members-template.csv',
    sheetName: 'AYM Members',
    headers: membersHeaders,
    sample: membersSample
  }
];

for (const o of outputs) {
  const files = buildWorkbook(o.sheetName, o.headers, o.sample, 20);
  const out = zip(files);
  const dest = path.join(__dirname, '..', o.xlsx);
  fs.writeFileSync(dest, out);
  console.log('Wrote', dest, out.length, 'bytes');
  const csv = o.sample
    .map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(','))
    .join('\r\n') + '\r\n';
  const csvDest = path.join(__dirname, '..', o.csv);
  fs.writeFileSync(csvDest, Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), Buffer.from(csv, 'utf8')]));
  console.log('Wrote', csvDest, 3 + Buffer.byteLength(csv), 'bytes (BOM + utf8)');
}

function zip(files) {
  const enc = new TextEncoder();
  const names = Object.keys(files);
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const name of names) {
    const data = enc.encode(files[name]);
    const nameBuf = enc.encode(name);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);       // version needed
    local.writeUInt16LE(0, 6);        // flags
    local.writeUInt16LE(0, 8);        // method 0 = stored
    local.writeUInt16LE(0, 10);       // mod time
    local.writeUInt16LE(0, 12);       // mod date
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18); // comp size
    local.writeUInt32LE(data.length, 22); // uncomp size
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBuf, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);     // version made by
    central.writeUInt16LE(20, 6);     // version needed
    central.writeUInt16LE(0, 8);      // flags
    central.writeUInt16LE(0, 10);     // method
    central.writeUInt16LE(0, 12);     // mod time
    central.writeUInt16LE(0, 14);     // mod date
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);     // extra len
    central.writeUInt16LE(0, 32);     // comment len
    central.writeUInt16LE(0, 34);     // disk start
    central.writeUInt16LE(0, 36);     // internal attrs
    central.writeUInt32LE(0, 38);     // external attrs
    central.writeUInt32LE(offset, 42); // local header offset
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + data.length;
  }

  const cdStart = offset;
  let cdSize = 0;
  for (const c of centrals) cdSize += c.length;

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(names.length, 8);
  eocd.writeUInt16LE(names.length, 10);
  eocd.writeUInt32LE(cdSize, 12);
  eocd.writeUInt32LE(cdStart, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...locals, ...centrals, eocd]);
}
