/**
 * FarmEd server script.
 * Lives inside Ed's Google Sheet (Extensions > Apps Script).
 * Stores every record as a row in a tab named after its table,
 * keeps a full change log in the "Log" tab, and saves photos
 * to a "FarmEd Photos" folder in Ed's Google Drive.
 *
 * Setup: paste this whole file in, press Run on "setup",
 * then Deploy > New deployment > Web app
 *   Execute as: Me    Who has access: Anyone
 */

var TABLES = ['mobs', 'moves', 'counts', 'treatments', 'paddocks', 'blocks',
              'jobs', 'photos', 'classes', 'settings',
              'machines', 'services'];
var VERSION = 2;

// any lower-case table name the app sends is allowed, so new app features
// never need this script changed again
function validTable_(t) {
  return typeof t === 'string' && /^[a-z][a-z0-9_]{1,30}$/.test(t);
}

// ---------- one-off setup (run from the editor) ----------
function setup() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('OWNER_KEY')) p.setProperty('OWNER_KEY', makeKey_());
  if (!p.getProperty('HELPER_KEY')) p.setProperty('HELPER_KEY', makeKey_());
  photoFolder_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  TABLES.forEach(function (t) { sheet_(ss, t); });
  sheet_(ss, 'Log');
  Logger.log('FarmEd is set up.');
  Logger.log('OWNER KEY (Ed - can delete):  ' + p.getProperty('OWNER_KEY'));
  Logger.log('HELPER KEY (no deleting):      ' + p.getProperty('HELPER_KEY'));
  Logger.log('Now click Deploy > New deployment > Web app.');
}

function makeKey_() {
  return Utilities.getUuid().replace(/-/g, '').slice(0, 20);
}

function photoFolder_() {
  var p = PropertiesService.getScriptProperties();
  var id = p.getProperty('PHOTO_FOLDER');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) {}
  }
  var f = DriveApp.createFolder('FarmEd Photos');
  p.setProperty('PHOTO_FOLDER', f.getId());
  return f;
}

function sheet_(ss, name) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    // plain text so Sheets never turns dates or ids into something else
    sh.getRange('A:ZZ').setNumberFormat('@');
    if (name === 'Log') {
      sh.appendRow(['when', 'who', 'table', 'id', 'action', 'data']);
    } else {
      sh.appendRow(['id', '_srv']);
    }
    sh.setFrozenRows(1);
  }
  return sh;
}

// ---------- web entry points ----------
function doGet() {
  return json_({ ok: true, app: 'FarmEd', version: VERSION });
}

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); }
  catch (err) { return json_({ ok: false, error: 'Bad request' }); }

  var role = roleFor_(req.key);
  if (!role) return json_({ ok: false, error: 'Wrong key' });

  try {
    switch (req.action) {
      case 'ping': return json_({ ok: true, role: role, srv: Date.now() });
      case 'sync': return json_(sync_(req, role));
      case 'keys':
        if (role !== 'owner') return json_({ ok: false, error: 'Owner only' });
        var p = PropertiesService.getScriptProperties();
        return json_({ ok: true, owner: p.getProperty('OWNER_KEY'),
                       helper: p.getProperty('HELPER_KEY') });
      case 'putPhoto': return json_(putPhoto_(req));
      case 'getPhoto': return json_(getPhoto_(req));
      default: return json_({ ok: false, error: 'Unknown action' });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function roleFor_(key) {
  if (!key) return null;
  var p = PropertiesService.getScriptProperties();
  if (key === p.getProperty('OWNER_KEY')) return 'owner';
  if (key === p.getProperty('HELPER_KEY')) return 'helper';
  return null;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o))
    .setMimeType(ContentService.MimeType.JSON);
}

