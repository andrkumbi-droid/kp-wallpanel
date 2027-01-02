/**
 * KP Wallpanel Order — App → Sheet receiver (NEW master sheet)
 * ------------------------------------------------------------------
 * Lives in the "KP Wallpanel Order" spreadsheet (same Apps Script
 * project as master-build.gs). Paste as a new file, then:
 *   Deploy → New deployment → Web app → Execute as: Me →
 *   Who has access: Anyone → copy the /exec URL →
 *   paste it into index.html  var SHEETS_WEBAPP_URL = '...'
 *
 * One row per order, upserted by Order No (col A) into the order's
 * zone tab. Writes all 38 columns A–AL (Outstanding col Q is a value,
 * not a formula). Column order/headers must match master-build.gs.
 */

var TOKEN = 'kp-7h3x9q2'; // must equal SHEETS_TOKEN in index.html

// Column order (index = column − 1). 38 columns A–AL. MUST match KP_HEADERS
// order in master-build.gs.
var KP_COLS = ['orderNo','date','status','paid','prio','products','panelsA','panelsB','lcorner',
  'utrim','ttrim','extraClips','freeClips','extra','shipping','discount','total','paidAmount',
  'outstanding','payMethod','paidOn','paymentBy','receiptNo','customer','phone','contact',
  'address','maps','deliveredBy','deliveredOn','time','deliveryRound','carrier','tracking',
  'ctnBundle','takenBy','editedBy','cancelReason','notes','extraLabel'];

function doGet() { return _json({ ok: true, service: 'KP Wallpanel Order sync', layout: 'extra-at-N', columns: KP_COLS.length, extraCol: KP_COLS.indexOf('extra') + 1 }); }

function doPost(e) {
  // One request at a time. Two saves of the same new order arriving together
  // (office creates it, warehouse taps Packing the same second) both found no
  // row and both appended one: #313, #537, 1-313 and 5-430 stood twice (19.12.2026).
  var lock = LockService.getScriptLock();
  try { lock.waitLock(30000); } catch (lockErr) { return _json({ error: 'busy, try again' }); }
  try { return doPostLocked_(e); } finally { try { SpreadsheetApp.flush(); } finally { lock.releaseLock(); } }
}

function doPostLocked_(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    if (body.token !== TOKEN) return _json({ error: 'unauthorized' });
    var order = body.order || {};
    if (!order.tab || !order.orderNo) return _json({ error: 'missing tab/orderNo' });
    if (body.action === 'delete') return _json(kpDelete(order));
    return _json(kpUpsert(order));
  } catch (err) {
    return _json({ error: String(err) });
  }
}

function kpUpsert(order) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(order.tab);
  if (!sh) return { error: 'tab not found: ' + order.tab };
  var row = kpFindRow(sh, order.orderNo, sh.getLastRow());
  var target = row > 0 ? row : kpLastDataRow(sh) + 1;

  var N = KP_COLS.length;
  var vals = [];
  for (var c = 1; c <= N; c++) vals.push(kpCell(order, KP_COLS[c - 1]));
  // Text, or the sheet reads 4-0005 or 4-2001 as a month and the row is never found again.
  sh.getRange(target, 1).setNumberFormat('@');
  sh.getRange(target, 1, 1, N).setValues([vals]);
  kpSyncLines(ss, order);
  return { ok: true, action: row > 0 ? 'updated' : 'appended', row: target, tab: order.tab, orderNo: order.orderNo };
}

// ── Line Items (one row per product line, for the Products report) ──
var LINES_SHEET = 'Line Items';

function kpClearLines(ss, orderNo) {
  var sh = ss.getSheetByName(LINES_SHEET); if (!sh) return;
  var last = sh.getLastRow(); if (last < 2) return;
  var d = sh.getRange(2, 4, last - 1, 1).getValues(); // col D = Order No
  var on = String(orderNo).trim();
  for (var i = d.length - 1; i >= 0; i--) {            // bottom-up so indices stay valid
    if (String(d[i][0]).trim() === on) sh.deleteRow(i + 2);
  }
}

function kpSyncLines(ss, order) {
  var sh = ss.getSheetByName(LINES_SHEET); if (!sh) return;
  kpClearLines(ss, order.orderNo);
  var lines = order.lines || [];
  if (!lines.length) return;
  var month = String(order.date || '').slice(0, 7);
  var dateVal = kpCell(order, 'date');
  var rows = lines.map(function (l) {
    return [month, dateVal, order.tab, order.orderNo, String(l.code || ''),
            l.cat || '', l.grade || '', parseInt(l.qty) || 0, Number(l.amount) || 0];
  });
  var at = sh.getLastRow() + 1;
  sh.getRange(at, 4, rows.length, 1).setNumberFormat('@');
  sh.getRange(at, 1, rows.length, 9).setValues(rows);
}

