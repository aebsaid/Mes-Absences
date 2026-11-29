/* Génération PDF, Excel (.xlsx) et agenda (.ics) sans bibliothèque externe. */
(function (root) {
  'use strict';
  const enc = new TextEncoder();

  /* ---------- PDF (A4, Helvetica) ---------- */
  const CP1252 = { '€': 128, '‚': 130, '…': 133, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, 'Œ': 140, 'œ': 156, 'Ÿ': 159 };
  const winAnsi = s => Array.from(String(s).replace(/[\u202f\u00a0]/g, ' '), c => {
    const n = c.charCodeAt(0);
    return CP1252[c] ? String.fromCharCode(CP1252[c]) : (n >= 32 && n < 127) || (n >= 160 && n < 256) ? c : '?';
  }).join('');
  const pdfText = s => winAnsi(s).replace(/([\\()])/g, '\\$1');
  const wrap = (s, max) => String(s).split('\n').flatMap(par => {
    const lines = ['']; 
    for (let w of par.split(/\s+/)) {
      while (w.length > max) { lines.push(w.slice(0, max)); w = w.slice(max); }
      const last = lines[lines.length - 1];
      if (!last) lines[lines.length - 1] = w;
      else if ((last + ' ' + w).length <= max) lines[lines.length - 1] = last + ' ' + w;
      else lines.push(w);
    }
    return lines;
  });

  /* blocks : {text, size, bold, gap} | {row:[...], widths:[...], bold} */
  function pdf(blocks) {
    const pages = [[]];
    let y = 790;
    const need = h => { if (y - h < 50) { pages.push([]); y = 790; } };
    const draw = (x, txt, size, bold) => pages[pages.length - 1].push(
      `BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x} ${y} Td (${pdfText(txt)}) Tj ET`);
    for (const b of blocks) {
      y -= b.gap || 0;
      if (b.row) {
        const cells = b.row.map((c, i) => wrap(c, Math.max(4, Math.floor(b.widths[i] / 4.9))));
        const n = Math.max(...cells.map(c => c.length));
        need(n * 12 + 4);
        for (let l = 0; l < n; l++) {
          let x = 50;
          cells.forEach((c, i) => { if (c[l]) draw(x, c[l], 9, b.bold); x += b.widths[i]; });
          y -= 12;
        }
        y -= 3;
      } else {
        const size = b.size || 11;
        for (const line of wrap(b.text || '', Math.floor(495 / (size * 0.52)))) {
          need(size + 5); draw(50, line, size, b.bold); y -= size + 5;
        }
      }
    }
    const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
    const kids = [];
    for (const p of pages) {
      const stream = p.join('\n'), n = objs.length + 1;
      kids.push(n + ' 0 R');
      objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${n + 1} 0 R >>`);
      objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    }
    objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
    let out = '%PDF-1.4\n';
    const offs = objs.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` +
      offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') +
      `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return Uint8Array.from(out, c => c.charCodeAt(0));
  }

  /* ---------- XLSX ---------- */
  const CRC = Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  const crc32 = b => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  function zip(files) {
    const parts = [], central = [];
    let offset = 0;
    const header = (size, fields) => {
      const v = new DataView(new ArrayBuffer(size));
      fields.forEach(([at, val, len]) => len === 4 ? v.setUint32(at, val, true) : v.setUint16(at, val, true));
      return new Uint8Array(v.buffer);
    };
    for (const [name, text] of files) {
      const n = enc.encode(name), d = enc.encode(text), crc = crc32(d);
      const common = [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x800, 2], [12, 0x21, 2], [14, crc, 4], [18, d.length, 4], [22, d.length, 4], [26, n.length, 2]];
      parts.push(header(30, common), n, d);
      central.push(header(46, [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x800, 2], [14, 0x21, 2], [16, crc, 4],
        [20, d.length, 4], [24, d.length, 4], [28, n.length, 2], [42, offset, 4]]), n);
      offset += 30 + n.length + d.length;
    }
    const size = central.reduce((s, p) => s + p.length, 0);
    const all = parts.concat(central, header(22, [[0, 0x06054b50, 4], [8, files.length, 2], [10, files.length, 2], [12, size, 4], [16, offset, 4]]));
    const res = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
    let at = 0; for (const p of all) { res.set(p, at); at += p.length; }
    return res;
  }
  const xml = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const colName = i => String.fromCharCode(65 + i);

  /* sheets : [{name, rows:[[texte|nombre]]}] ; la 1re ligne est l'en-tête */
  function xlsx(sheets) {
    const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const ct = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
    const files = [
      ['[Content_Types].xml', head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        `<Override PartName="/xl/workbook.xml" ContentType="${ct}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${ct}styles+xml"/>` +
        sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${ct}worksheet+xml"/>`).join('') + '</Types>'],
      ['_rels/.rels', head + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', head + `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>` +
        sheets.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
        `<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', head + `<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>` +
        '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders>' +
        '<cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/></cellXfs></styleSheet>']
    ];
    sheets.forEach((s, i) => files.push([`xl/worksheets/sheet${i + 1}.xml`, head + `<worksheet xmlns="${main}"><cols><col min="1" max="8" width="18" customWidth="1"/></cols><sheetData>` +
      s.rows.map((r, y) => `<row r="${y + 1}">` + r.map((v, x) => {
        const at = `r="${colName(x)}${y + 1}"${y ? '' : ' s="1"'}`;
        return typeof v === 'number' ? `<c ${at}><v>${v}</v></c>` : `<c ${at} t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
      }).join('') + '</row>').join('') + '</sheetData></worksheet>']));
    return zip(files);
  }

  /* ---------- Agenda (.ics), événements sur la journée, rappel la veille à 18 h ---------- */
  const icsText = s => String(s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
  function ics(events) {
    const d = s => s.replace(/-/g, '');
    const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mes absences//FR'].concat(events.flatMap(e => [
      'BEGIN:VEVENT', 'UID:' + e.uid + '@mes-absences', 'DTSTAMP:' + stamp,
      'DTSTART;VALUE=DATE:' + d(e.start), 'DTEND;VALUE=DATE:' + d(e.endExclusive),
      'SUMMARY:' + icsText(e.title), 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsText(e.title),
      'TRIGGER:-PT6H', 'END:VALARM', 'END:VEVENT']), 'END:VCALENDAR', '').join('\r\n');
  }

  const api = { pdf, xlsx, ics };
  if (typeof module !== 'undefined') module.exports = api; else root.Exports = api;
})(this);
