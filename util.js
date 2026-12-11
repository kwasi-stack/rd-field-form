/* Small helpers shared by forms.js and app.js */
(function () {
  'use strict';
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function pad(x, w) { x = String(x); while (x.length < (w || 2)) x = '0' + x; return x; }

  var U = {
    pad: pad,
    todayISO: function () {
      var d = new Date();
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    },
    /** 2026-12-09 -> 09-Dec-2026 */
    fmtDate: function (iso) {
      if (!iso) return '-';
      var p = String(iso).split('-');
      if (p.length !== 3) return iso;
      return p[2] + '-' + MONTHS[Number(p[1]) - 1] + '-' + p[0];
    },
    fmtDateTime: function (ms) {
      var d = new Date(ms);
      return pad(d.getDate()) + '-' + MONTHS[d.getMonth()] + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    },
    /** number or '' (so empty answers stay empty in the sheet) */
    num: function (v) {
      if (v === '' || v === null || v === undefined) return '';
      var x = Number(String(v).replace(',', '.'));
      return isNaN(x) ? '' : x;
    },
    sum: function (items, k) {
      var s = 0;
      items.forEach(function (i) { var x = U.num(i[k]); if (x !== '') s += x; });
      return s;
    },
    round: function (x) { return Math.round(x * 100) / 100; },
    uniq: function (arr) {
      var seen = {}, out = [];
      arr.forEach(function (a) { if (a && !seen[a]) { seen[a] = 1; out.push(a); } });
      return out;
    },
    has: function (items, k) { return items.some(function (i) { return i[k]; }); },
    lines: function (arr) { return arr.filter(function (l) { return l !== null && l !== undefined; }).join('\n'); },
    key: function (s) { return String(s || '').replace(/\s+/g, '').toUpperCase(); },
    /** 8.8634 -> "08.8634°" (pad 2) ; 12.5254 -> "012.5254°" (pad 3), the format already used in Seed Collection */
    coord: function (v, padInt) {
      if (v === '' || v === null || v === undefined) return '';
      var s = String(v).replace(/[°\s]/g, '').replace(',', '.').replace(/^[-+]/, '');
      var x = Number(s);
      if (isNaN(x)) return String(v);
      var parts = s.split('.');
      var dec = parts[1] ? parts[1].length : 0;
      dec = Math.min(Math.max(dec, 4), 6);
      var f = Math.abs(x).toFixed(dec).split('.');
      return pad(f[0], padInt) + '.' + f[1] + '°';
    },
    esc: function (s) {
      return String(s === undefined || s === null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }
  };
  window.RDU = U;
})();