// Last row that actually has an order (column A non-empty). Robust against
// formula columns that would inflate getLastRow().
function kpLastDataRow(sh) {
  var last = sh.getLastRow();
  if (last < 2) return 1;
  var a = sh.getRange(2, 1, last - 1, 1).getValues();
  for (var i = a.length - 1; i >= 0; i--) {
    if (String(a[i][0]).trim() !== '') return i + 2;
  }
  return 1;
}

function kpDelete(order) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(order.tab);
  if (!sh) return { error: 'tab not found: ' + order.tab };
  var row = kpFindRow(sh, order.orderNo, sh.getLastRow());
  kpClearLines(ss, order.orderNo);
  if (row < 0) return { ok: true, note: 'not found', orderNo: order.orderNo };
  sh.deleteRow(row);
  return { ok: true, action: 'deleted', row: row, orderNo: order.orderNo };
}

function kpFindRow(sh, orderNo, last) {
  if (last < 2) return -1;
  var col = sh.getRange(2, 1, last - 1, 1).getValues(); // col A from row 2
  var on = String(orderNo).trim();
  for (var i = 0; i < col.length; i++) {
    if (String(col[i][0]).trim() === on) return i + 2;
  }
  return -1;
}

function kpCell(order, key) {
  if (!key) return '';
  var v = order[key];
  if (key === 'date' || key === 'paidOn' || key === 'deliveredOn') {
    var s = String(v || '');
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return new Date(s.slice(0, 10) + 'T00:00:00');
    return v || '';
  }
  return (v == null) ? '' : v;
}

function _json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// Builds the whole "Line Items" tab again from the app's orders. Rows were lost and
// doubled while two saves could run at the same time (found 2.1.2027, lock above).
// Run by hand from the editor. Touches no other tab. The lines must stay the same as
// "lines" in kpFlatOrder (index.html).
function kpRebuildLineItems() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(LINES_SHEET);
    var all = kpFetchFb_('orders');
    var list = Object.keys(all).map(function (k) { return all[k]; }).filter(function (o) { return o && o.id; });
    if (list.length < 3000) throw new Error('Only ' + list.length + ' orders loaded, nothing changed');
    var rows = kpLineRows_(list);
    if (rows.length < 5000) throw new Error('Only ' + rows.length + ' lines built, nothing changed');
    var need = rows.length + 1 - sh.getMaxRows();
    if (need > 0) sh.insertRowsAfter(sh.getMaxRows(), need);
    var last = sh.getLastRow();
    sh.getRange(2, 4, rows.length, 1).setNumberFormat('@');
    sh.getRange(2, 1, rows.length, 9).setValues(rows);
    if (last > rows.length + 1) sh.getRange(rows.length + 2, 1, last - rows.length - 1, 9).clearContent();
    SpreadsheetApp.flush();
    Logger.log('Line Items rebuilt: ' + list.length + ' orders, ' + rows.length + ' rows (before: last row ' + last + ')');
  } finally { lock.releaseLock(); }
}

function kpLineRows_(list) {
  var TAB = { '#': 'Bangkok', '1': 'Northern', '2': 'Northeastern', '3': 'Eastern', '4': 'Southern', '5': 'Instore' };
  var CAT = { lcorner: 'L', ttrim: 'T', tedge: 'T', utrim: 'U', uedge: 'U', clips: 'Clip sold',
    'free-clips': 'Clip free/panel', 'free-gift-clips': 'Clip free gift' };
  var rows = [];
  list.slice().sort(function (a, b) {
    var x = String(a.date || ''), y = String(b.date || '');
    return x < y ? -1 : x > y ? 1 : (String(a.id) < String(b.id) ? -1 : 1);
  }).forEach(function (o) {
    var id = String(o.id), tab = TAB[id.charAt(0)];
    if (!tab || o.status === 'cancelled') return;
    // four digits inside the app = an order of 2027, shown as 4-005/27 in the sheet
    var m = /^(#|[1-5]-)(\d{4,})(.*)$/.exec(id);
    var no = m ? m[1] + ('00' + parseInt(m[2], 10)).slice(-Math.max(3, String(parseInt(m[2], 10)).length)) + m[3] + '/27' : id;
    var month = String(o.date || '').slice(0, 7);
    var monthVal = /^\d{4}-\d{2}$/.test(month) ? new Date(month + '-01T00:00:00') : month;
    (o.lineItems || []).forEach(function (x) {
      if (!x) return;
      var code = String(x.code || ''), panel = x.type === 'panel';
      var cat = panel ? (code.toUpperCase().indexOf('K-PVC') === 0 ? 'K-PVC' : 'KP') : CAT[x.type];
      if (!cat) return;
      var amount = typeof x.amount === 'number' ? x.amount : (parseFloat(String(x.amount == null ? '' : x.amount).replace(/[^0-9\-]/g, '')) || 0);
      rows.push([monthVal, kpCell(o, 'date'), tab, no, code, cat,
        panel ? (x.grade === 'B' || x.grade === 'C' ? x.grade : 'A') : '', parseInt(x.qty, 10) || 0, amount]);
    });
  });
  return rows;
}