// ---------- sync ----------
function sync_(req, role) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var now = Date.now();
    var rejected = [];
    var logRows = [];
    var changes = req.changes || [];

    // group incoming changes by table
    var byTable = {};
    changes.forEach(function (c) {
      if (!validTable_(c.t) || !c.r || !c.r.id) return;
      (byTable[c.t] = byTable[c.t] || []).push(c.r);
    });

    Object.keys(byTable).forEach(function (t) {
      var sh = sheet_(ss, t);
      var data = sh.getDataRange().getValues();
      var headers = data[0].map(String);
      var index = {};
      for (var i = 1; i < data.length; i++) index[String(data[i][0])] = i;

      byTable[t].forEach(function (rec) {
        var rowIdx = index[rec.id];
        var existing = rowIdx ? rowToObj_(headers, data[rowIdx]) : null;

        // helpers can't delete
        if (rec.deleted && role !== 'owner' && !(existing && existing.deleted)) {
          rejected.push({ t: t, id: rec.id, why: 'Only Ed can delete' });
          return;
        }
        // last edit wins (by the time it was made on the phone)
        if (existing && existing.updated && rec.updated &&
            String(existing.updated) > String(rec.updated)) {
          logRows.push([new Date(), rec.by || '', t, rec.id, 'older-edit-kept-in-log', JSON.stringify(rec)]);
          return;
        }
        // add any new columns
        Object.keys(rec).forEach(function (k) {
          if (headers.indexOf(k) < 0) headers.push(k);
        });
        rec._srv = now;
        var row = headers.map(function (h) { return toCell_(rec[h]); });
        if (rowIdx) {
          data[rowIdx] = row;
        } else {
          data.push(row);
          index[rec.id] = data.length - 1;
        }
        logRows.push([new Date(), rec.by || '', t, rec.id,
                      existing ? (rec.deleted ? 'delete' : 'edit') : 'add',
                      JSON.stringify(rec)]);
      });

      // pad rows to header width and write back in one go
      data[0] = headers;
      var w = headers.length;
      var out = data.map(function (r) {
        r = r.slice(0, w);
        while (r.length < w) r.push('');
        return r;
      });
      sh.getRange(1, 1, out.length, w).setNumberFormat('@').setValues(out);
    });

    if (logRows.length) {
      var log = sheet_(ss, 'Log');
      log.getRange(log.getLastRow() + 1, 1, logRows.length, 6).setValues(logRows);
    }

    // send back everything changed since the phone last synced
    var since = Number(req.since || 0);
    var rows = {};
    ss.getSheets().forEach(function (sh) {
      var t = sh.getName();
      if (!validTable_(t)) return;
      var d = sh.getDataRange().getValues();
      if (d.length < 2) return;
      var h = d[0].map(String);
      var srvCol = h.indexOf('_srv');
      var list = [];
      for (var i = 1; i < d.length; i++) {
        if (Number(d[i][srvCol]) > since) list.push(rowToObj_(h, d[i]));
      }
      if (list.length) rows[t] = list;
    });

    return { ok: true, role: role, srv: now, rows: rows, rejected: rejected };
  } finally {
    lock.releaseLock();
  }
}

function toCell_(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return String(v);
}

function rowToObj_(headers, row) {
  var o = {};
  for (var i = 0; i < headers.length; i++) {
    var h = headers[i];
    if (!h) continue;
    var v = row[i];
    if (v === '' || v === null) continue;
    v = String(v);
    if (v === 'TRUE') v = true;
    else if (v === 'FALSE') v = false;
    else if (v.charAt(0) === '[' || v.charAt(0) === '{') {
      try { v = JSON.parse(v); } catch (e) {}
    }
    o[h] = v;
  }
  return o;
}

// ---------- photos ----------
function putPhoto_(req) {
  var folder = photoFolder_();
  var name = (req.name || req.id || 'photo').replace(/[^\w\- ]/g, '');
  var full = Utilities.newBlob(Utilities.base64Decode(req.full), 'image/jpeg', name + '.jpg');
  var thumb = Utilities.newBlob(Utilities.base64Decode(req.thumb), 'image/jpeg', name + ' small.jpg');
  var f1 = folder.createFile(full);
  var f2 = thumbFolder_(folder).createFile(thumb);
  if (req.note) f1.setDescription(req.note);
  return { ok: true, fullId: f1.getId(), thumbId: f2.getId() };
}

function thumbFolder_(parent) {
  var it = parent.getFoldersByName('small copies');
  return it.hasNext() ? it.next() : parent.createFolder('small copies');
}

function getPhoto_(req) {
  var file = DriveApp.getFileById(req.fileId);
  // only hand out files that live in the FarmEd photo folders
  var folder = photoFolder_();
  var allowed = [folder.getId(), thumbFolder_(folder).getId()];
  var parents = file.getParents(), ok = false;
  while (parents.hasNext()) {
    if (allowed.indexOf(parents.next().getId()) >= 0) ok = true;
  }
  if (!ok) return { ok: false, error: 'Not a FarmEd photo' };
  var blob = file.getBlob();
  return { ok: true, mime: blob.getContentType(),
           b64: Utilities.base64Encode(blob.getBytes()) };
}
