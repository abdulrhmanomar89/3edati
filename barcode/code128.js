/* مولّد أكواد Code 128 — بسيط ومحلي بالكامل (بدون أي مكتبة خارجية).
   بيختار بين المجموعة B والمجموعة C بأقل عدد رموز ممكن،
   وبيحسب رقم التحقق (checksum) ويضيف علامة البداية والنهاية.
   الاستخدام:  Code128.encode("040322612232128WXXXX")
   بيرجّع: { ok:true, text:"...", modules:"10110...", symbols:[...] }
   أو:     { ok:false, error:"..." } */
var Code128 = (function () {
  'use strict';

  /* أنماط الـ107 رمز (كل رمز 11 وحدة، ورمز التوقف 13 وحدة) */
  var BARS = [
    '11011001100','11001101100','11001100110','10010011000','10010001100',
    '10001001100','10011001000','10011000100','10001100100','11001001000',
    '11001000100','11000100100','10110011100','10011011100','10011001110',
    '10111001100','10011101100','10011100110','11001110010','11001011100',
    '11001001110','11011100100','11001110100','11101101110','11101001100',
    '11100101100','11100100110','11101100100','11100110100','11100110010',
    '11011011000','11011000110','11000110110','10100011000','10001011000',
    '10001000110','10110001000','10001101000','10001100010','11010001000',
    '11000101000','11000100010','10110111000','10110001110','10001101110',
    '10111011000','10111000110','10001110110','11101110110','11010001110',
    '11000101110','11011101000','11011100010','11011101110','11101011000',
    '11101000110','11100010110','11101101000','11101100010','11100011010',
    '11101111010','11001000010','11110001010','10100110000','10100001100',
    '10010110000','10010000110','10000101100','10000100110','10110010000',
    '10110000100','10011010000','10011000010','10000110100','10000110010',
    '11000010010','11001010000','11110111010','11000010100','10001111010',
    '10100111100','10010111100','10010011110','10111100100','10011110100',
    '10011110010','11110100100','11110010100','11110010010','11011011110',
    '11011110110','11110110110','10101111000','10100011110','10001011110',
    '10111101000','10111100010','11110101000','11110100010','10111011110',
    '10111101110','11101011110','11110101110','11010000100','11010010000',
    '11010011100','1100011101011'
  ];

  var START_B = 104, START_C = 105, SWITCH_C = 99, SWITCH_B = 100, STOP = 106;
  var QUIET = 10; /* وحدات فاضية على كل جنب — لازم للماسح */

  function isDigit(ch) { return ch >= '0' && ch <= '9'; }
  function isPrintable(ch) { var c = ch.charCodeAt(0); return c >= 32 && c <= 126; }

  /* اختيار المجموعات بأقل عدد رموز (B و C) عبر برمجة ديناميكية قصيرة */
  function plan(text) {
    var n = text.length, INF = 1e9, i, s;
    var cost = [];   /* cost[i][s] — s: 0 = B، 1 = C */
    var prev = [];   /* prev[i][s] = {from, action} */
    for (i = 0; i <= n; i++) { cost.push([INF, INF]); prev.push([null, null]); }

    cost[0][0] = 1; prev[0][0] = { from: null, act: 'startB' };
    cost[0][1] = 1; prev[0][1] = { from: null, act: 'startC' };

    for (i = 0; i <= n; i++) {
      /* تبديل المجموعة عند نفس الموضع (بيكلّف رمز واحد) */
      if (cost[i][0] + 1 < cost[i][1]) {
        cost[i][1] = cost[i][0] + 1;
        prev[i][1] = { from: [i, 0], act: 'switchC' };
      }
      if (cost[i][1] + 1 < cost[i][0]) {
        cost[i][0] = cost[i][1] + 1;
        prev[i][0] = { from: [i, 1], act: 'switchB' };
      }
      if (i === n) break;

      /* مجموعة B: أي حرف مطبوع */
      if (cost[i][0] < INF && isPrintable(text[i])) {
        if (cost[i][0] + 1 < cost[i + 1][0]) {
          cost[i + 1][0] = cost[i][0] + 1;
          prev[i + 1][0] = { from: [i, 0], act: 'B', at: i };
        }
      }
      /* مجموعة C: رقمين في المرة */
      if (cost[i][1] < INF && i + 1 < n && isDigit(text[i]) && isDigit(text[i + 1])) {
        if (cost[i][1] + 1 < cost[i + 2][1]) {
          cost[i + 2][1] = cost[i][1] + 1;
          prev[i + 2][1] = { from: [i, 1], act: 'C', at: i };
        }
      }
    }

    var endSet = cost[n][0] <= cost[n][1] ? 0 : 1;
    if (cost[n][endSet] >= INF) return null;

    /* الرجوع بالخطوات */
    var steps = [], cur = [n, endSet];
    while (cur) {
      var p = prev[cur[0]][cur[1]];
      if (!p) return null;
      steps.push({ i: cur[0], set: cur[1], act: p.act, at: p.at, from: p.from });
      cur = p.from;
    }
    steps.reverse();
    return steps;
  }

  function encode(text) {
    if (typeof text !== 'string') return { ok: false, error: 'مفيش كود.' };
    if (text.length === 0) return { ok: false, error: 'الكود فاضي.' };

    for (var k = 0; k < text.length; k++) {
      var c = text.charCodeAt(k);
      if (c < 32 || c > 126) {
        return {
          ok: false,
          error: 'فيه حرف مش مدعوم في Code 128: «' + text[k] + '» (كود ' + c + '). المسموح: حروف إنجليزي وأرقام ورموز عادية من غير سطر جديد.',
          badIndex: k, badChar: text[k]
        };
      }
    }

    var steps = plan(text);
    if (!steps) return { ok: false, error: 'الكود ده مش بيتحول لباركود Code 128.' };

    var values = [];
    for (var s = 0; s < steps.length; s++) {
      var st = steps[s];
      if (st.act === 'startB') values.push(START_B);
      else if (st.act === 'startC') values.push(START_C);
      else if (st.act === 'switchC') values.push(SWITCH_C);
      else if (st.act === 'switchB') values.push(SWITCH_B);
      else if (st.act === 'B') values.push(text.charCodeAt(st.at) - 32);
      else if (st.act === 'C') values.push(parseInt(text.substr(st.at, 2), 10));
    }

    /* رقم التحقق: مجموع (قيمة الرمز × ترتيبه) + رمز البداية، مودولو 103 */
    var sum = values[0];
    for (var v = 1; v < values.length; v++) sum += values[v] * v;
    var checksum = sum % 103;
    values.push(checksum, STOP);

    var modules = '';
    for (var w = 0; w < values.length; w++) modules += BARS[values[w]];

    return {
      ok: true,
      text: text,
      symbols: values,
      checksum: checksum,
      modules: modules,
      quiet: QUIET,
      widthModules: modules.length + QUIET * 2
    };
  }

  /* شريط SVG جاهز (بيه المناطق الفاضية على الجناب) */
  function toSVG(res, opts) {
    opts = opts || {};
    var h = opts.height || 60;
    var total = res.widthModules;
    var rects = '', run = 0, pos = 0, m = res.modules;
    for (var i = 0; i <= m.length; i++) {
      if (i < m.length && m[i] === '1') { run++; }
      else {
        if (run > 0) {
          rects += '<rect x="' + (QUIET + pos) + '" y="0" width="' + run + '" height="' + h + '"/>';
          pos += run; run = 0;
        }
        if (i < m.length) pos += 1;
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + h + '" ' +
      'preserveAspectRatio="none" role="img" aria-label="باركود ' + res.text.replace(/[&<>"]/g, '') + '">' +
      '<rect x="0" y="0" width="' + total + '" height="' + h + '" fill="#fff"/>' +
      '<g fill="#000" shape-rendering="crispEdges">' + rects + '</g></svg>';
  }

  var api = { encode: encode, toSVG: toSVG, BARS: BARS, QUIET: QUIET };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
