/* R&D Field Form – form definitions.
 * Each form lists its header fields (asked once per day), its item fields
 * (repeated: one per plot, tree, batch, sample...), how the answers become
 * rows in the MIS sheets, and the WhatsApp message built from them.
 * Row keys are the column headers in row 4 of the MIS sheet.
 */
(function () {
  'use strict';

  var U = window.RDU; // helpers from app.js

  var DEFAULT_LISTS = {
    project: 'Buffalo',
    chiefdoms: ['Fakunya', 'Wonde', 'Sowa', 'Barri', 'Langurama', 'Futa', 'Yoni', 'Korie'],
    teams: {
      PSP: ['PSP_FAK 1', 'PSP_WON 2', 'PSP_WON 3', 'PSP_FAK 4'],
      Biodiversity: ['BIO_FAK'],
      Trials: ['Trial_FAK', 'Trial_WON'],
      Soil: ['Soil_1', 'Soil_2'],
      SeedCollection: ['Seed_C_FAK', 'Seed_C_WON', 'Seed_C_VAB'],
      SeedProcessing: ['Seed_P_FAK']
    },
    activities: {
      PSP: ['PSP establishment', 'PSP remeasurement', 'PSP health check', 'Data upload', 'Data QC', 'Data correction'],
      Biodiversity: ['Point-count survey', 'Camera deployment', 'Camera retrieval', 'Acoustic deployment', 'Acoustic retrieval', 'Data download'],
      Trials: ['Site preparation', 'Trial establishment', 'Maintenance Slashing', 'Spraying', 'Marking', 'Pitting',
        'Fertilizer application', 'Planting Trials', 'Planting buffers', 'Ring weeding', 'Mulching', 'Blanking',
        'Data Collection', 'Sowing Seeds'],
      Soil: ['Soil sample collection', 'Sample submission', 'Laboratory analysis']
    },
    activityStatus: ['Planned', 'In Progress', 'Completed', 'Delayed', 'Cancelled'],
    trialActivityTypes: ['New Establishment', 'Maintenance', 'Nursery'],
    bioMethods: ['Point Count', 'Camera Trap', 'Acoustic'],
    soilStatus: ['Pending Submission', 'Submitted', 'Analysed', 'Results Received'],
    species: ['Khaya senegalensis', 'Terminalia ivorensis', 'Pterocarpus erinaceus', 'Nauclea diderrichii',
      'Milicia excelsa', 'Ricinodendron heudelotii', 'Cleistopholis patens', 'Maesopsis eminii'],
    batches: [], pspIds: [], bioPoints: [], trialNames: [], compartments: [], seedLocations: [],
    labs: [], storageLocations: ['Seed store'], processingMethods: [], processingStatus: ['Processed']
  };

  var YESNO = ['Yes', 'No'];
  var lines = U.lines, fd = U.fmtDate, n = U.num, has = U.has;

  function teamsOf(key) { return function (L) { return L.teams[key] || []; }; }
  function today() { return U.todayISO(); }

  var FORMS = {

    /* ---------------------------------------------------------------- */
    psp: {
      title: 'PSP daily report',
      unit: 'PSP',
      teamKey: 'PSP',
      header: [
        { k: 'date', label: 'Date', t: 'date', req: true, def: today },
        { k: 'team', label: 'Inventory team', t: 'select', src: teamsOf('PSP'), req: true, def: 'profileTeam' },
        { k: 'chiefdom', label: 'Chiefdom', t: 'select', src: 'chiefdoms', req: true, remember: true },
        { k: 'activity', label: 'Activity', t: 'select', src: function (L) { return L.activities.PSP; }, req: true, remember: true },
        { k: 'compartment', label: 'Compartment(s)', t: 'combo', src: 'compartments', remember: true },
        { k: 'location', label: 'Location', t: 'text', remember: true },
        { k: 'uploaded', label: 'Field data uploaded from device?', t: 'select', src: YESNO, def: 'No' }
      ],
      item: {
        label: 'PSP plot', addLabel: 'Add another plot', min: 1,
        fields: [
          { k: 'psp', label: 'PSP code', t: 'combo', src: 'pspIds', req: true, upper: true },
          { k: 'status', label: 'Plot status', t: 'select', src: 'activityStatus', req: true, def: 'Completed', carry: true },
          { k: 'remarks', label: 'Remarks', t: 'text' }
        ]
      },
      writes: function (h, items) {
        return [{
          sheet: 'PSP Monitoring',
          rows: items.map(function (it) {
            return {
              'Date (D/M/Y)': h.date, 'Chiefdom': h.chiefdom, 'PSP ID': it.psp, 'Team': h.team,
              'Activity': h.activity, 'PSP Status': it.status, 'Field Days': 1,
              'Data Uploaded?': h.uploaded, 'Remarks': it.remarks, 'Compartment': h.compartment, 'Location': h.location
            };
          })
        }];
      },
      summary: function (h, items) {
        return h.activity + ': ' + items.length + ' plot(s) – ' + items.map(function (i) { return i.psp; }).join(', ');
      },
      whatsapp: function (h, items, ctx) {
        return lines([
          '*PSP Daily Report*',
          'Date: ' + fd(h.date),
          'Inventory Team: ' + h.team,
          'Activity: ' + h.activity,
          'Number of plots: ' + items.length,
          'PSP codes: ' + items.map(function (i) { return i.psp + (i.status && i.status !== 'Completed' ? ' (' + i.status + ')' : ''); }).join(', '),
          'Compartments: ' + (h.compartment || '-'),
          'Location: ' + (h.location || '-'),
          'Chiefdom: ' + h.chiefdom,
          has(items, 'remarks') ? 'Remarks: ' + items.filter(function (i) { return i.remarks; }).map(function (i) { return i.psp + ' – ' + i.remarks; }).join('; ') : null,
          ctx.footer
        ]);
      }
    },

    /* ---------------------------------------------------------------- */
    seedc: {
      title: 'Seed collection & scouting',
      unit: 'Seed Collection',
      teamKey: 'SeedCollection',
      header: [
        { k: 'date', label: 'Collection date', t: 'date', req: true, def: today },
        { k: 'team', label: 'Team', t: 'select', src: teamsOf('SeedCollection'), req: true, def: 'profileTeam' },
        { k: 'chiefdom', label: 'Chiefdom', t: 'select', src: 'chiefdoms', req: true, remember: true },
        { k: 'community', label: 'Community', t: 'combo', src: 'seedLocations', req: true }
      ],
      item: {
        label: 'Tree collected', addLabel: 'Add another tree', min: 0,
        fields: [
          { k: 'species', label: 'Name (species)', t: 'combo', src: 'species', req: true, carry: true },
          { k: 'batch', label: 'Code (Batch ID)', t: 'text', req: true, hint: 'e.g. JKM-Rh-033-1' },
          { k: 'dbh', label: 'DBH (cm)', t: 'number', min: 0 },
          { k: 'qty', label: 'Quantity (kg)', t: 'number', req: true, min: 0 },
          { k: 'gps', label: 'Get position from phone GPS', t: 'gps', lat: 'n', lon: 'w', alt: 'elev' },
          { k: 'n', label: 'N (latitude)', t: 'decimal', hint: 'e.g. 8.8634' },
          { k: 'w', label: 'W (longitude)', t: 'decimal', hint: 'e.g. 12.5254' },
          { k: 'elev', label: 'Elevation (m)', t: 'number' },
          { k: 'owner', label: 'Tree owner', t: 'text' },
          { k: 'proc', label: 'Processing required?', t: 'select', src: YESNO, def: 'Yes', carry: true },
          { k: 'remarks', label: 'Remarks', t: 'text' }
        ]
      },
      extra: {
        label: 'Mother tree scouting',
        fields: [
          { k: 'mtCount', label: 'Number of mother trees scouted today', t: 'number', min: 0, int: true, hint: 'Leave empty if the team did not scout today' },
          { k: 'mtSpecies', label: 'Species scouted', t: 'text', show: function (h) { return h.mtCount !== '' && h.mtCount !== undefined && Number(h.mtCount) > 0; } },
          { k: 'mtRemarks', label: 'Scouting remarks', t: 'text', show: function (h) { return h.mtCount !== '' && h.mtCount !== undefined; } }
        ]
      },
      validate: function (h, items) {
        var e = [];
        if (!items.length && (h.mtCount === '' || h.mtCount === undefined)) e.push('Add at least one tree collected, or the number of mother trees scouted.');
        items.forEach(function (it, i) {
          if (it.n !== '' && it.n !== undefined && (Math.abs(n(it.n)) < 6 || Math.abs(n(it.n)) > 11)) e.push('Tree ' + (i + 1) + ': N looks wrong (Sierra Leone is about 7 to 10).');
          if (it.w !== '' && it.w !== undefined && (Math.abs(n(it.w)) < 10 || Math.abs(n(it.w)) > 14)) e.push('Tree ' + (i + 1) + ': W looks wrong (Sierra Leone is about 10.5 to 13.5).');
        });
        return e;
      },
      writes: function (h, items) {
        var w = [];
        if (items.length) {
          w.push({
            sheet: 'Seed Collection',
            rows: items.map(function (it) {
              return {
                'Date (D/M/Y)': h.date, 'Chiefdom': h.chiefdom, 'Location': h.community, 'Team': h.team,
                'Batch ID': it.batch, 'Species': it.species,
                'Lat': U.coord(it.n, 2), 'Long': U.coord(it.w, 3),
                'Quantity Collected (kg)': n(it.qty), 'Processing Required?': it.proc, 'Owner': it.owner,
                'Remarks': it.remarks, 'DBH (cm)': n(it.dbh), 'Elevation (m)': n(it.elev)
              };
            })
          });
        }
        if (h.mtCount !== '' && h.mtCount !== undefined) {
          w.push({
            sheet: 'Mother Tree Scouting',
            rows: [{
              'Date (D/M/Y)': h.date, 'Chiefdom': h.chiefdom, 'Location': h.community, 'Team': h.team,
              'No. of Mother Trees Scouted': n(h.mtCount), 'Species Scouted': h.mtSpecies, 'Remarks': h.mtRemarks
            }]
          });
        }
        return w;
      },
      summary: function (h, items) {
        var kg = U.sum(items, 'qty');
        var s = items.length + ' tree(s), ' + U.round(kg) + ' kg at ' + h.community;
        if (h.mtCount !== '' && h.mtCount !== undefined) s += '; ' + h.mtCount + ' mother tree(s) scouted';
        return s;
      },
      whatsapp: function (h, items, ctx) {
        var out = [
          '*Seed collection and scouting Daily report*',
          'Team: ' + h.team,
          'Collection date: ' + fd(h.date),
          'Community: ' + h.community,
          'Chiefdom: ' + h.chiefdom
        ];
        items.forEach(function (it, i) {
          out.push('');
          if (items.length > 1) out.push('Tree ' + (i + 1));
          out.push('Name: ' + it.species);
          out.push('Code: ' + it.batch);
          out.push('DBH: ' + (it.dbh !== '' && it.dbh !== undefined ? it.dbh + ' cm' : '-'));
          out.push('Quantity: ' + it.qty + ' kg');
          out.push('N: ' + (it.n || '-'));
          out.push('W: ' + (it.w || '-'));
          out.push('Elevation: ' + (it.elev !== '' && it.elev !== undefined ? it.elev + ' m' : '-'));
          if (it.owner) out.push('Owner: ' + it.owner);
          if (it.remarks) out.push('Remarks: ' + it.remarks);
        });
        out.push('');
        if (items.length) out.push('Total collected: ' + U.round(U.sum(items, 'qty')) + ' kg');
        out.push('Mother tree scouting: ' + (h.mtCount !== '' && h.mtCount !== undefined ? h.mtCount + (h.mtSpecies ? ' (' + h.mtSpecies + ')' : '') : '-'));
        out.push(ctx.footer);
        return lines(out);
      }
    },

    /* ---------------------------------------------------------------- */
    seedp: {
      title: 'Seed processing',
      unit: 'Seed Processing',
      teamKey: 'SeedProcessing',
      header: [
        { k: 'date', label: 'Processing date', t: 'date', req: true, def: today },
        { k: 'team', label: 'Team', t: 'select', src: teamsOf('SeedProcessing'), req: true, def: 'profileTeam' },
        { k: 'staff', label: 'Staff responsible', t: 'text', req: true, def: 'profileName', remember: true },
        { k: 'community', label: 'Community', t: 'combo', src: 'seedLocations', req: true }
      ],
      item: {
        label: 'Batch processed', addLabel: 'Add another batch', min: 1,
        fields: [
          { k: 'batch', label: 'Batch number / code', t: 'combo', src: function (L) { return L.batches.map(function (b) { return b.id; }); }, req: true, onPick: 'batchSpecies' },
          { k: 'species', label: 'Species', t: 'combo', src: 'species', req: true },
          { k: 'qty', label: 'Quantity / weight processed (kg)', t: 'number', req: true, min: 0 },
          { k: 'acc', label: 'Quantity accepted (kg)', t: 'number', req: true, min: 0, hint: 'Rejected is worked out in the sheet' },
          { k: 'method', label: 'Processing method', t: 'combo', src: 'processingMethods', carry: true },
          { k: 'status', label: 'Processing status', t: 'combo', src: 'processingStatus', def: 'Processed', carry: true },
          { k: 'store', label: 'Storage location', t: 'combo', src: 'storageLocations', def: 'Seed store', carry: true },
          { k: 'sdate', label: 'Storage date', t: 'date', def: 'headerDate' },
          { k: 'remarks', label: 'Remarks', t: 'text' }
        ]
      },
      validate: function (h, items, L) {
        var e = [];
        items.forEach(function (it, i) {
          if (n(it.acc) > n(it.qty)) e.push('Batch ' + (i + 1) + ': accepted cannot be more than processed.');
        });
        return e;
      },
      warnings: function (h, items, L) {
        var known = {};
        (L.batches || []).forEach(function (b) { known[U.key(b.id)] = 1; });
        if (!L.batches || !L.batches.length) return [];
        return items.filter(function (it) { return it.batch && !known[U.key(it.batch)]; })
          .map(function (it) { return 'Batch ' + it.batch + ' is not in Seed Collection on this phone\'s list. Check the code (or refresh lists).'; });
      },
      writes: function (h, items) {
        return [{
          sheet: 'Seed Processing',
          rows: items.map(function (it) {
            return {
              'Processing Date (D/M/Y)': h.date, 'Batch ID': it.batch, 'Species': it.species,
              'Quantity Processed (kg)': n(it.qty), 'Quantity Accepted (kg)': n(it.acc),
              'Processing Method': it.method, 'Processing Status': it.status, 'Storage Location': it.store,
              'Storage Date': it.sdate, 'Staff Responsible': h.staff, 'Team': h.team, 'Remarks': it.remarks,
              'Community': h.community
            };
          })
        }];
      },
      summary: function (h, items) {
        return items.length + ' batch(es), ' + U.round(U.sum(items, 'qty')) + ' kg processed, ' + U.round(U.sum(items, 'acc')) + ' kg accepted';
      },
      whatsapp: function (h, items, ctx) {
        var out = [
          '*Seed Processing Daily Report*',
          'Processing date: ' + fd(h.date),
          'Team: ' + h.team,
          'Community: ' + h.community,
          'Staff: ' + h.staff,
          ''
        ];
        items.forEach(function (it, i) {
          out.push((i + 1) + '. ' + it.species);
          out.push('   Batch: ' + it.batch);
          out.push('   Weight processed: ' + it.qty + ' kg (accepted ' + it.acc + ' kg)');
          if (it.remarks) out.push('   Remarks: ' + it.remarks);
        });
        out.push('');
        out.push('Total weight for the day: ' + U.round(U.sum(items, 'qty')) + ' kg');
        out.push(ctx.footer);
        return lines(out);
      }
    },

    /* ---------------------------------------------------------------- */
    trial: {
      title: 'Research trial daily report',
      unit: 'Trials',
      teamKey: 'Trials',
      header: [
        { k: 'date', label: 'Date', t: 'date', req: true, def: today },
        { k: 'team', label: 'Team', t: 'select', src: teamsOf('Trials'), req: true, def: 'profileTeam' },
        { k: 'chiefdom', label: 'Chiefdom', t: 'select', src: 'chiefdoms', req: true, remember: true },
        { k: 'location', label: 'Location', t: 'text', remember: true },
        { k: 'person', label: 'Responsible person', t: 'text', req: true, def: 'profileName', remember: true }
      ],
      item: {
        label: 'Activity', addLabel: 'Add another activity', min: 1,
        fields: [
          { k: 'activity', label: 'Activity', t: 'select', src: function (L) { return L.activities.Trials; }, req: true },
          { k: 'type', label: 'Activity type', t: 'select', src: 'trialActivityTypes', req: true, carry: true },
          { k: 'trial', label: 'Trial name', t: 'combo', src: 'trialNames', req: true, carry: true },
          { k: 'compartment', label: 'Compartment', t: 'combo', src: 'compartments', req: true, carry: true, upper: true },
          { k: 'area', label: 'Output: area worked / enumerated (ha)', t: 'number', min: 0 },
          { k: 'plots', label: 'No. of plots', t: 'number', min: 0, int: true },
          { k: 'labour', label: 'Labour (number of workers)', t: 'number', min: 0, int: true, carry: true },
          { k: 'status', label: 'Status of this work', t: 'select', src: 'activityStatus', def: 'In Progress' },
          { k: 'issues', label: 'Issues (leave empty if none)', t: 'text' }
        ]
      },
      writes: function (h, items) {
        return [{
          sheet: 'Trials & Research',
          rows: items.map(function (it) {
            var row = {
              'Date (D/M/Y)': h.date, 'Chiefdom': h.chiefdom, 'Team': h.team, 'Compartment': it.compartment,
              'Trial Name': it.trial, 'Area (ha)': n(it.area), 'Activity': it.activity, 'Activity Type': it.type,
              'Issues': it.issues, 'Responsible Person': h.person, 'Labour': n(it.labour),
              'No. of Plots': n(it.plots), 'Location': h.location
            };
            var col = (it.activity === 'Data Collection' || it.type === 'Nursery') ? 'Data Collection Status'
              : (it.type === 'New Establishment' ? 'Establishment Status' : 'Maintenance Status');
            row[col] = it.status;
            return row;
          })
        }];
      },
      summary: function (h, items) {
        return items.map(function (i) { return i.activity + ' (' + i.trial + ')'; }).join(', ') + '; ' + U.round(U.sum(items, 'area')) + ' ha';
      },
      whatsapp: function (h, items, ctx) {
        var out = [
          '*RESEARCH TRIAL*',
          '*Daily Activities Report*',
          'Date: ' + fd(h.date),
          'Location: ' + (h.location || h.chiefdom),
          'Team: ' + h.team,
          'Activities:'
        ];
        items.forEach(function (it, i) {
          var bits = [];
          if (it.area !== '' && it.area !== undefined) bits.push(it.area + ' ha');
          if (it.plots !== '' && it.plots !== undefined) bits.push(it.plots + ' plots');
          if (it.labour !== '' && it.labour !== undefined) bits.push(it.labour + ' labour');
          out.push((i + 1) + '. ' + it.activity + ' – ' + it.trial + (bits.length ? ' (' + bits.join(', ') + ')' : '') + (it.issues ? ' Issue: ' + it.issues : ''));
        });
        out.push('Output: Area Enumerated: ' + U.round(U.sum(items, 'area')) + ' ha');
        out.push('Labour: ' + U.sum(items, 'labour'));
        out.push('Compartment: ' + U.uniq(items.map(function (i) { return i.compartment; })).join(', '));
        out.push(ctx.footer);
        return lines(out);
      }
    },

    /* ---------------------------------------------------------------- */
    soil: {
      title: 'Soil sampling daily report',
      unit: 'Soil',
      teamKey: 'Soil',
      header: [
        { k: 'date', label: 'Date', t: 'date', req: true, def: today },
        { k: 'team', label: 'Team', t: 'select', src: teamsOf('Soil'), req: true, def: 'profileTeam' },
        { k: 'chiefdom', label: 'Chiefdom', t: 'select', src: 'chiefdoms', req: true, remember: true },
        { k: 'lab', label: 'Laboratory (if known)', t: 'combo', src: 'labs', remember: true },
        { k: 'astatus', label: 'Analysis status', t: 'select', src: 'soilStatus', def: 'Pending Submission' }
      ],
      item: {
        label: 'Sample', addLabel: 'Add another sample', min: 1,
        fields: [
          { k: 'plot', label: 'PSP / plot ID', t: 'combo', src: 'pspIds', req: true, carry: true, upper: true },
          { k: 'sample', label: 'Sample ID', t: 'text', req: true },
          { k: 'soc', label: 'SOC sample?', t: 'select', src: YESNO, req: true, def: 'Yes', carry: true },
          { k: 'bd', label: 'Bulk density sample?', t: 'select', src: YESNO, req: true, def: 'No', carry: true },
          { k: 'count', label: 'Number of samples', t: 'number', min: 1, int: true, def: '1', carry: true },
          { k: 'weight', label: 'Sample weight (g)', t: 'number', min: 0 },
          { k: 'remarks', label: 'Remarks', t: 'text' }
        ]
      },
      writes: function (h, items) {
        return [{
          sheet: 'Soil Sampling',
          rows: items.map(function (it) {
            return {
              'Date': h.date, 'Chiefdom': h.chiefdom, 'Team': h.team, 'PSP/Plot ID': it.plot, 'Sample ID': it.sample,
              'SOC Sample?': it.soc, 'BD Sample?': it.bd, 'Number of Samples': n(it.count),
              'Sample Weight (g)': n(it.weight), 'Laboratory': h.lab, 'Analysis Status': h.astatus, 'Remarks': it.remarks
            };
          })
        }];
      },
      summary: function (h, items) {
        return U.sum(items, 'count') + ' sample(s) from ' + U.uniq(items.map(function (i) { return i.plot; })).join(', ');
      },
      whatsapp: function (h, items, ctx) {
        var out = [
          '*Soil Sampling Daily Report*',
          'Date: ' + fd(h.date),
          'Team: ' + h.team,
          'Chiefdom: ' + h.chiefdom,
          'Number of samples: ' + U.sum(items, 'count') +
            ' (SOC ' + items.filter(function (i) { return i.soc === 'Yes'; }).length +
            ', BD ' + items.filter(function (i) { return i.bd === 'Yes'; }).length + ')',
          'Plots: ' + U.uniq(items.map(function (i) { return i.plot; })).join(', '),
          'Sample IDs: ' + items.map(function (i) { return i.sample; }).join(', ')
        ];
        out.push(ctx.footer);
        return lines(out);
      }
    },

    /* ---------------------------------------------------------------- */
    bio: {
      title: 'Biodiversity daily report',
      unit: 'Biodiversity',
      teamKey: 'Biodiversity',
      header: [
        { k: 'date', label: 'Date', t: 'date', req: true, def: today },
        { k: 'team', label: 'Team', t: 'select', src: teamsOf('Biodiversity'), req: true, def: 'profileTeam' },
        { k: 'chiefdom', label: 'Chiefdom', t: 'select', src: 'chiefdoms', req: true, remember: true },
        { k: 'method', label: 'Method', t: 'select', src: 'bioMethods', req: true, remember: true },
        { k: 'observer', label: 'Observer / staff', t: 'text', req: true, def: 'profileName', remember: true },
        { k: 'round', label: 'Day / round', t: 'text', hint: 'e.g. R 3 – 10 Bio PSP bird point count' },
        { k: 'cams', label: 'No. of camera traps in the field', t: 'number', min: 0, int: true, show: function (h) { return h.method && h.method !== 'Point Count'; } },
        { k: 'moths', label: 'No. of AudioMoths in the field', t: 'number', min: 0, int: true, show: function (h) { return h.method && h.method !== 'Point Count'; } }
      ],
      item: {
        label: 'Point / station', addLabel: 'Add another point or station', min: 1,
        fields: [
          { k: 'station', label: 'Point / camera / recorder ID', t: 'combo', src: 'bioPoints', req: true },
          { k: 'psp', label: 'Bio PSP ID', t: 'combo', src: 'pspIds', upper: true },
          { k: 'nsp', label: 'No. of species', t: 'number', min: 0, int: true, show: function (h) { return h.method === 'Point Count'; } },
          { k: 'nind', label: 'No. of individuals', t: 'number', min: 0, int: true, show: function (h) { return h.method === 'Point Count'; } },
          { k: 'dep', label: 'Deployment date', t: 'date', def: 'headerDate', show: function (h) { return h.method && h.method !== 'Point Count'; } },
          { k: 'ret', label: 'Retrieval date', t: 'date', show: function (h) { return h.method && h.method !== 'Point Count'; } },
          { k: 'dur', label: 'Duration (days / hours)', t: 'text', carry: true },
          { k: 'equip', label: 'Equipment status', t: 'text', show: function (h) { return h.method && h.method !== 'Point Count'; } },
          { k: 'done', label: 'Survey completed?', t: 'select', src: YESNO, def: 'Yes', carry: true },
          { k: 'dl', label: 'Data downloaded?', t: 'select', src: YESNO, def: 'No', show: function (h) { return h.method && h.method !== 'Point Count'; } },
          { k: 'remarks', label: 'Remarks', t: 'text' }
        ]
      },
      writes: function (h, items) {
        var pc = h.method === 'Point Count';
        return [{
          sheet: 'Biodiversity Monitoring',
          rows: items.map(function (it) {
            var obs = '';
            if (pc && (it.nsp !== '' || it.nind !== '')) {
              obs = [it.nsp !== '' && it.nsp !== undefined ? it.nsp + ' species' : null,
                     it.nind !== '' && it.nind !== undefined ? it.nind + ' individuals' : null].filter(Boolean).join(', ');
            }
            return {
              'Date (D/M/Y)': h.date, 'Chiefdom': h.chiefdom, 'Method': h.method,
              'Point/Camera/ Recorder ID': it.station, 'Observer/Staff': h.observer, 'PSP ID': it.psp,
              'Deployment Date': pc ? '' : it.dep, 'Retrieval Date': pc ? '' : it.ret,
              'Duration/Days/Hrs': it.dur, 'Survey Completed?': it.done,
              'Data Downloaded?': pc ? 'No' : it.dl, 'Data Processed?': 'No',
              'Species/ Observations': obs, 'Equipment Status': pc ? '' : it.equip, 'Team': h.team,
              'Remarks': [h.round, it.remarks].filter(Boolean).join(' – ')
            };
          })
        }];
      },
      summary: function (h, items) {
        var s = h.method + ': ' + items.length + ' point(s)/station(s)';
        if (h.method === 'Point Count') s += ', ' + U.sum(items, 'nind') + ' individuals';
        return s;
      },
      whatsapp: function (h, items, ctx) {
        var out = ['*Daily activity Report*', '*Biodiversity Surveyor*', 'Date: ' + fd(h.date)];
        if (h.round) out.push(h.round);
        out.push('Method: ' + h.method + ' (' + h.chiefdom + ')');
        if (h.method === 'Point Count') {
          items.forEach(function (it) {
            out.push(it.station + (it.psp ? ' / ' + it.psp : '') + ': ' +
              (it.nsp !== '' && it.nsp !== undefined ? it.nsp : '-') + ' species, ' +
              (it.nind !== '' && it.nind !== undefined ? it.nind : '-') + ' individuals');
          });
          out.push('No. of points: ' + items.length);
          out.push('No. Individuals (total): ' + U.sum(items, 'nind'));
        } else {
          items.forEach(function (it) {
            out.push(it.station + (it.psp ? ' / ' + it.psp : '') + (it.equip ? ' – ' + it.equip : ''));
          });
          if (h.moths !== '' && h.moths !== undefined) out.push('No. Of Audiomoths in the field = ' + h.moths);
          if (h.cams !== '' && h.cams !== undefined) out.push('No. Of camera traps in the field = ' + h.cams);
        }
        out.push(ctx.footer);
        return lines(out);
      }
    }
  };

  // which form each unit opens first
  var UNIT_FORMS = [
    { unit: 'PSP', teamKey: 'PSP', forms: ['psp'] },
    { unit: 'Seed Collection', teamKey: 'SeedCollection', forms: ['seedc'] },
    { unit: 'Seed Processing', teamKey: 'SeedProcessing', forms: ['seedp'] },
    { unit: 'Trials', teamKey: 'Trials', forms: ['trial'] },
    { unit: 'Soil', teamKey: 'Soil', forms: ['soil'] },
    { unit: 'Biodiversity', teamKey: 'Biodiversity', forms: ['bio'] }
  ];

  window.RD_FORMS = FORMS;
  window.RD_UNITS = UNIT_FORMS;
  window.RD_DEFAULT_LISTS = DEFAULT_LISTS;
})();
