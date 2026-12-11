/* R&D Field Form – app logic (offline-first).
 * Reports are saved on the phone first, then uploaded whenever there is
 * signal. Nothing is lost if the network drops.
 */
(function () {
  'use strict';

  var U = window.RDU, FORMS = window.RD_FORMS, UNITS = window.RD_UNITS;
  var S = window.RD_SETTINGS || {};
  var $app = document.getElementById('app');

  /* ------------------------------------------------------------ storage */
  var K = { profile: 'rd_profile', lists: 'rd_lists', queue: 'rd_queue', mem: 'rd_mem', draft: 'rd_draft_', last: 'rd_last_sync' };
  function get(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function put(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { toast('Phone storage is full. Upload pending reports, then delete old ones.'); return false; } }
  function del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }

  function profile() { return get(K.profile, null); }
  function queue() { return get(K.queue, []); }
  function saveQueue(q) {
    // keep every unsent report, and only the latest 80 sent ones
    var sent = q.filter(function (s) { return s.status === 'sent'; });
    if (sent.length > 80) {
      var drop = {};
      sent.sort(function (a, b) { return b.savedAt - a.savedAt; }).slice(80).forEach(function (s) { drop[s.id] = 1; });
      q = q.filter(function (s) { return !drop[s.id]; });
    }
    return put(K.queue, q);
  }

  function lists() {
    var d = JSON.parse(JSON.stringify(window.RD_DEFAULT_LISTS));
    var s = get(K.lists, null);
    if (!s) return d;
    Object.keys(s).forEach(function (k) {
      var v = s[k];
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        d[k] = d[k] || {};
        Object.keys(v).forEach(function (kk) { if (v[kk] && v[kk].length) d[k][kk] = v[kk]; });
      } else if (Array.isArray(v)) {
        if (v.length) d[k] = v;
      } else if (v !== undefined && v !== null && v !== '') d[k] = v;
    });
    return d;
  }

  /* ------------------------------------------------------------ small UI helpers */
  var esc = U.esc;
  function h(html) { $app.innerHTML = html; window.scrollTo(0, 0); }
  function toast(msg, ms) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.className = 'toast show';
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.className = 'toast'; }, ms || 3500);
  }
  function apiReady() { return S.API_URL && /^(https:\/\/|http:\/\/localhost)/.test(S.API_URL); }

  function topbar(title, back) {
    var q = queue(), pend = q.filter(function (s) { return s.status !== 'sent'; }).length;
    var online = navigator.onLine;
    return '<header class="bar">' +
      (back ? '<button class="back" data-go="' + back + '" aria-label="Back">&#8592;</button>' : '') +
      '<div class="ttl">' + esc(title) + '</div>' +
      '<div class="net ' + (online ? 'on' : 'off') + '">' + (online ? 'Online' : 'No signal') + '</div>' +
      '</header>' +
      (pend ? '<div class="pendbar" data-go="history">' + pend + ' report' + (pend > 1 ? 's' : '') +
        ' waiting to upload <span>View</span></div>' : '');
  }

  /* ------------------------------------------------------------ views */
  function viewSetup() {
    var p = profile() || {}, L = lists();
    var unitOpts = UNITS.map(function (u) { return '<option' + (p.unit === u.unit ? ' selected' : '') + '>' + esc(u.unit) + '</option>'; }).join('');
    h(topbar('Set up this phone', p.name ? 'home' : null) +
      '<main class="pad">' +
      '<p class="lead">Fill this in once. It is remembered on this phone.</p>' +
      field('Your name (team leader)', '<input id="s_name" value="' + esc(p.name || '') + '" autocomplete="name">') +
      field('Your unit', '<select id="s_unit"><option value="">Choose…</option>' + unitOpts + '</select>') +
      field('Your team', '<select id="s_team"></select>') +
      field('Access code (from your unit head)', '<input id="s_code" value="' + esc(p.code || '') + '" autocapitalize="off" autocomplete="off">') +
      '<div id="s_err" class="errs"></div>' +
      '<button class="btn primary big" id="s_save">Save</button>' +
      '</main>');
    function fillTeams() {
      var u = document.getElementById('s_unit').value;
      var def = UNITS.filter(function (x) { return x.unit === u; })[0];
      var teams = def ? (L.teams[def.teamKey] || []) : [];
      document.getElementById('s_team').innerHTML = '<option value="">Choose…</option>' +
        teams.map(function (t) { return '<option' + (p.team === t ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('');
    }
    fillTeams();
    document.getElementById('s_unit').onchange = fillTeams;
    document.getElementById('s_save').onclick = function () {
      var np = {
        name: document.getElementById('s_name').value.trim(),
        unit: document.getElementById('s_unit').value,
        team: document.getElementById('s_team').value,
        code: document.getElementById('s_code').value.trim()
      };
      var e = [];
      if (!np.name) e.push('Type your name.');
      if (!np.unit) e.push('Choose your unit.');
      if (!np.team) e.push('Choose your team.');
      if (!np.code) e.push('Type the access code.');
      if (e.length) { document.getElementById('s_err').innerHTML = e.map(function (x) { return '<div>' + esc(x) + '</div>'; }).join(''); return; }
      put(K.profile, np);
      refreshLists(true);
      go('home');
    };
  }

  function viewHome() {
    var p = profile();
    if (!p) return go('setup');
    var unit = UNITS.filter(function (u) { return u.unit === p.unit; })[0] || UNITS[0];
    var mine = unit.forms;
    var others = Object.keys(FORMS).filter(function (k) { return mine.indexOf(k) < 0; });
    var q = queue();
    var todays = q.filter(function (s) { return s.date === U.todayISO(); });
    var lastSync = get(K.last, null);
    var drafts = mine.filter(function (k) { return get(K.draft + k, null); });

    h(topbar('R&D daily report') +
      '<main class="pad">' +
      '<div class="who">' + esc(p.name) + ' · <b>' + esc(p.team) + '</b> · ' + esc(p.unit) + '</div>' +
      mine.map(function (k) {
        return '<button class="btn primary big tile" data-form="' + k + '">' +
          (drafts.indexOf(k) >= 0 ? 'Continue: ' : 'New: ') + esc(FORMS[k].title) + '</button>';
      }).join('') +
      '<div class="today">' + (todays.length ? 'Today: ' + todays.length + ' report' + (todays.length > 1 ? 's' : '') + ' saved' : 'No report saved today yet') + '</div>' +
      '<div class="row2">' +
      '<button class="btn" data-go="history">My reports</button>' +
      '<button class="btn" id="b_sync">Upload now</button>' +
      '</div>' +
      '<details class="more"><summary>Other forms</summary>' +
      others.map(function (k) { return '<button class="btn wide" data-form="' + k + '">' + esc(FORMS[k].title) + '</button>'; }).join('') +
      '</details>' +
      '<details class="more"><summary>Settings</summary>' +
      '<button class="btn wide" data-go="setup">Change name / team / code</button>' +
      '<button class="btn wide" id="b_lists">Refresh dropdown lists</button>' +
      '<p class="small">Lists updated: ' + (get(K.lists, null) && get(K.lists, null).updatedAt ? esc(U.fmtDateTime(Date.parse(get(K.lists, null).updatedAt))) : 'never (using built-in lists)') +
      '<br>Last upload: ' + (lastSync ? esc(U.fmtDateTime(lastSync)) : 'never') +
      '<br>App version ' + esc(S.APP_VERSION || '') + (apiReady() ? '' : '<br><b class="warn">Upload address not set in config.js</b>') + '</p>' +
      '</details>' +
      '</main>');
    document.getElementById('b_sync').onclick = function () { sync(true); };
    document.getElementById('b_lists').onclick = function () { refreshLists(false); };
  }

  /* ---------- form */
  var cur = null; // {key, draft:{h:{}, items:[]}, ack:false}

  function resolveDef(f, ctx) {
    var p = profile() || {};
    var d = f.def;
    if (typeof d === 'function') return d();
    if (d === 'profileTeam') return p.team || '';
    if (d === 'profileName') return p.name || '';
    if (d === 'headerDate') return ctx && ctx.h ? ctx.h.date : '';
    return d === undefined ? '' : d;
  }

  function newItem(form, prev, hd) {
    var it = {};
    form.item.fields.forEach(function (f) {
      if (f.t === 'gps') return;
      it[f.k] = (prev && f.carry && prev[f.k] !== undefined) ? prev[f.k] : resolveDef(f, { h: hd });
    });
    return it;
  }

  function newDraft(key) {
    var form = FORMS[key], mem = (get(K.mem, {})[key]) || {};
    var hd = {};
    form.header.concat(form.extra ? form.extra.fields : []).forEach(function (f) {
      hd[f.k] = (f.remember && mem[f.k]) ? mem[f.k] : resolveDef(f, {});
    });
    hd._prevDate = hd.date;
    var items = [];
    var n0 = Math.max(form.item.min, 1);
    for (var i = 0; i < n0; i++) items.push(newItem(form, null, hd));
    return { h: hd, items: items };
  }

  function openForm(key) {
    var d = get(K.draft + key, null);
    cur = { key: key, draft: d || newDraft(key), ack: false };
    renderForm();
  }

  function saveDraft() { if (cur) put(K.draft + cur.key, cur.draft); }

  function optList(f, L) {
    var s = f.src;
    if (!s) return [];
    if (typeof s === 'function') return s(L) || [];
    if (Array.isArray(s)) return s;
    return L[s] || [];
  }

  function field(label, control, hint, cls) {
    return '<label class="fld ' + (cls || '') + '"><span class="lbl">' + label + '</span>' + control +
      (hint ? '<span class="hint">' + esc(hint) + '</span>' : '') + '</label>';
  }

  function control(f, val, path, L) {
    var id = 'f_' + path.replace(/\W/g, '_');
    var attrs = ' id="' + id + '" data-path="' + path + '"';
    var v = val === undefined || val === null ? '' : val;
    var lbl = esc(f.label) + (f.req ? ' <i>*</i>' : '');
    if (f.t === 'gps') {
      return '<div class="fld"><button type="button" class="btn gps" data-gps="' + path + '">&#128205; ' + esc(f.label) + '</button>' +
        '<span class="hint" id="gpsmsg_' + path.replace(/\W/g, '_') + '"></span></div>';
    }
    if (f.t === 'select') {
      var opts = optList(f, L).slice();
      if (v && opts.indexOf(v) < 0) opts.unshift(v);
      return field(lbl, '<select' + attrs + '><option value="">Choose…</option>' +
        opts.map(function (o) { return '<option' + (o === v ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select>', f.hint);
    }
    if (f.t === 'combo') {
      var listId = 'dl_' + (typeof f.src === 'string' ? f.src : f.k + '_' + cur.key);
      return field(lbl, '<input' + attrs + ' list="' + listId + '" value="' + esc(v) + '" autocomplete="off">', f.hint);
    }
    if (f.t === 'date') return field(lbl, '<input type="date"' + attrs + ' value="' + esc(v) + '">', f.hint);
    if (f.t === 'number') return field(lbl, '<input type="text" inputmode="decimal"' + attrs + ' value="' + esc(v) + '">', f.hint);
    if (f.t === 'decimal') return field(lbl, '<input type="text" inputmode="decimal"' + attrs + ' value="' + esc(v) + '">', f.hint);
    return field(lbl, '<input type="text"' + attrs + ' value="' + esc(v) + '">', f.hint);
  }

  function datalists(form, L) {
    var seen = {}, out = '';
    form.header.concat(form.item.fields, form.extra ? form.extra.fields : []).forEach(function (f) {
      if (f.t !== 'combo') return;
      var id = 'dl_' + (typeof f.src === 'string' ? f.src : f.k + '_' + cur.key);
      if (seen[id]) return; seen[id] = 1;
      out += '<datalist id="' + id + '">' + optList(f, L).slice(0, 600).map(function (o) { return '<option value="' + esc(o) + '">'; }).join('') + '</datalist>';
    });
    return out;
  }

  function visible(f, hd, it) { return !f.show || f.show(hd, it); }

  function renderForm(keepScroll) {
    var form = FORMS[cur.key], L = lists(), d = cur.draft, y = window.scrollY;
    var html = topbar(form.title, 'home') + '<main class="pad"><form id="frm" novalidate>';
    html += '<section class="card">';
    form.header.forEach(function (f) { if (visible(f, d.h)) html += control(f, d.h[f.k], 'h.' + f.k, L); });
    html += '</section>';

    d.items.forEach(function (it, i) {
      html += '<section class="card item"><div class="ihead"><b>' + esc(form.item.label) + ' ' + (i + 1) + '</b>' +
        ((d.items.length > form.item.min) ? '<button type="button" class="link" data-rm="' + i + '">Remove</button>' : '') + '</div>';
      form.item.fields.forEach(function (f) { if (visible(f, d.h, it)) html += control(f, it[f.k], 'i.' + i + '.' + f.k, L); });
      html += '</section>';
    });
    html += '<button type="button" class="btn wide add" id="b_add">+ ' + esc(form.item.addLabel) + '</button>';

    if (form.extra) {
      html += '<section class="card"><div class="ihead"><b>' + esc(form.extra.label) + '</b></div>';
      form.extra.fields.forEach(function (f) { if (visible(f, d.h)) html += control(f, d.h[f.k], 'h.' + f.k, L); });
      html += '</section>';
    }
    html += '<div id="errs" class="errs"></div>';
    html += '<button type="button" class="btn primary big" id="b_save">Save report</button>';
    html += '<button type="button" class="btn wide quiet" id="b_clear">Clear this form</button>';
    html += '</form></main>' + datalists(form, L);
    $app.innerHTML = html;
    if (keepScroll) window.scrollTo(0, y); else window.scrollTo(0, 0);
    bindForm();
  }

  function setPath(path, val) {
    var p = path.split('.'), d = cur.draft;
    if (p[0] === 'h') d.h[p[1]] = val;
    else d.items[Number(p[1])][p[2]] = val;
  }
  function getField(path) {
    var p = path.split('.'), form = FORMS[cur.key];
    var pool = p[0] === 'h' ? form.header.concat(form.extra ? form.extra.fields : []) : form.item.fields;
    var k = p[0] === 'h' ? p[1] : p[2];
    return pool.filter(function (f) { return f.k === k; })[0];
  }

  function bindForm() {
    var frm = document.getElementById('frm');
    frm.addEventListener('input', function (e) {
      var path = e.target.getAttribute('data-path');
      if (!path) return;
      setPath(path, e.target.value);
      e.target.classList.remove('bad');
      saveDraft();
    });
    frm.addEventListener('change', function (e) {
      var path = e.target.getAttribute('data-path');
      if (!path) return;
      var f = getField(path);
      var val = e.target.value;
      if (f && f.upper && val) { val = val.toUpperCase(); e.target.value = val; }
      if (path === 'h.date') {
        // item dates that followed the report date move with it
        var old = cur.draft.h._prevDate || '';
        FORMS[cur.key].item.fields.forEach(function (fi) {
          if (fi.def !== 'headerDate') return;
          cur.draft.items.forEach(function (it) { if (!it[fi.k] || it[fi.k] === old) it[fi.k] = val; });
        });
      }
      setPath(path, val);
      if (path === 'h.date') cur.draft.h._prevDate = val;
      if (f && f.onPick === 'batchSpecies') {
        var i = Number(path.split('.')[1]);
        var b = lists().batches.filter(function (x) { return U.key(x.id) === U.key(val); })[0];
        if (b && b.species) cur.draft.items[i].species = b.species.replace(/\s+/g, ' ');
        if (b && b.location && !cur.draft.h.community) cur.draft.h.community = b.location;
      }
      saveDraft();
      // a header choice can show / hide other fields
      if (e.target.tagName === 'SELECT' || (f && f.onPick) || (f && f.k === 'mtCount') || path === 'h.date') renderForm(true);
    });
    document.getElementById('b_add').onclick = function () {
      var form = FORMS[cur.key], d = cur.draft;
      d.items.push(newItem(form, d.items[d.items.length - 1], d.h));
      saveDraft(); renderForm(true);
      var cards = document.querySelectorAll('.item');
      if (cards.length) cards[cards.length - 1].scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    Array.prototype.forEach.call(document.querySelectorAll('[data-rm]'), function (b) {
      b.onclick = function () {
        var i = Number(b.getAttribute('data-rm'));
        if (!window.confirm('Remove ' + FORMS[cur.key].item.label.toLowerCase() + ' ' + (i + 1) + '?')) return;
        cur.draft.items.splice(i, 1); saveDraft(); renderForm(true);
      };
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-gps]'), function (b) {
      b.onclick = function () { getGps(b.getAttribute('data-gps')); };
    });
    document.getElementById('b_clear').onclick = function () {
      if (!window.confirm('Clear everything typed in this form?')) return;
      del(K.draft + cur.key); cur.draft = newDraft(cur.key); renderForm();
    };
    document.getElementById('b_save').onclick = submitForm;
  }

  function getGps(path) {
    var i = Number(path.split('.')[1]), f = getField(path);
    var msg = document.getElementById('gpsmsg_' + path.replace(/\W/g, '_'));
    if (!navigator.geolocation) { msg.textContent = 'This phone cannot give a GPS position here. Type it in.'; return; }
    msg.textContent = 'Getting position… stay still, under open sky if you can.';
    navigator.geolocation.getCurrentPosition(function (pos) {
      var c = pos.coords, it = cur.draft.items[i];
      it[f.lat] = Math.abs(c.latitude).toFixed(5);
      it[f.lon] = Math.abs(c.longitude).toFixed(5);
      if (c.altitude !== null && c.altitude !== undefined) it[f.alt] = String(Math.round(c.altitude));
      saveDraft(); renderForm(true);
      var m2 = document.getElementById('gpsmsg_' + path.replace(/\W/g, '_'));
      if (m2) m2.textContent = 'Position taken (accuracy about ' + Math.round(c.accuracy) + ' m)' +
        (c.altitude === null || c.altitude === undefined ? '. Elevation not given by phone, type it from the GPS unit.' : '.');
    }, function (err) {
      msg.textContent = 'Could not get position (' + (err.code === 1 ? 'location permission is off' : 'no GPS fix yet') + '). Try again or type it in.';
    }, { enableHighAccuracy: true, timeout: 60000, maximumAge: 0 });
  }

  function validate(form, d, L) {
    var errs = [], bad = [];
    function check(f, v, path, where) {
      if (f.t === 'gps') return;
      var empty = v === '' || v === undefined || v === null;
      if (f.req && empty) { errs.push(where + f.label + ' is missing.'); bad.push(path); return; }
      if (empty) return;
      if (f.t === 'number' || f.t === 'decimal') {
        var x = U.num(v);
        if (x === '') { errs.push(where + f.label + ' must be a number.'); bad.push(path); return; }
        if (f.min !== undefined && x < f.min) { errs.push(where + f.label + ' cannot be below ' + f.min + '.'); bad.push(path); }
        if (f.int && Math.round(x) !== x) { errs.push(where + f.label + ' must be a whole number.'); bad.push(path); }
      }
      if (f.t === 'date' && f.k === 'date' && v > U.todayISO()) { errs.push(where + 'the date is in the future.'); bad.push(path); }
    }
    form.header.concat(form.extra ? form.extra.fields : []).forEach(function (f) { if (visible(f, d.h)) check(f, d.h[f.k], 'h.' + f.k, ''); });
    if (d.items.length < form.item.min) errs.push('Add at least ' + form.item.min + ' ' + form.item.label.toLowerCase() + '.');
    d.items.forEach(function (it, i) {
      form.item.fields.forEach(function (f) { if (visible(f, d.h, it)) check(f, it[f.k], 'i.' + i + '.' + f.k, form.item.label + ' ' + (i + 1) + ': '); });
    });
    if (form.validate) errs = errs.concat(form.validate(d.h, d.items, L));
    return { errs: errs, bad: bad };
  }

  function cleanItems(form, d) {
    // drop fields hidden by the current choices, and fully empty optional items
    return d.items.map(function (it) {
      var o = {};
      form.item.fields.forEach(function (f) {
        if (f.t === 'gps') return;
        var v = visible(f, d.h, it) ? it[f.k] : '';
        if (typeof v === 'string') v = v.trim();
        if (f.upper && v) v = v.toUpperCase();
        o[f.k] = v === undefined ? '' : v;
      });
      return o;
    });
  }
  function cleanHeader(form, d) {
    var o = {};
    form.header.concat(form.extra ? form.extra.fields : []).forEach(function (f) {
      var v = visible(f, d.h) ? d.h[f.k] : '';
      if (typeof v === 'string') v = v.trim();
      o[f.k] = v === undefined ? '' : v;
    });
    return o;
  }

  function makeId(team, dateISO) {
    var now = new Date();
    var code = String(team || 'X').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 10);
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', r = '';
    for (var i = 0; i < 3; i++) r += chars.charAt(Math.floor(Math.random() * chars.length));
    return code + '-' + dateISO.slice(2).replace(/-/g, '') + '-' + U.pad(now.getHours()) + U.pad(now.getMinutes()) + '-' + r;
  }

  function submitForm() {
    var form = FORMS[cur.key], L = lists(), d = cur.draft;
    Array.prototype.forEach.call(document.querySelectorAll('.bad'), function (el) { el.classList.remove('bad'); });
    var v = validate(form, d, L);
    var box = document.getElementById('errs');
    if (v.errs.length) {
      box.innerHTML = '<b>Please fix:</b>' + v.errs.map(function (x) { return '<div>' + esc(x) + '</div>'; }).join('');
      v.bad.forEach(function (p) { var el = document.querySelector('[data-path="' + p + '"]'); if (el) el.classList.add('bad'); });
      box.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    var hd = cleanHeader(form, d), items = cleanItems(form, d);
    var warn = form.warnings ? form.warnings(hd, items, L) : [];
    if (warn.length && !cur.ack) {
      cur.ack = true;
      box.innerHTML = '<b>Check before saving:</b>' + warn.map(function (x) { return '<div>' + esc(x) + '</div>'; }).join('') +
        '<div>Press <b>Save report</b> again to save anyway.</div>';
      box.className = 'errs warnbox';
      box.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    var p = profile();
    var id = makeId(hd.team || p.team, hd.date || U.todayISO());
    var ctx = { footer: '\nReported by: ' + p.name + '\nRef: ' + id };
    var sub = {
      id: id,
      form: cur.key,
      unit: form.unit,
      team: hd.team || p.team,
      leader: p.name,
      date: hd.date,
      savedAt: Date.now(),
      summary: form.summary(hd, items),
      wa: form.whatsapp(hd, items, ctx),
      writes: form.writes(hd, items),
      status: 'pending'
    };
    var q = queue(); q.push(sub);
    if (!saveQueue(q)) return;

    // remember header choices for next time
    var mem = get(K.mem, {}); mem[cur.key] = mem[cur.key] || {};
    form.header.forEach(function (f) { if (f.remember && hd[f.k]) mem[cur.key][f.k] = hd[f.k]; });
    put(K.mem, mem);
    del(K.draft + cur.key);
    cur = null;
    go('done', id);
    sync(false);
  }

  /* ---------- after saving */
  function viewDone(id) {
    var s = queue().filter(function (x) { return x.id === id; })[0];
    if (!s) return go('home');
    var st = statusText(s);
    h(topbar('Report saved', 'home') +
      '<main class="pad">' +
      '<div class="ok">&#10003; Saved on this phone</div>' +
      '<div class="status ' + s.status + '" id="st">' + st + '</div>' +
      '<p class="lead">Now send the backup copy to your unit head\'s WhatsApp:</p>' +
      '<button class="btn wa big" data-wa="' + esc(id) + '">Share on WhatsApp</button>' +
      '<div class="row2"><button class="btn" data-share="' + esc(id) + '">Share another way</button>' +
      '<button class="btn" data-copy="' + esc(id) + '">Copy message</button></div>' +
      '<pre class="msg">' + esc(s.wa) + '</pre>' +
      '<button class="btn primary wide" data-form="' + s.form + '">New ' + esc(FORMS[s.form].title.toLowerCase()) + '</button>' +
      '<button class="btn wide" data-go="home">Home</button>' +
      '</main>');
  }

  function statusText(s) {
    if (s.status === 'sent') return '&#10003; Uploaded to the MIS' + (s.rows ? ' (' + esc(s.rows) + ')' : '');
    if (s.status === 'error') return '&#9888; Upload problem: ' + esc(s.error || '') + '. It will be tried again; tell your unit head if this stays.';
    if (!navigator.onLine) return 'No signal: it will upload by itself when the phone has signal and this app is open.';
    return 'Uploading…';
  }

  function viewHistory() {
    var q = queue().slice().sort(function (a, b) { return b.savedAt - a.savedAt; });
    var html = topbar('My reports', 'home') + '<main class="pad">';
    var pend = q.filter(function (s) { return s.status !== 'sent'; }).length;
    html += '<button class="btn primary wide" id="b_sync2">' + (pend ? 'Upload ' + pend + ' waiting report' + (pend > 1 ? 's' : '') + ' now' : 'Everything is uploaded') + '</button>';
    if (!q.length) html += '<p class="lead">No reports on this phone yet.</p>';
    q.forEach(function (s) {
      html += '<div class="card hist ' + s.status + '">' +
        '<div class="hrow"><b>' + esc(U.fmtDate(s.date)) + '</b> · ' + esc(FORMS[s.form] ? FORMS[s.form].title : s.form) + '</div>' +
        '<div class="small">' + esc(s.summary) + '</div>' +
        '<div class="small">Ref ' + esc(s.id) + ' · saved ' + esc(U.fmtDateTime(s.savedAt)) + '</div>' +
        '<div class="status ' + s.status + '">' + statusText(s) + '</div>' +
        '<div class="row2"><button class="btn wa" data-wa="' + esc(s.id) + '">WhatsApp</button>' +
        (s.status !== 'sent' ? '<button class="btn quiet" data-delete="' + esc(s.id) + '">Delete</button>' : '<button class="btn" data-copy="' + esc(s.id) + '">Copy</button>') +
        '</div></div>';
    });
    html += '</main>';
    h(html);
    document.getElementById('b_sync2').onclick = function () { sync(true); };
  }

  /* ------------------------------------------------------------ sharing */
  function waText(id) { var s = queue().filter(function (x) { return x.id === id; })[0]; return s ? s.wa : ''; }
  function shareWhatsApp(id) {
    var t = encodeURIComponent(waText(id));
    // whatsapp:// opens the installed app directly and works with no signal
    // (WhatsApp sends the message once the phone is back online).
    var opened = false;
    var timer = setTimeout(function () {
      if (!opened && document.visibilityState === 'visible') openUrl('https://wa.me/?text=' + t);
    }, 1800);
    document.addEventListener('visibilitychange', function onv() {
      if (document.visibilityState === 'hidden') { opened = true; clearTimeout(timer); document.removeEventListener('visibilitychange', onv); }
    });
    openUrl('whatsapp://send?text=' + t);
  }
  function openUrl(u) { (window.RD_OPEN || function (x) { window.location.href = x; })(u); }
  function shareOther(id) {
    var t = waText(id);
    if (navigator.share) navigator.share({ text: t }).catch(function () { /* cancelled */ });
    else copyText(t);
  }
  function copyText(t) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(function () { toast('Message copied. Paste it in WhatsApp.'); }, function () { fallbackCopy(t); });
    } else fallbackCopy(t);
  }
  function fallbackCopy(t) {
    var ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('Message copied. Paste it in WhatsApp.'); } catch (e) { toast('Could not copy. Use Share instead.'); }
    document.body.removeChild(ta);
  }

  /* ------------------------------------------------------------ network */
  var syncing = false;

  function fetchT(url, opts, ms) {
    var ctl = window.AbortController ? new AbortController() : null;
    if (ctl) opts.signal = ctl.signal;
    var t = setTimeout(function () { if (ctl) ctl.abort(); }, ms);
    return fetch(url, opts).then(function (r) { clearTimeout(t); return r; }, function (e) { clearTimeout(t); throw e; });
  }

  function sync(manual) {
    if (syncing) return Promise.resolve();
    var p = profile();
    if (!p) return Promise.resolve();
    if (!apiReady()) { if (manual) toast('Upload address is not set yet. Tell your unit head.'); return Promise.resolve(); }
    var q = queue();
    var todo = q.filter(function (s) { return s.status === 'pending' || (s.status === 'error' && (manual || (Date.now() - (s.triedAt || 0)) > 30 * 60000)); });
    if (!todo.length) { if (manual) toast('Nothing waiting. All reports are uploaded.'); return Promise.resolve(); }
    if (!navigator.onLine) { if (manual) toast('No signal now. Reports stay saved and will upload later.'); return Promise.resolve(); }
    syncing = true;
    if (manual) toast('Uploading ' + todo.length + ' report(s)…', 8000);
    var batch = todo.slice(0, 8);
    var body = JSON.stringify({
      code: p.code,
      submissions: batch.map(function (s) {
        return { id: s.id, unit: s.unit, team: s.team, leader: s.leader, date: s.date, savedAt: s.savedAt, summary: s.summary, writes: s.writes };
      })
    });
    return fetchT(S.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: body, redirect: 'follow' }, 60000)
      .then(function (r) { return r.json(); })
      .then(function (res) {
        var q2 = queue();
        if (!res.ok) {
          toast('Upload refused: ' + (res.error || 'unknown') + '. Check the access code in Settings.', 8000);
          return;
        }
        var byId = {};
        (res.results || []).forEach(function (x) { byId[x.id] = x; });
        var nOk = 0, nErr = 0;
        q2.forEach(function (s) {
          var x = byId[s.id];
          if (!x) return;
          if (x.ok) { s.status = 'sent'; s.sentAt = Date.now(); s.rows = x.duplicate ? 'already in the MIS' : x.rows; delete s.error; nOk++; }
          else { s.status = 'error'; s.error = x.error; s.triedAt = Date.now(); nErr++; }
        });
        saveQueue(q2);
        put(K.last, Date.now());
        if (manual || nErr) toast(nOk + ' uploaded' + (nErr ? ', ' + nErr + ' with a problem' : '') + '.');
      })
      .catch(function () {
        if (manual) toast('Could not reach the MIS (weak signal). Reports stay saved; try again later.', 6000);
      })
      .then(function () {
        syncing = false;
        refreshCurrentView();
        // more than one batch waiting: carry on
        if (queue().filter(function (s) { return s.status === 'pending'; }).length && navigator.onLine && batch.length === 8) setTimeout(function () { sync(false); }, 500);
      });
  }

  function refreshLists(quiet) {
    var p = profile();
    if (!p || !apiReady()) { if (!quiet) toast('Upload address is not set yet.'); return; }
    if (!navigator.onLine) { if (!quiet) toast('No signal. Using the lists already on the phone.'); return; }
    if (!quiet) toast('Getting latest lists…', 8000);
    fetchT(S.API_URL + '?action=config&code=' + encodeURIComponent(p.code), { method: 'GET', redirect: 'follow' }, 60000)
      .then(function (r) { return r.json(); })
      .then(function (c) {
        if (!c.ok) { toast('Lists refused: ' + (c.error || '') + '. Check the access code.', 8000); return; }
        put(K.lists, c);
        if (!quiet) toast('Lists updated.');
        refreshCurrentView();
      })
      .catch(function () { if (!quiet) toast('Could not get lists (weak signal). Try again later.'); });
  }

  /* ------------------------------------------------------------ routing */
  var route = { name: 'home', arg: null };
  function go(name, arg) {
    route = { name: name, arg: arg };
    if (name === 'setup') return viewSetup();
    if (name === 'form') return openForm(arg);
    if (name === 'done') return viewDone(arg);
    if (name === 'history') return viewHistory();
    return viewHome();
  }
  function refreshCurrentView() {
    // never re-render a form being filled (it would move the cursor)
    if (route.name === 'form') {
      var bar = document.querySelector('.bar .net');
      if (bar) { bar.className = 'net ' + (navigator.onLine ? 'on' : 'off'); bar.textContent = navigator.onLine ? 'Online' : 'No signal'; }
      return;
    }
    if (route.name === 'setup') return;
    go(route.name, route.arg);
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-go],[data-form],[data-wa],[data-share],[data-copy],[data-delete]') : null;
    if (!t) return;
    if (t.hasAttribute('data-go')) { e.preventDefault(); go(t.getAttribute('data-go')); }
    else if (t.hasAttribute('data-form')) { e.preventDefault(); go('form', t.getAttribute('data-form')); }
    else if (t.hasAttribute('data-wa')) { e.preventDefault(); shareWhatsApp(t.getAttribute('data-wa')); }
    else if (t.hasAttribute('data-share')) { e.preventDefault(); shareOther(t.getAttribute('data-share')); }
    else if (t.hasAttribute('data-copy')) { e.preventDefault(); copyText(waText(t.getAttribute('data-copy'))); }
    else if (t.hasAttribute('data-delete')) {
      e.preventDefault();
      var id = t.getAttribute('data-delete');
      if (!window.confirm('Delete this report from the phone? It has NOT been uploaded yet.')) return;
      saveQueue(queue().filter(function (s) { return s.id !== id; }));
      viewHistory();
    }
  });

  window.addEventListener('online', function () { refreshCurrentView(); sync(false); refreshLists(true); });
  window.addEventListener('offline', refreshCurrentView);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') sync(false); });
  setInterval(function () { sync(false); }, 2 * 60000);

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(function () { /* app still works online */ });
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});

  // expose for testing
  window.RDAPP = { sync: sync, go: go, queue: queue, refreshLists: refreshLists };

  go(profile() ? 'home' : 'setup');
  setTimeout(function () { sync(false); }, 1500);
})();
