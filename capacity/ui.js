/* واجهة شيت السعة — عدتي */
(function () {
  'use strict';
  var C = window.CAP;

  var CAPS = [
    { key: 'c5', label: 'Cleopatra 1 WH', def: 3600 },
    { key: 'c6', label: 'Kadmar WH', def: 7000 },
    { key: 'c7', label: 'NEW WH', def: 38000 },
    { key: 'c9', label: '201 total', def: 4000 },
    { key: 'c11', label: '305 Total', def: 25000 },
    { key: 'c13', label: '307A Total', def: 17000 },
    { key: 'c15', label: '307B Total', def: 15000 }
  ];
  var RMS = [
    { key: 'r9', label: '201 total', def: 0 },
    { key: 'r11', label: '305 Total', def: 11000 },
    { key: 'r13', label: '307A Total', def: 1000 },
    { key: 'r15', label: '307B Total', def: 4000 }
  ];
  var LOC = {
    '301/2 F.P. WAREHOUSE': '201',
    '303 F.P. WAREHOUSE': '201',
    '305 WAREHOUSE': '305',
    '307 F.P. WAREHOUSE': '307',
    '307B WAREHOUSE': '307',
    'NEW WAREHOUSE': 'NEW WH',
    'KADMAR WH': 'Kadmar',
    'CLEOPATRA 1 WH': 'Cleopatra'
  };
  var WHERE = {
    '201': '201 total (FP)',
    '305': '305 Total (FP)',
    '307': '307A + 307B · 60/40',
    'NEW WH': 'NEW WH (current)',
    'Kadmar': 'Kadmar (current)',
    'Cleopatra': 'Cleopatra (current)'
  };
  var ORDER = ['CLEOPATRA 1 WH', 'KADMAR WH', 'NEW WAREHOUSE', '301/2 F.P. WAREHOUSE', '303 F.P. WAREHOUSE', '305 WAREHOUSE', '307 F.P. WAREHOUSE', '307B WAREHOUSE'];
  var LABEL = {
    'CLEOPATRA 1 WH': 'Cleopatra 1 WH',
    'KADMAR WH': 'KADMAR WH',
    'NEW WAREHOUSE': 'New Warehouse',
    '301/2 F.P. WAREHOUSE': '301/2 F.P. WAREHOUSE',
    '303 F.P. WAREHOUSE': '303 F.P. WAREHOUSE',
    '305 WAREHOUSE': '305 WAREHOUSE',
    '307 F.P. WAREHOUSE': '307 F.P. WAREHOUSE',
    '307B WAREHOUSE': '307B WAREHOUSE'
  };

  var S = { report: null, caps: {}, rms: {}, dateStr: '', capBytes: null, capName: '', capPkg: null, result: null };

  function $(id) { return document.getElementById(id); }
  function show(el, on) { el.classList.toggle('hidden', !on); }
  function msg(el, kind, text) {
    el.className = 'msg' + (text ? ' on ' + kind : '');
    el.textContent = text || '';
  }

  /* ---------- التاريخ ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function isoToSheet(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return '';
    return m[3] + '.' + m[2] + '.' + m[1];
  }

  /* ---------- الحقول ---------- */
  function buildFields() {
    var cf = $('capFields'), rf = $('rmFields');
    cf.innerHTML = ''; rf.innerHTML = '';
    CAPS.forEach(function (f) {
      var d = document.createElement('div'); d.className = 'field';
      var id = 'in_' + f.key;
      d.innerHTML = '<label for="' + id + '">' + f.label + '</label>' +
        '<input type="number" id="' + id + '" inputmode="decimal" step="any" min="0">';
      cf.appendChild(d);
      S.caps[f.key] = f.def;
      d.querySelector('input').value = f.def;
      d.querySelector('input').addEventListener('input', function (e) {
        S.caps[f.key] = C.num(e.target.value);
        recompute();
      });
    });
    RMS.forEach(function (f) {
      var d = document.createElement('div'); d.className = 'field';
      var id = 'in_' + f.key;
      d.innerHTML = '<label for="' + id + '">' + f.label + '</label>' +
        '<input type="number" id="' + id + '" inputmode="decimal" step="any" min="0">';
      rf.appendChild(d);
      S.rms[f.key] = f.def;
      d.querySelector('input').value = f.def;
      d.querySelector('input').addEventListener('input', function (e) {
        S.rms[f.key] = C.num(e.target.value);
        recompute();
      });
    });
  }

  function resetVals() {
    CAPS.forEach(function (f) { S.caps[f.key] = f.def; var el = $('in_' + f.key); if (el) el.value = f.def; });
    RMS.forEach(function (f) { S.rms[f.key] = f.def; var el = $('in_' + f.key); if (el) el.value = f.def; });
    $('dateInput').value = todayISO();
    S.dateStr = isoToSheet($('dateInput').value);
    recompute();
  }

  /* ---------- قراءة التقرير ---------- */
  function readReport(buf) {
    var t0 = performance.now();
    var wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
    var best = null;
    wb.SheetNames.forEach(function (name) {
      var ws = wb.Sheets[name];
      var aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, blankrows: false });
      if (!aoa || !aoa.length) return;
      for (var i = 0; i < Math.min(aoa.length, 15); i++) {
        var row = aoa[i] || [], loc = -1, w = -1;
        for (var j = 0; j < row.length; j++) {
          var s = String(row[j] == null ? '' : row[j]).trim();
          if (loc < 0 && s.indexOf('存放地点') >= 0) loc = j;
          if (w < 0 && s.indexOf('净重') >= 0) w = j;
        }
        if (loc >= 0 && w >= 0) {
          if (!best || aoa.length > best.rows.length) best = { name: name, header: i, locCol: loc, wCol: w, rows: aoa };
          break;
        }
      }
    });
    if (!best) throw new Error('مش لاقي في الملف عمود «存放地点» وعمود «净重». اتأكد إن ده تقرير المخزون اليومي.');

    var agg = {}, rowCount = 0, kg = 0;
    for (var i = best.header + 1; i < best.rows.length; i++) {
      var row = best.rows[i] || [];
      var loc = C.norm(row[best.locCol]);
      if (!loc) continue;
      var w = C.num(row[best.wCol]);
      agg[loc] = (agg[loc] || 0) + w;
      kg += w; rowCount++;
    }
    var ms = performance.now() - t0;
    return { sheetName: best.name, rowCount: rowCount, kg: kg, agg: agg, ms: ms };
  }

  /* ---------- الحساب ---------- */
  function compute() {
    var r = S.report, caps = S.caps, rms = S.rms;
    function tons(k) { return C.R5((r.agg[k] || 0) / 1000); }
    var cur10 = tons('CLEOPATRA 1 WH');
    var cur6 = tons('KADMAR WH');
    var cur12 = tons('NEW WAREHOUSE');
    var fp201 = C.R5(tons('301/2 F.P. WAREHOUSE') + tons('303 F.P. WAREHOUSE'));
    var fp305 = tons('305 WAREHOUSE');
    var split = C.R5(tons('307 F.P. WAREHOUSE') + tons('307B WAREHOUSE'));
    var fp307a = C.R5(split * 0.6);
    var fp307b = C.R5(split * 0.4);

    var v = {
      cur10: cur10, cur6: cur6, cur12: cur12,
      fp201: fp201, fp305: fp305, fp307a: fp307a, fp307b: fp307b,
      f5: C.R5(caps.c5 - cur10),
      f6: C.R5(caps.c6 - cur6),
      f7: C.R5(caps.c7 - cur12),
      f9: C.R5(caps.c9 - fp201 - rms.r9),
      f11: C.R5(caps.c11 - fp305 - rms.r11),
      f13: C.R5(caps.c13 - fp307a - rms.r13),
      f15: C.R5(caps.c15 - fp307b - rms.r15)
    };
    v.totFP = C.R5(cur10 + cur6 + cur12 + fp201 + fp305 + fp307a + fp307b);
    v.totFree = C.R5(v.f5 + v.f6 + v.f7 + v.f9 + v.f11 + v.f13 + v.f15);
    v.split = split;

    var cells = [
      { ref: 'D5', v: caps.c5 }, { ref: 'E5', v: cur10 }, { ref: 'F5', v: v.f5 },
      { ref: 'D6', v: caps.c6 }, { ref: 'E6', v: cur6 }, { ref: 'F6', v: v.f6 },
      { ref: 'D7', v: caps.c7 }, { ref: 'E7', v: cur12 }, { ref: 'F7', v: v.f7 },
      { ref: 'A9', v: caps.c9 }, { ref: 'D9', v: fp201 }, { ref: 'E9', v: rms.r9 }, { ref: 'F9', v: v.f9 },
      { ref: 'A11', v: caps.c11 }, { ref: 'D11', v: fp305 }, { ref: 'E11', v: rms.r11 }, { ref: 'F11', v: v.f11 },
      { ref: 'A13', v: caps.c13 }, { ref: 'D13', v: fp307a }, { ref: 'E13', v: rms.r13 }, { ref: 'F13', v: v.f13 },
      { ref: 'A15', v: caps.c15 }, { ref: 'D15', v: fp307b }, { ref: 'E15', v: rms.r15 }, { ref: 'F15', v: v.f15 },
      { ref: 'F16', v: v.totFP }, { ref: 'F17', v: v.totFree }
    ];

    var unknown = Object.keys(r.agg).filter(function (k) { return !LOC[k]; }).map(function (k) {
      return { loc: k, tons: C.R5(r.agg[k] / 1000) };
    });
    var breakdown = ORDER.map(function (k) {
      return { loc: k, label: LABEL[k], tons: C.R5((r.agg[k] || 0) / 1000), where: WHERE[LOC[k]] };
    });

    return { v: v, cells: cells, unknown: unknown, breakdown: breakdown, caps: caps, rms: rms };
  }

  /* ---------- عرض النتيجة ---------- */
  function renderSheet(res) {
    var v = res.v, caps = res.caps, rms = res.rms, f = C.fmt;
    var h = '<p class="sheetdate">شيت <b>' + S.dateStr + '</b></p>';
    h += '<div class="tblscroll"><table class="res"><thead><tr><th>المخزن</th><th>السعة</th><th>المخزون</th><th>الفاضي</th></tr></thead><tbody>';
    h += '<tr><td>Cleopatra 1 WH</td><td class="n">' + f(caps.c5) + '</td><td class="n">' + f(v.cur10) + '</td><td class="n">' + f(v.f5) + '</td></tr>';
    h += '<tr><td>Kadmar WH</td><td class="n">' + f(caps.c6) + '</td><td class="n">' + f(v.cur6) + '</td><td class="n">' + f(v.f6) + '</td></tr>';
    h += '<tr><td>NEW WH</td><td class="n">' + f(caps.c7) + '</td><td class="n">' + f(v.cur12) + '</td><td class="n">' + f(v.f7) + '</td></tr>';
    h += '</tbody></table></div>';
    h += '<div class="tblscroll" style="margin-top:12px"><table class="res"><thead><tr><th>المخزن</th><th>السعة</th><th>FP</th><th>RM</th><th>الفاضي</th></tr></thead><tbody>';
    h += '<tr><td>201 total</td><td class="n">' + f(caps.c9) + '</td><td class="n">' + f(v.fp201) + '</td><td class="n">' + f(rms.r9) + '</td><td class="n">' + f(v.f9) + '</td></tr>';
    h += '<tr><td>305 Total</td><td class="n">' + f(caps.c11) + '</td><td class="n">' + f(v.fp305) + '</td><td class="n">' + f(rms.r11) + '</td><td class="n">' + f(v.f11) + '</td></tr>';
    h += '<tr><td>307A Total</td><td class="n">' + f(caps.c13) + '</td><td class="n">' + f(v.fp307a) + '</td><td class="n">' + f(rms.r13) + '</td><td class="n">' + f(v.f13) + '</td></tr>';
    h += '<tr><td>307B Total</td><td class="n">' + f(caps.c15) + '</td><td class="n">' + f(v.fp307b) + '</td><td class="n">' + f(rms.r15) + '</td><td class="n">' + f(v.f15) + '</td></tr>';
    h += '</tbody></table></div>';
    h += '<div class="tots">' +
      '<div class="totline"><span>إجمالي اللي في المخازن (FP)</span><b>' + f(v.totFP) + '</b></div>' +
      '<div class="totline"><span>إجمالي الفاضي</span><b>' + f(v.totFree) + '</b></div>' +
      '</div>';
    $('sheetBox').innerHTML = h;
    $('tots').innerHTML = '<p class="note" style="margin:0">الأرقام في الإكسل بتظهر بنفس تنسيق شيتاتك القديمة (مستديرة)، والقيمة الكاملة محفوظة جوه الخلية.</p>';
  }

  function renderBreakdown(rep, res) {
    var tb = $('breakdown').getElementsByTagName('tbody')[0];
    var h = '';
    res.breakdown.forEach(function (b) {
      h += '<tr><td>' + b.label + '</td><td class="n">' + C.fmt(b.tons) + '</td><td dir="ltr" class="wh">' + b.where + '</td></tr>';
    });
    res.unknown.forEach(function (u) {
      h += '<tr><td dir="ltr" class="wh"><b>' + u.loc + '</b></td><td class="n">' + C.fmt(u.tons) + '</td><td>مش متحسب — مالوش سطر في الشيت</td></tr>';
    });
    tb.innerHTML = h;
    if (res.unknown.length) {
      msg($('unknownMsg'), 'warn', 'في ' + res.unknown.length + ' مكان تخزين في التقرير مش موجود في شيت السعة، فوزنه مش داخل في الأرقام. راجعه فوق.');
    } else {
      msg($('unknownMsg'), '', '');
    }
  }

  function recompute() {
    if (!S.report) return;
    var res = compute();
    S.result = res;
    renderSheet(res);
    renderBreakdown(S.report, res);
    window.CAP_DEBUG = {
      dateStr: S.dateStr,
      cells: res.cells,
      totals: { fp: res.v.totFP, free: res.v.totFree },
      parseMs: S.report.ms,
      rows: S.report.rowCount,
      sheetName: S.report.sheetName,
      unknown: res.unknown
    };
  }

  /* ---------- التنزيل ---------- */
  function save(bytes, name) {
    var blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 2000);
  }

  function downloadSheet() {
    try {
      if (!S.dateStr) { msg($('dlMsg'), 'err', 'حدّد تاريخ الشيت الأول.'); return; }
      var pkg = C.buildStandalone(S.dateStr, S.result.cells);
      save(C.pkgToBytes(pkg), 'capacity-' + S.dateStr + '.xlsx');
      msg($('dlMsg'), 'ok', 'نزل شيت ' + S.dateStr + ' — ملف فيه الشيت ده لوحده.');
    } catch (e) {
      msg($('dlMsg'), 'err', 'حصلت مشكلة في تجهيز الملف: ' + e.message);
    }
  }

  function downloadFull() {
    try {
      if (!S.capPkg) { msg($('dlMsg'), 'err', 'ارفع ملف الـcapacity الأول.'); return; }
      var pkg = C.appendSheet(S.capPkg, S.dateStr, S.result.cells);
      save(C.pkgToBytes(pkg), S.capName || ('capacity-' + S.dateStr + '.xlsx'));
      msg($('dlMsg'), 'ok', 'نزل الملف كامل وفيه شيت ' + S.dateStr + ' في الآخر.');
    } catch (e) {
      msg($('dlMsg'), 'err', 'مقدرتش أضيف الشيت على الملف ده (' + e.message + '). جرّب «نزّل شيت النهارده» لوحده.');
    }
  }

  /* ---------- الأحداث ---------- */
  function onReport(file) {
    msg($('reportMsg'), '', '');
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var rep = readReport(fr.result);
        if (!rep.rowCount) throw new Error('الملف مفيهوش صفوف بيانات تحت الهيدر.');
        S.report = rep;
        show($('reportInfo'), true);
        $('reportFile').innerHTML = '<b>' + file.name + '</b><span>شيت «' + rep.sheetName + '» — ' +
          rep.rowCount.toLocaleString('en-US') + ' صف — اتقري في ' + (rep.ms / 1000).toFixed(2) + ' ثانية</span>';
        show($('step2'), true); show($('step3'), true);
        recompute();
        msg($('reportMsg'), 'ok', 'اتقرأ ' + rep.rowCount.toLocaleString('en-US') + ' صف، وإجمالي الوزن ' + C.fmt(C.R5(rep.kg / 1000)) + ' طن.');
      } catch (e) {
        S.report = null;
        show($('reportInfo'), false); show($('step2'), false); show($('step3'), false);
        msg($('reportMsg'), 'err', e.message);
      }
    };
    fr.onerror = function () { msg($('reportMsg'), 'err', 'مقدرتش أقرا الملف.'); };
    fr.readAsArrayBuffer(file);
  }

  function onCapFile(file) {
    msg($('capMsg'), '', '');
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var u8 = new Uint8Array(fr.result);
        var pkg = C.unzip(u8);
        if (!pkg.map['xl/workbook.xml']) throw new Error('الملف مش ملف Excel صالح.');
        S.capPkg = pkg; S.capName = file.name;
        show($('capFile'), true);
        $('capFile').innerHTML = '<b>' + file.name + '</b><span>الشيت هيتضاف في الآخر</span>';
        show($('dlFull'), true);
        msg($('capMsg'), 'ok', 'اتقرأ الملف. هيتضاف شيت ' + (S.dateStr || 'النهارده') + ' عليه.');
      } catch (e) {
        S.capPkg = null; show($('capFile'), false); show($('dlFull'), false);
        msg($('capMsg'), 'err', 'مقدرتش أقرا الملف ده: ' + e.message);
      }
    };
    fr.readAsArrayBuffer(file);
  }

  function wire() {
    var ri = $('reportInput'), ci = $('capInput');
    $('pickReport').addEventListener('click', function () { ri.click(); });
    $('pickCap').addEventListener('click', function () { ci.click(); });
    ri.addEventListener('change', function () { if (ri.files[0]) onReport(ri.files[0]); });
    ci.addEventListener('change', function () { if (ci.files[0]) onCapFile(ci.files[0]); });
    var drop = $('drop');
    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('on'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('on'); });
    });
    drop.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) onReport(f);
    });
    $('dateInput').value = todayISO();
    S.dateStr = isoToSheet($('dateInput').value);
    $('dateHint').textContent = 'الشيت هيتسمى ' + S.dateStr + ' — زي شيتاتك. غيّره لو بتعمل شيت يوم تاني.';
    $('dateInput').addEventListener('change', function () {
      var iso = $('dateInput').value;
      S.dateStr = isoToSheet(iso);
      $('dateHint').textContent = S.dateStr ? ('الشيت هيتسمى ' + S.dateStr + '.') : 'اختار تاريخ.';
      recompute();
    });
    $('resetVals').addEventListener('click', resetVals);
    $('dlSheet').addEventListener('click', downloadSheet);
    $('dlFull').addEventListener('click', downloadFull);
  }

  buildFields();
  wire();
})();
