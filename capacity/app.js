/* شيت سعة المخازن اليومي — كل الحساب جوه المتصفح */
(function () {
  'use strict';

  var NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  var R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  var PKG_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
  var CT_WS = 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml';

  /* ---------- أرقام ---------- */
  function R5(n) { var r = Math.round(n * 1e5) / 1e5; return Object.is(r, -0) ? 0 : r; }
  function num(v) {
    if (v == null || v === '') return 0;
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var s = String(v).replace(/[,\s\u00a0\u3000]/g, '');
    var x = parseFloat(s);
    return isFinite(x) ? x : 0;
  }
  function fmt(n) { return String(R5(n)); }
  function norm(s) { return String(s == null ? '' : s).replace(/\u3000/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase(); }

  /* ---------- CRC32 ---------- */
  var CRC_T = (function () {
    var t = new Int32Array(256), c, n, k;
    for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c; }
    return t;
  })();
  function crc32(u8) {
    var c = -1;
    for (var i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
  }

  /* ---------- فك ضغط deflate ---------- */
  var LBASE = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
  var LEXT = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
  var DBASE = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
  var DEXT = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
  var CLORDER = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];

  function inflateRaw(data) {
    var p = 0, bb = 0, bc = 0, out = new Uint8Array(65536), ol = 0;
    function grow(n) {
      if (ol + n <= out.length) return;
      var nb = new Uint8Array(Math.max(out.length * 2, ol + n));
      nb.set(out.subarray(0, ol)); out = nb;
    }
    function bits(n) {
      while (bc < n) { bb += data[p++] * Math.pow(2, bc); bc += 8; }
      var m = Math.pow(2, n), v = bb % m;
      bb = (bb - v) / m; bc -= n; return v;
    }
    function buildHuff(lens) {
      var counts = new Uint16Array(16), offs = new Uint16Array(16), i, total = 0;
      for (i = 0; i < lens.length; i++) counts[lens[i]]++;
      counts[0] = 0;
      for (i = 1; i < 16; i++) { offs[i] = total; total += counts[i]; }
      var sym = new Uint16Array(total);
      for (i = 0; i < lens.length; i++) if (lens[i]) sym[offs[lens[i]]++] = i;
      return { counts: counts, sym: sym };
    }
    function decode(h) {
      var code = 0, first = 0, index = 0, len, count;
      for (len = 1; len <= 15; len++) {
        code |= bits(1);
        count = h.counts[len];
        if (code - first < count) return h.sym[index + (code - first)];
        index += count; first = (first + count) * 2; code *= 2;
      }
      throw new Error('deflate');
    }
    var fixedLit = null, fixedDist = null, last = 0;
    while (!last) {
      last = bits(1);
      var type = bits(2), lit, dist;
      if (type === 0) {
        bb = 0; bc = 0;
        var len = data[p] | (data[p + 1] << 8); p += 4;
        grow(len); out.set(data.subarray(p, p + len), ol); ol += len; p += len;
      } else if (type === 1) {
        if (!fixedLit) {
          var l = new Uint8Array(288), d = new Uint8Array(30), i;
          for (i = 0; i < 144; i++) l[i] = 8;
          for (i = 144; i < 256; i++) l[i] = 9;
          for (i = 256; i < 280; i++) l[i] = 7;
          for (i = 280; i < 288; i++) l[i] = 8;
          for (i = 0; i < 30; i++) d[i] = 5;
          fixedLit = buildHuff(l); fixedDist = buildHuff(d);
        }
        lit = fixedLit; dist = fixedDist;
        run(lit, dist);
      } else if (type === 2) {
        var hlit = bits(5) + 257, hdist = bits(5) + 1, hclen = bits(4) + 4, j;
        var cl = new Uint8Array(19);
        for (j = 0; j < hclen; j++) cl[CLORDER[j]] = bits(3);
        var clh = buildHuff(cl);
        var lens = new Uint8Array(hlit + hdist), k = 0;
        while (k < hlit + hdist) {
          var s = decode(clh);
          if (s < 16) { lens[k++] = s; }
          else if (s === 16) { var rep = bits(2) + 3, prev = lens[k - 1]; while (rep--) lens[k++] = prev; }
          else if (s === 17) { var r17 = bits(3) + 3; while (r17--) lens[k++] = 0; }
          else { var r18 = bits(7) + 11; while (r18--) lens[k++] = 0; }
        }
        run(buildHuff(lens.subarray(0, hlit)), buildHuff(lens.subarray(hlit)));
      } else throw new Error('deflate type');
    }
    function run(lit, dist) {
      for (;;) {
        var s = decode(lit);
        if (s < 256) { grow(1); out[ol++] = s; }
        else if (s === 256) return;
        else {
          var li = s - 257, len = LBASE[li] + bits(LEXT[li]);
          var ds = decode(dist), d = DBASE[ds] + bits(DEXT[ds]);
          grow(len);
          for (var i = 0; i < len; i++) { out[ol] = out[ol - d]; ol++; }
        }
      }
    }
    return out.subarray(0, ol);
  }

  /* ---------- zip ---------- */
  function unzip(buf) {
    var dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    var eocd = -1;
    for (var i = buf.length - 22; i >= 0 && i > buf.length - 66000; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('zip');
    var count = dv.getUint16(eocd + 10, true), cdOff = dv.getUint32(eocd + 16, true);
    var names = [], map = {}, q = cdOff;
    for (var n = 0; n < count; n++) {
      if (dv.getUint32(q, true) !== 0x02014b50) throw new Error('zip cd');
      var method = dv.getUint16(q + 10, true), csize = dv.getUint32(q + 20, true);
      var nl = dv.getUint16(q + 28, true), el = dv.getUint16(q + 30, true), cl = dv.getUint16(q + 32, true);
      var lo = dv.getUint32(q + 42, true);
      var name = new TextDecoder('utf-8').decode(buf.subarray(q + 46, q + 46 + nl));
      var lnl = dv.getUint16(lo + 26, true), lel = dv.getUint16(lo + 28, true);
      var ds = lo + 30 + lnl + lel;
      var raw = buf.subarray(ds, ds + csize), data;
      if (method === 0) data = raw.slice();
      else if (method === 8) data = inflateRaw(raw);
      else throw new Error('zip method ' + method);
      names.push(name); map[name] = data;
      q += 46 + nl + el + cl;
    }
    return { names: names, map: map };
  }

  function zipStore(files) {
    var enc = new TextEncoder(), parts = [], central = [], offset = 0, i;
    var now = new Date();
    var dtime = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xFFFF;
    var ddate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF;
    for (i = 0; i < files.length; i++) {
      var nameU8 = enc.encode(files[i].name), data = files[i].data, crc = crc32(data);
      var lh = new Uint8Array(30 + nameU8.length), lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true); lv.setUint16(10, dtime, true); lv.setUint16(12, ddate, true);
      lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameU8.length, true); lv.setUint16(28, 0, true);
      lh.set(nameU8, 30);
      parts.push(lh, data);
      var ch = new Uint8Array(46 + nameU8.length), cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true); cv.setUint16(12, dtime, true); cv.setUint16(14, ddate, true);
      cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameU8.length, true); cv.setUint16(30, 0, true); cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true); cv.setUint16(36, 0, true); cv.setUint32(38, 0, true); cv.setUint32(42, offset, true);
      ch.set(nameU8, 46);
      central.push(ch);
      offset += lh.length + data.length;
    }
    var cdSize = 0; for (i = 0; i < central.length; i++) cdSize += central[i].length;
    var eocd = new Uint8Array(22), ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, central.length, true); ev.setUint16(10, central.length, true);
    ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
    var total = offset + cdSize + 22, res = new Uint8Array(total), at = 0;
    for (i = 0; i < parts.length; i++) { res.set(parts[i], at); at += parts[i].length; }
    for (i = 0; i < central.length; i++) { res.set(central[i], at); at += central[i].length; }
    res.set(eocd, at);
    return res;
  }

  /* ---------- xml ---------- */
  function dec(u8) { return new TextDecoder('utf-8').decode(u8); }
  function enc(s) { return new TextEncoder().encode(s); }
  function parseXml(text) {
    var d = new DOMParser().parseFromString(text, 'application/xml');
    if (d.getElementsByTagName('parsererror').length) throw new Error('xml');
    return d;
  }
  function ser(doc) { return new XMLSerializer().serializeToString(doc); }

  function fillSheetXml(xmlText, dateStr, cells) {
    var doc = parseXml(xmlText);
    var sd = doc.getElementsByTagNameNS(NS, 'sheetData')[0];
    if (!sd) throw new Error('sheet');
    var rows = {};
    Array.prototype.forEach.call(sd.getElementsByTagNameNS(NS, 'row'), function (r) { rows[r.getAttribute('r')] = r; });
    function getRow(n) {
      if (rows[n]) return rows[n];
      var row = doc.createElementNS(NS, 'row');
      row.setAttribute('r', String(n));
      var before = null, k;
      for (k in rows) { if (+k > n && (before === null || +k < +before)) before = k; }
      if (before !== null) sd.insertBefore(row, rows[before]); else sd.appendChild(row);
      rows[n] = row; return row;
    }
    function getCell(ref) {
      var m = /^([A-Z]+)(\d+)$/.exec(ref);
      var row = getRow(+m[2]);
      var list = row.getElementsByTagNameNS(NS, 'c');
      for (var i = 0; i < list.length; i++) if (list[i].getAttribute('r') === ref) return list[i];
      var c = doc.createElementNS(NS, 'c');
      c.setAttribute('r', ref);
      row.appendChild(c); return c;
    }
    var all = cells.slice();
    all.unshift({ ref: 'A1', s: dateStr });
    all.forEach(function (cell) {
      var c = getCell(cell.ref);
      while (c.firstChild) c.removeChild(c.firstChild);
      if (cell.s != null) {
        c.setAttribute('t', 'inlineStr');
        var is = doc.createElementNS(NS, 'is'), t = doc.createElementNS(NS, 't');
        t.textContent = cell.s; is.appendChild(t); c.appendChild(is);
      } else {
        c.removeAttribute('t');
        var v = doc.createElementNS(NS, 'v');
        v.textContent = fmt(cell.v); c.appendChild(v);
      }
    });
    return ser(doc);
  }

  function partPath(target) {
    var t = String(target || '');
    if (t.charAt(0) === '/') return t.slice(1);
    return 'xl/' + t.replace(/^\.\//, '');
  }

  /* يحط الشيت في باكدج موجود (ملف الـcapacity بتاعه) */
  function appendSheet(pkg, dateStr, cells) {
    var wbPath = 'xl/workbook.xml', relsPath = 'xl/_rels/workbook.xml.rels';
    var wbText = dec(pkg.map[wbPath]), relsText = dec(pkg.map[relsPath]);
    var wb = parseXml(wbText), rels = parseXml(relsText);
    var relById = {};
    Array.prototype.forEach.call(rels.getElementsByTagNameNS(PKG_REL_NS, 'Relationship'), function (r) {
      relById[r.getAttribute('Id')] = r.getAttribute('Target');
    });
    var sheets = Array.prototype.slice.call(wb.getElementsByTagNameNS(NS, 'sheet'));
    if (!sheets.length) throw new Error('no sheets');

    var existing = null, tpl = null, tplPath = null, i;
    for (i = 0; i < sheets.length; i++) {
      var nm = sheets[i].getAttribute('name');
      if (nm === dateStr) existing = sheets[i];
      if (/^\d{1,2}\.\d{1,2}\.\d{4}$/.test(nm)) tpl = sheets[i];
    }
    if (!tpl) tpl = sheets[sheets.length - 1];

    if (existing) {
      var p = partPath(relById[existing.getAttributeNS(R_NS, 'id')]);
      if (!pkg.map[p]) throw new Error('sheet part');
      pkg.map[p] = enc(fillSheetXml(dec(pkg.map[p]), dateStr, cells));
      return pkg;
    }

    tplPath = partPath(relById[tpl.getAttributeNS(R_NS, 'id')]);
    if (!pkg.map[tplPath]) throw new Error('sheet part');
    var tplXml = dec(pkg.map[tplPath]);
    if (tplXml.indexOf('r="A16"') < 0 || tplXml.indexOf('r="F17"') < 0) throw new Error('template layout');
    var newXml = fillSheetXml(tplXml, dateStr, cells);

    var maxPart = 0, maxRel = 0, maxSheetId = 0;
    Object.keys(pkg.map).forEach(function (n) {
      var m = /^xl\/worksheets\/sheet(\d+)\.xml$/.exec(n);
      if (m) maxPart = Math.max(maxPart, +m[1]);
    });
    Object.keys(relById).forEach(function (id) {
      var m = /^rId(\d+)$/.exec(id);
      if (m) maxRel = Math.max(maxRel, +m[1]);
    });
    sheets.forEach(function (s) { maxSheetId = Math.max(maxSheetId, +(s.getAttribute('sheetId') || 0)); });

    var newPart = 'xl/worksheets/sheet' + (maxPart + 1) + '.xml';
    var newRelId = 'rId' + (maxRel + 1);

    var rel = rels.createElementNS(PKG_REL_NS, 'Relationship');
    rel.setAttribute('Id', newRelId);
    rel.setAttribute('Type', R_NS + '/worksheet');
    rel.setAttribute('Target', newPart.replace(/^xl\//, ''));
    rels.documentElement.appendChild(rel);

    var sheet = wb.createElementNS(NS, 'sheet');
    sheet.setAttribute('xmlns:r', R_NS);
    sheet.setAttribute('name', dateStr);
    sheet.setAttribute('sheetId', String(maxSheetId + 1));
    sheet.setAttribute('state', 'visible');
    sheet.setAttributeNS(R_NS, 'r:id', newRelId);
    var sheetsEl = wb.getElementsByTagNameNS(NS, 'sheets')[0];
    sheetsEl.appendChild(sheet);

    var newWbText = ser(wb);
    newWbText = newWbText.replace(/activeTab="\d+"/, 'activeTab="' + sheets.length + '"');
    pkg.map[wbPath] = enc(newWbText);
    pkg.map[relsPath] = enc(ser(rels));

    var ctText = dec(pkg.map['[Content_Types].xml']);
    if (ctText.indexOf('/' + newPart) < 0) {
      ctText = ctText.replace('</Types>',
        '<Override PartName="/' + newPart + '" ContentType="' + CT_WS + '"/></Types>');
      pkg.map['[Content_Types].xml'] = enc(ctText);
    }
    pkg.map[newPart] = enc(newXml);
    pkg.names.push(newPart);
    return pkg;
  }

  function buildStandalone(dateStr, cells) {
    var bin = atob(window.TEMPLATE_B64), u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    var pkg = unzip(u8);
    var wbText = dec(pkg.map['xl/workbook.xml']).split('dd.mm.yyyy').join(dateStr);
    pkg.map['xl/workbook.xml'] = enc(wbText);
    pkg.map['xl/worksheets/sheet1.xml'] = enc(fillSheetXml(dec(pkg.map['xl/worksheets/sheet1.xml']), dateStr, cells));
    return pkg;
  }

  function pkgToBytes(pkg) {
    return zipStore(pkg.names.map(function (n) { return { name: n, data: pkg.map[n] }; }));
  }

  window.CAP = {
    R5: R5, num: num, fmt: fmt, norm: norm,
    unzip: unzip, zipStore: zipStore, inflateRaw: inflateRaw, crc32: crc32,
    fillSheetXml: fillSheetXml, appendSheet: appendSheet,
    buildStandalone: buildStandalone, pkgToBytes: pkgToBytes
  };
})();
