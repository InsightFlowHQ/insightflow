// Writes Excel (.xlsx) files: a small, dependency-free writer for one sheet of query results.
// An .xlsx file is a ZIP of XML files; the ZIP here is uncompressed, which every spreadsheet app reads.
(function () {
  const enc = new TextEncoder();
  const CRC = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
  const crc32 = (b) => { let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
  function zip(files) {
    const parts = [], dir = []; let at = 0;
    for (const [name, text] of files) {
      const n = enc.encode(name), d = enc.encode(text), head = (central) => {
        const v = new DataView(new ArrayBuffer(central ? 46 : 30)), o = central ? 2 : 0;
        v.setUint32(0, central ? 0x02014b50 : 0x04034b50, true);
        if (central) v.setUint16(4, 20, true);
        v.setUint16(4 + o, 20, true); v.setUint16(6 + o, 0x0800, true); v.setUint16(12 + o, 0x21, true);   // UTF-8 names, dated 1980-01-01
        v.setUint32(14 + o, crc, true); v.setUint32(18 + o, d.length, true); v.setUint32(22 + o, d.length, true); v.setUint16(26 + o, n.length, true);
        if (central) v.setUint32(42, at, true);
        return new Uint8Array(v.buffer);
      };
      const crc = crc32(d);
      dir.push(head(true), n); parts.push(head(false), n, d); at += 30 + n.length + d.length;
    }
    const size = dir.reduce((a, b) => a + b.length, 0), end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
    return [...parts, ...dir, new Uint8Array(end.buffer)];
  }
  // XML text: escape markup and drop control characters, which make Excel refuse the file
  const xml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');
  const col = (i) => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
  const DATE = /^(\d{4})-(\d\d)-(\d\d)(?:[ T](\d\d):(\d\d)(?::(\d\d))?)?/;

  /** rows: arrays of values. cols: [{ name, cat }] where cat is number, date, datetime, … */
  function xlsx(cols, rows, sheet) {
    const text = (ref, v, s) => `<c r="${ref}" t="inlineStr"${s ? ` s="${s}"` : ''}><is><t xml:space="preserve">${xml(String(v).slice(0, 32767))}</t></is></c>`;
    const cell = (v, j, r) => {
      const ref = col(j) + r, cat = cols[j].cat;
      if (v === null || v === undefined) return '';
      if (typeof v === 'boolean') return `<c r="${ref}" t="b"><v>${v ? 1 : 0}</v></c>`;
      // Excel keeps 15 digits; longer numbers stay text so none are lost
      if (typeof v === 'number' ? isFinite(v) : cat === 'number' && /^-?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(v) && v.replace(/\D/g, '').length <= 15) return `<c r="${ref}"><v>${Number(v)}</v></c>`;
      const m = (cat === 'date' || cat === 'datetime') && DATE.exec(v);
      if (m && Number(m[1]) >= 1900) return `<c r="${ref}" s="${m[4] ? 3 : 2}"><v>${Date.UTC(m[1], m[2] - 1, m[3], m[4] || 0, m[5] || 0, m[6] || 0) / 86400000 + 25569}</v></c>`;
      return text(ref, typeof v === 'object' ? JSON.stringify(v) : v);
    };
    const widths = cols.map((c, j) => Math.min(48, Math.max(c.name.length + 3, ...rows.slice(0, 200).map((r) => String(r[j] ?? '').length + 2))));
    const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const name = xml(String(sheet || 'Result').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim() || 'Result');
    const body = [`<row r="1">${cols.map((c, j) => text(col(j) + 1, c.name, 1)).join('')}</row>`];
    rows.forEach((r, i) => body.push(`<row r="${i + 2}">${r.map((v, j) => cell(v, j, i + 2)).join('')}</row>`));
    const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PKG = 'http://schemas.openxmlformats.org/package/2006/relationships';
    const CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
    return new Blob(zip([
      ['[Content_Types].xml', `${H}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CT}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${CT}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${CT}.styles+xml"/></Types>`],
      ['_rels/.rels', `${H}<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `${H}<workbook ${NS} xmlns:r="${REL}"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `${H}<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', `${H}<styleSheet ${NS}><numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/><numFmt numFmtId="165" formatCode="yyyy\\-mm\\-dd\\ hh:mm:ss"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="165" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
      ['xl/worksheets/sheet1.xml', `${H}<worksheet ${NS}><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, j) => `<col min="${j + 1}" max="${j + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${body.join('')}</sheetData><autoFilter ref="A1:${col(Math.max(0, cols.length - 1))}${rows.length + 1}"/></worksheet>`],
    ]), { type: CT + '.sheet' });
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { xlsx };
  else window.writeXlsx = xlsx;
})();
