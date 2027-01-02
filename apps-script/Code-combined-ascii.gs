/**
 * KP Wallpanel Order \u2014 Master-Sheet Builder (EN / TH)
 * ------------------------------------------------------------------
 * Run ONCE in the "KP Wallpanel Order" spreadsheet:
 *   Extensions \u2192 Apps Script \u2192 paste \u2192 Save \u2192 pick "kpBuildMaster" \u2192 \u25b6 Run.
 *
 * Builds: 6 zone tabs (Bangkok/Northern/Northeastern/Eastern/Southern/
 * Instore) + a monthly "Summary" tab. Safe to re-run (rebuilds headers/
 * formats/rules; never deletes zone data rows; Summary is formula-only).
 *
 * Forces locale en_US so all formulas use commas (fixes the "error"
 * cells that appear under non-US locales which expect ";").
 *
 * For Code.gs (app sync) later \u2014 canonical DATA values to write:
 *   Status (col C): New / Packing / Ready / Loaded / Delivered / Cancelled
 *   Paid?  (col D): Paid / Unpaid
 *   Date   (col B): real date (not text). Do NOT write col R (auto-formula).
 */

var KP_ZONES = ['Bangkok','Northern','Northeastern','Eastern','Southern','Instore'];

// EN (line 1) / TH (line 2) headers \u2014 order matches KP_COLS in order-sync.gs.
// 38 columns A\u2013AL. Detail piece columns (Panels A..H-Profile) are hidden by build.
var KP_HEADERS = [
  'Order No\n\u0e40\u0e25\u0e02\u0e17\u0e35\u0e48\u0e2d\u0e2d\u0e40\u0e14\u0e2d\u0e23\u0e4c','Date\n\u0e27\u0e31\u0e19\u0e17\u0e35\u0e48','Status\n\u0e2a\u0e16\u0e32\u0e19\u0e30','Paid?\n\u0e0a\u0e33\u0e23\u0e30\u0e40\u0e07\u0e34\u0e19','Priority\n\u0e2a\u0e33\u0e04\u0e31\u0e0d','Products\n\u0e2a\u0e34\u0e19\u0e04\u0e49\u0e32',
  'Panels A\n\u0e41\u0e1c\u0e48\u0e19 A','Panels B\n\u0e41\u0e1c\u0e48\u0e19 B','L-Corner\n\u0e21\u0e38\u0e21 L','U-Trim\n\u0e04\u0e34\u0e49\u0e27 U','H-Profile\n\u0e04\u0e34\u0e49\u0e27 H',
  'Extra Clips\n\u0e04\u0e25\u0e34\u0e1b\u0e40\u0e1e\u0e34\u0e48\u0e21','Free Clips\n\u0e04\u0e25\u0e34\u0e1b\u0e1f\u0e23\u0e35','Extra \u0e3f\n\u0e40\u0e1e\u0e34\u0e48\u0e21\u0e40\u0e15\u0e34\u0e21 (\u0e3f)','Shipping\n\u0e04\u0e48\u0e32\u0e2a\u0e48\u0e07','Discount\n\u0e2a\u0e48\u0e27\u0e19\u0e25\u0e14',
  'Total\n\u0e22\u0e2d\u0e14\u0e23\u0e27\u0e21','Paid amount\n\u0e0a\u0e33\u0e23\u0e30\u0e41\u0e25\u0e49\u0e27','Outstanding\n\u0e04\u0e49\u0e32\u0e07\u0e0a\u0e33\u0e23\u0e30','Pay method\n\u0e27\u0e34\u0e18\u0e35\u0e0a\u0e33\u0e23\u0e30',
  'Paid on\n\u0e0a\u0e33\u0e23\u0e30\u0e27\u0e31\u0e19\u0e17\u0e35\u0e48','Payment by\n\u0e23\u0e31\u0e1a\u0e40\u0e07\u0e34\u0e19\u0e42\u0e14\u0e22','Receipt No\n\u0e40\u0e25\u0e02\u0e43\u0e1a\u0e40\u0e2a\u0e23\u0e47\u0e08','Customer\n\u0e0a\u0e37\u0e48\u0e2d\u0e25\u0e39\u0e01\u0e04\u0e49\u0e32',
  'Phone\n\u0e40\u0e1a\u0e2d\u0e23\u0e4c\u0e42\u0e17\u0e23','Contact\n\u0e0a\u0e48\u0e2d\u0e07\u0e17\u0e32\u0e07','Address\n\u0e17\u0e35\u0e48\u0e2d\u0e22\u0e39\u0e48','Maps link\n\u0e25\u0e34\u0e07\u0e01\u0e4c\u0e41\u0e1c\u0e19\u0e17\u0e35\u0e48',
  'Delivered by\n\u0e2a\u0e48\u0e07\u0e42\u0e14\u0e22','Delivered on\n\u0e2a\u0e48\u0e07\u0e27\u0e31\u0e19\u0e17\u0e35\u0e48','Time\n\u0e40\u0e27\u0e25\u0e32','Delivery round\n\u0e23\u0e2d\u0e1a\u0e2a\u0e48\u0e07',
  'Carrier\n\u0e02\u0e19\u0e2a\u0e48\u0e07','Tracking\n\u0e40\u0e25\u0e02\u0e1e\u0e31\u0e2a\u0e14\u0e38','CTN/Bundle\n\u0e01\u0e25\u0e48\u0e2d\u0e07\u00b7\u0e21\u0e31\u0e14','Taken by\n\u0e23\u0e31\u0e1a\u0e2d\u0e2d\u0e40\u0e14\u0e2d\u0e23\u0e4c\u0e42\u0e14\u0e22',
  'Edited by\n\u0e41\u0e01\u0e49\u0e44\u0e02\u0e42\u0e14\u0e22','Cancel reason\n\u0e40\u0e2b\u0e15\u0e38\u0e22\u0e01\u0e40\u0e25\u0e34\u0e01','Notes\n\u0e2b\u0e21\u0e32\u0e22\u0e40\u0e2b\u0e15\u0e38','Extra note\n\u0e23\u0e32\u0e22\u0e25\u0e30\u0e40\u0e2d\u0e35\u0e22\u0e14\u0e40\u0e1e\u0e34\u0e48\u0e21\u0e40\u0e15\u0e34\u0e21'];

var KP_SUM_HEADERS = [
  'Month / \u0e40\u0e14\u0e37\u0e2d\u0e19','Orders / \u0e2d\u0e2d\u0e40\u0e14\u0e2d\u0e23\u0e4c','Revenue / \u0e23\u0e32\u0e22\u0e44\u0e14\u0e49','Paid / \u0e0a\u0e33\u0e23\u0e30\u0e41\u0e25\u0e49\u0e27','Outstanding / \u0e04\u0e49\u0e32\u0e07\u0e0a\u0e33\u0e23\u0e30',
  'Panels A / \u0e41\u0e1c\u0e48\u0e19 A','Panels B / \u0e41\u0e1c\u0e48\u0e19 B','L-Corner / \u0e21\u0e38\u0e21 L','U-Trim / \u0e04\u0e34\u0e49\u0e27 U','H-Profile / \u0e04\u0e34\u0e49\u0e27 H',
  'Extra Clips / \u0e04\u0e25\u0e34\u0e1b\u0e40\u0e1e\u0e34\u0e48\u0e21','Cancelled / \u0e22\u0e01\u0e40\u0e25\u0e34\u0e01'];

// Firebase season root (bump to v3/... when a new season starts).
var KP_FB = 'https://kp-wallpanel-default-rtdb.asia-southeast1.firebasedatabase.app/v2/';

// The DB rules require auth. Apps Script authenticates with the legacy database
// secret, stored in Script Properties (key: FIREBASE_SECRET) — never hardcoded.
function kpFbAuth_() {
  try {
    var s = PropertiesService.getScriptProperties().getProperty('FIREBASE_SECRET');
    return s ? ('?auth=' + encodeURIComponent(s)) : '';
  } catch (e) { return ''; }
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('KP')
    .addItem('Build / Update master', 'kpBuildMaster')
    .addItem('Refresh Pre-Orders + Customers', 'kpRefreshData')
    .addItem('Delete checked customers', 'kpDeleteCheckedCustomers')
    .addToUi();
}

// Pull a node from the Firebase REST API (open read rules). Returns object or {}.
function kpFetchFb_(node) {
  try {
    var res = UrlFetchApp.fetch(KP_FB + node + '.json' + kpFbAuth_(), { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) return {};
    return JSON.parse(res.getContentText()) || {};
  } catch (e) { return {}; }
}

// Manual refresh of the Firebase-pulled tabs (menu).
function kpRefreshData() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  kpBuildPreOrders_(ss);
  kpBuildCustomers_(ss);
  ss.toast('Pre-Orders + Customers refreshed', 'KP', 5);
}

// Shared: dark header row + freeze.
function kpHeader_(sh, H) {
  sh.getRange(1, 1, 1, H.length).setValues([H])
    .setFontWeight('bold').setFontColor('#ffffff').setBackground('#1f2937').setWrap(true);
  sh.setFrozenRows(1);
}
// Shared: clear old data rows, write new ones.
function kpFill_(sh, rows, ncol) {
  var last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, Math.max(ncol, sh.getLastColumn())).clearContent();
  if (rows.length) sh.getRange(2, 1, rows.length, ncol).setValues(rows);
}
// Shared: product lines \u2192 "KP009 x 10 \u00b7 L009 x 5"
function kpLiStr_(li) {
  if (!li || !li.length) return '';
  return li.filter(function(x){ return {panel:1,lcorner:1,tedge:1,uedge:1,ttrim:1,utrim:1,clips:1}[x.type]; })
    .map(function(x){ return (x.code || '') + ' x ' + (x.qty || 0); }).join(' \u00b7 ');
}

function kpBuildMaster() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetLocale('en_US');            // <- formulas use commas
  KP_ZONES.forEach(function(z){ kpBuildZone_(ss, z); });
  kpBuildLines_(ss);
  kpBuildReport_(ss);
  kpBuildPreOrders_(ss);
  kpBuildCustomers_(ss);
  // Merged-away tabs \u2192 remove if present (Summary+Products \u2192 Report, Blocklist \u2192 Customers)
  ['Summary','Products','Blocklist'].forEach(function(n){ var s=ss.getSheetByName(n); if(s){ try{ ss.deleteSheet(s); }catch(e){} } });
  ['Sheet1','Tabelle1','Blatt1','\u0e0a\u0e35\u0e151','Sheet'].forEach(function(n){
    var sh = ss.getSheetByName(n);
    if (sh && sh.getLastRow() === 0) { try { ss.deleteSheet(sh); } catch(e) {} }
  });
  ss.toast('KP Master built', 'KP Wallpanel Order', 5);
}

function kpBuildZone_(ss, name) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  var H = KP_HEADERS, N = H.length;            // 38 columns (A\u2013AL)
  sh.getRange(1, 1, 1, N).setValues([H])
    .setFontWeight('bold').setFontColor('#ffffff')
    .setVerticalAlignment('middle').setHorizontalAlignment('center').setWrap(true);

  // section colour bands (1-based column \u2192 group colour)
  var bg = [];
  for (var c = 1; c <= N; c++) {
    bg.push(c <= 6  ? '#1f2937'    // Order   (No/Date/Status/Paid?/Priority/Products)
          : c <= 13 ? '#0f766e'    // Pieces  (Panels..Free Clips)
          : c <= 19 ? '#9a3412'    // Money   (Shipping..Outstanding)
          : c <= 23 ? '#3730a3'    // Payment (Pay method..Receipt No)
          : c <= 28 ? '#155e75'    // Customer(Customer..Maps)
          : c <= 35 ? '#6b21a8'    // Delivery(Delivered by..CTN/Bundle)
          :           '#475569');  // Meta    (Taken/Edited/Cancel/Notes)
  }
  sh.getRange(1, 1, 1, N).setBackgrounds([bg]);
  sh.getRange('Q1').setBackground('#ca8a04'); // Total header gold accent
  sh.setRowHeight(1, 46);
  sh.setFrozenRows(1);
  sh.setFrozenColumns(1);

  // number formats
  sh.getRange('G2:M').setNumberFormat('0');      // piece counts (Panels A..Free Clips)
  sh.getRange('N2:S').setNumberFormat('#,##0');  // money (Shipping..Outstanding)
  sh.getRange('B2:B').setNumberFormat('yyyy-mm-dd');   // Date
  sh.getRange('U2:U').setNumberFormat('yyyy-mm-dd');   // Paid on
  sh.getRange('AD2:AD').setNumberFormat('yyyy-mm-dd');  // Delivered on
  sh.getRange('E2:E').setHorizontalAlignment('center'); // Priority

  // Total column highlight that survives conditional row-colours: bold + gold border
  sh.getRange('Q2:Q').setFontWeight('bold');
  sh.getRange('Q1:Q1000').setBorder(null, true, null, true, null, null,
    '#ca8a04', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);

  // hide detail piece columns (Panels A..H-Profile = cols 7\u201311)
  sh.hideColumns(7, 5);

  // row colour rules: grey = Cancelled, green = Delivered & fully paid, red = open balance
  var rng = sh.getRange('A2:AN2000');
  var cancelled = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=$C2="Cancelled"')
    .setBackground('#eceff1').setRanges([rng]).build();
  var green = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=AND($C2="Delivered",$S2<=0)')
    .setBackground('#e6f4ea').setRanges([rng]).build();
  var red = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=AND($C2<>"Cancelled",$S2>0)')
    .setBackground('#fde7e9').setRanges([rng]).build();
  sh.setConditionalFormatRules([cancelled, green, red]);

  sh.setColumnWidth(1, 90);    // Order No
  sh.setColumnWidth(6, 240);   // Products
  sh.setColumnWidth(27, 240);  // Address
  sh.setColumnWidth(28, 180);  // Maps
}

function kpBuildSummary_(ss) {
  var sh = ss.getSheetByName('Summary') || ss.insertSheet('Summary');
  sh.clear();
  sh.setFrozenRows(2);                               // header + grand-total row stay visible
  sh.getRange(1, 1, 1, KP_SUM_HEADERS.length).setValues([KP_SUM_HEADERS])
    .setFontWeight('bold').setFontColor('#ffffff').setBackground('#1f2937').setWrap(true);

  // Row 2 = grand total (all months). Months go in rows 3..(n+2).
  var n = 36, start = new Date(2026, 5, 1), months = [];   // from 2026-06 (season start)
  for (var i = 0; i < n; i++) months.push([new Date(start.getFullYear(), start.getMonth() + i, 1)]);
  sh.getRange(3, 1, n, 1).setValues(months).setNumberFormat('yyyy-mm');
  var last = n + 2;                                  // last month row

  var Z = KP_ZONES;
  // SUMIFS of a column across all zones, month = $A3, only non-cancelled
  function sumNC(col) {
    return Z.map(function(z){
      return "SUMIFS('"+z+"'!"+col+":"+col+",'"+z+"'!$B:$B,\">=\"&$A3,'"+z+"'!$B:$B,\"<\"&EDATE($A3,1),'"+z+"'!$C:$C,\"<>Cancelled\")";
    }).join('+');
  }
  function countWith(crit) {
    return Z.map(function(z){
      return "COUNTIFS('"+z+"'!$B:$B,\">=\"&$A3,'"+z+"'!$B:$B,\"<\"&EDATE($A3,1)"+(crit||'')+")";
    }).join('+');
  }
  function put(a1, expr) { sh.getRange(a1).setFormula('=IFERROR(' + expr + ',0)'); }

  put('B3', countWith(''));                          // Orders (all)
  put('C3', sumNC('$Q'));                             // Revenue (Total col P)
  put('D3', sumNC('$R'));                             // Paid (Paid amount col Q)
  sh.getRange('E3').setFormula('=C3-D3');             // Outstanding
  put('F3', sumNC('$G'));                             // Panels A
  put('G3', sumNC('$H'));                             // Panels B
  put('H3', sumNC('$I'));                             // L-Corner
  put('I3', sumNC('$J'));                             // U-Trim
  put('J3', sumNC('$K'));                             // H-Profile
  put('K3', sumNC('$L'));                             // Extra Clips
  put('L3', Z.map(function(z){
      return "COUNTIFS('"+z+"'!$B:$B,\">=\"&$A3,'"+z+"'!$B:$B,\"<\"&EDATE($A3,1),'"+z+"'!$C:$C,\"Cancelled\")";
    }).join('+'));                                    // Cancelled

  // copy first month-row formulas down (relative refs adjust)
  sh.getRange('B3:L3').copyTo(sh.getRange('B4:L' + last));

  // grand-total row (row 2) = sum of all month rows
  sh.getRange('A2').setValue('TOTAL / \u0e23\u0e27\u0e21\u0e17\u0e31\u0e49\u0e07\u0e2b\u0e21\u0e14');
  sh.getRange('B2').setFormula('=SUM(B3:B' + last + ')');
  sh.getRange('B2').copyTo(sh.getRange('C2:L2'));     // relative refs \u2192 each column sums its own
  sh.getRange('A2:L2').setFontWeight('bold').setBackground('#fde9c8')
    .setBorder(true, null, true, null, false, false, '#9a3412', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);

  sh.getRange('B2:B' + last).setNumberFormat('0');
  sh.getRange('C2:E' + last).setNumberFormat('#,##0');
  sh.getRange('F2:L' + last).setNumberFormat('#,##0');

  // highlight current month
  var rule = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=TEXT($A3,"yyyy-mm")=TEXT(TODAY(),"yyyy-mm")')
    .setBackground('#fff7cc').setBold(true)
    .setRanges([sh.getRange('A3:L' + last)]).build();
  sh.setConditionalFormatRules([rule]);
  sh.setColumnWidth(1, 90);
}

// Raw per-product-line ledger (the app fills it; one row per product line).
function kpBuildLines_(ss) {
  var sh = ss.getSheetByName('Line Items') || ss.insertSheet('Line Items');
  var H = ['Month / \u0e40\u0e14\u0e37\u0e2d\u0e19','Date / \u0e27\u0e31\u0e19\u0e17\u0e35\u0e48','Zone / \u0e42\u0e0b\u0e19','Order No / \u0e40\u0e25\u0e02\u0e17\u0e35\u0e48','Code / \u0e23\u0e2b\u0e31\u0e2a',
           'Category / \u0e2b\u0e21\u0e27\u0e14','Grade / \u0e40\u0e01\u0e23\u0e14','Qty / \u0e08\u0e33\u0e19\u0e27\u0e19','Amount \u0e3f / \u0e22\u0e2d\u0e14'];
  sh.getRange(1, 1, 1, H.length).setValues([H])
    .setFontWeight('bold').setFontColor('#ffffff').setBackground('#1f2937').setWrap(true);
  sh.setFrozenRows(1);
  sh.getRange('B2:B').setNumberFormat('yyyy-mm-dd');
  sh.getRange('H2:I').setNumberFormat('#,##0');
}

// Per-product report (auto from Line Items): total per product + per month.
function kpBuildProducts_(ss) {
  var sh = ss.getSheetByName('Products') || ss.insertSheet('Products');
  sh.clear();
  sh.setFrozenRows(1);
  sh.getRange('A1').setValue('Total pro Produkt / \u0e23\u0e27\u0e21\u0e15\u0e48\u0e2d\u0e2a\u0e34\u0e19\u0e04\u0e49\u0e32').setFontWeight('bold');
  sh.getRange('A2').setFormula(
    '=IFERROR(QUERY(\'Line Items\'!A2:I, "select E, G, sum(H), sum(I) where E is not null group by E, G order by sum(H) desc label E \'Code\', G \'Grade\', sum(H) \'Total Stk\', sum(I) \'Total \u0e3f\'", 0), "\u2014")');
  sh.getRange('G1').setValue('Pro Monat (St\u00fcck) / \u0e15\u0e48\u0e2d\u0e40\u0e14\u0e37\u0e2d\u0e19').setFontWeight('bold');
  sh.getRange('G2').setFormula(
    '=IFERROR(QUERY(\'Line Items\'!A2:I, "select E, G, sum(H) where E is not null group by E, G pivot A label E \'Code\', G \'Grade\'", 0), "\u2014")');
  sh.setColumnWidth(1, 160);
  sh.setColumnWidth(7, 160);
}

// Monthly report: pick a month from the dropdown \u2192 category summary
// (KP/K-PVC panels, L/T/U, clips sold+free+packs) plus a per-product table.
// Reads the "Line Items" tab (Category col F, Qty col H, Amount col I).
function kpBuildReport_(ss) {
  var sh = ss.getSheetByName('Report');
  if (!sh) { sh = ss.getSheetByName('Monthly Report'); if (sh) sh.setName('Report'); else sh = ss.insertSheet('Report'); }
  sh.clear();
  sh.setFrozenRows(2);
  sh.getRange('A1').setValue('Report / \u0e23\u0e32\u0e22\u0e07\u0e32\u0e19').setFontWeight('bold').setFontSize(13);

  var tz = ss.getSpreadsheetTimeZone();
  var LI = "'Line Items'!";
  // Grand-total (col P) sums per zone \u2014 same basis as the app + Days/Yearly columns
  // (incl. shipping, after discount, excl. cancelled). Used for Day/Month total.
  var _Zp = KP_ZONES;
  var _sumPday = _Zp.map(function(z){ return "SUMIFS('"+z+"'!$Q:$Q,'"+z+"'!$B:$B,\">=\"&$G$1,'"+z+"'!$B:$B,\"<\"&($G$1+1),'"+z+"'!$C:$C,\"<>Cancelled\")"; }).join('+');
  var _sumPmonth = _Zp.map(function(z){ return "SUMIFS('"+z+"'!$Q:$Q,'"+z+"'!$B:$B,\">=\"&$F$1,'"+z+"'!$B:$B,\"<\"&EDATE($F$1,1),'"+z+"'!$C:$C,\"<>Cancelled\")"; }).join('+');

  // helper (col G): chosen day with time stripped (for the daily block)
  sh.getRange('G1').setFormula('=INT($C$3)').setNumberFormat('yyyy-mm-dd').setFontColor('#bbbbbb');

  // \u2500\u2500 DAILY \u2500\u2500  pick a date in C3
  sh.getRange('A3').setValue('DAILY / \u0e23\u0e32\u0e22\u0e27\u0e31\u0e19').setFontWeight('bold').setFontColor('#1d4ed8');
  sh.getRange('B3').setValue('Day / \u0e27\u0e31\u0e19:').setFontWeight('bold').setHorizontalAlignment('right');
  var today_ = new Date(); today_.setHours(0, 0, 0, 0);
  sh.getRange('C3').setValue(today_).setNumberFormat('yyyy-mm-dd')   // dropdown set after the day list is built
    .setFontWeight('bold').setBackground('#fff7cc').setHorizontalAlignment('center');
  sh.getRange('D3').setFormula('=IFERROR("Day total \u0e3f: "&TEXT(' + _sumPday + ',"#,##0"),"")')
    .setFontWeight('bold').setFontColor('#9a3412');
  kpCatBlock_(sh, 4, '$G$1', '($G$1+1)', LI);          // daily: header row 4, data 5..17

  // \u2500\u2500 MONTHLY \u2500\u2500  pick a month in C19
  var months = [];
  for (var i = 0; i < 36; i++) months.push(Utilities.formatDate(new Date(2026, 5 + i, 1), tz, 'yyyy-MM'));
  sh.getRange('A19').setValue('MONTHLY / \u0e23\u0e32\u0e22\u0e40\u0e14\u0e37\u0e2d\u0e19').setFontWeight('bold').setFontColor('#1d4ed8');
  sh.getRange('B19').setValue('Month / \u0e40\u0e14\u0e37\u0e2d\u0e19:').setFontWeight('bold').setHorizontalAlignment('right');
  sh.getRange('C19').setNumberFormat('@')
    .setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(months, true).build())
    .setValue(Utilities.formatDate(new Date(), tz, 'yyyy-MM'))
    .setFontWeight('bold').setBackground('#fff7cc').setHorizontalAlignment('center');
  sh.getRange('F1').setFormula('=IFERROR(DATEVALUE($C$19&"-01"),DATE(YEAR($C$19),MONTH($C$19),1))')
    .setNumberFormat('yyyy-mm-dd').setFontColor('#bbbbbb');
  sh.getRange('D19').setFormula('=IFERROR("Month total \u0e3f: "&TEXT(' + _sumPmonth + ',"#,##0"),"")')
    .setFontWeight('bold').setFontColor('#9a3412');
  kpCatBlock_(sh, 20, '$F$1', 'EDATE($F$1,1)', LI);    // monthly: header row 20, data 21..33

  // \u2500\u2500 Detailed per-product table for the chosen MONTH (spills at the bottom) \u2500\u2500
  sh.getRange('A35').setValue('Per product (month) / \u0e15\u0e48\u0e2d\u0e2a\u0e34\u0e19\u0e04\u0e49\u0e32').setFontWeight('bold');
  sh.getRange('A36').setFormula(
    '=IFERROR(QUERY(' + LI + 'A2:I,'
    + ' "select E, G, sum(H), sum(I)'
    + ' where B >= date \'"&TEXT($F$1,"yyyy-MM-dd")&"\''
    + ' and B < date \'"&TEXT(EDATE($F$1,1),"yyyy-MM-dd")&"\''
    + ' group by E, G order by sum(I) desc'
    + ' label E \'Code / \u0e23\u0e2b\u0e31\u0e2a\', G \'Grade\', sum(H) \'Qty / \u0e08\u0e33\u0e19\u0e27\u0e19\', sum(I) \'Revenue \u0e3f / \u0e22\u0e2d\u0e14\'",0),'
    + ' "No sales / \u0e44\u0e21\u0e48\u0e21\u0e35\u0e02\u0e49\u0e2d\u0e21\u0e39\u0e25")');
  sh.getRange('A36:D36').setFontWeight('bold').setFontColor('#ffffff').setBackground('#1f2937');
  sh.getRange('C37:D').setNumberFormat('#,##0');

  // \u2500\u2500 DAILY summary: each day of the chosen month + its revenue (cols H\u2013J) \u2500\u2500
  var Z = KP_ZONES, nM = 36, oLast = 5 + nM;
  function sumDay(col, d){ return Z.map(function(z){ return "SUMIFS('"+z+"'!"+col+":"+col+",'"+z+"'!$B:$B,\">=\"&"+d+",'"+z+"'!$B:$B,\"<\"&("+d+"+1),'"+z+"'!$C:$C,\"<>Cancelled\")"; }).join('+'); }
  function cntDay(d){ return Z.map(function(z){ return "COUNTIFS('"+z+"'!$B:$B,\">=\"&"+d+",'"+z+"'!$B:$B,\"<\"&("+d+"+1),'"+z+"'!$C:$C,\"<>Cancelled\")"; }).join('+'); }
  sh.getRange('H3').setValue('Days of month / \u0e23\u0e32\u0e22\u0e27\u0e31\u0e19').setFontWeight('bold').setFontColor('#1d4ed8');
  sh.getRange(4, 8, 1, 3).setValues([['Day / \u0e27\u0e31\u0e19','Revenue \u0e3f','Orders']])
    .setFontWeight('bold').setFontColor('#ffffff').setBackground('#1f2937');
  var darr = [];
  for (var d = 0; d < 31; d++) {
    var rw = 5 + d;
    darr.push([
      '=IF($F$1+' + d + '<EDATE($F$1,1),$F$1+' + d + ',"")',
      '=IF($H' + rw + '="","",' + sumDay('$Q', '$H' + rw) + ')',
      '=IF($H' + rw + '="","",' + cntDay('$H' + rw) + ')'
    ]);
  }
  sh.getRange(5, 8, 31, 3).setFormulas(darr);
  sh.getRange('H5:H35').setNumberFormat('dd.mm');
  sh.getRange('I5:I35').setNumberFormat('#,##0');
  sh.getRange('J5:J35').setNumberFormat('0');
  // day dropdown (C3) = the days of the chosen month (from the list above)
  sh.getRange('C3').setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInRange(sh.getRange('H5:H35'), true).build());

  // \u2500\u2500 YEARLY: all-months money overview (cols N\u2013R) \u2500\u2500
  function sumNC(col, m){ return Z.map(function(z){ return "SUMIFS('"+z+"'!"+col+":"+col+",'"+z+"'!$B:$B,\">=\"&"+m+",'"+z+"'!$B:$B,\"<\"&EDATE("+m+",1),'"+z+"'!$C:$C,\"<>Cancelled\")"; }).join('+'); }
  function cnt(m){ return Z.map(function(z){ return "COUNTIFS('"+z+"'!$B:$B,\">=\"&"+m+",'"+z+"'!$B:$B,\"<\"&EDATE("+m+",1),'"+z+"'!$C:$C,\"<>Cancelled\")"; }).join('+'); }
  sh.getRange('N3').setValue('YEARLY (all months) / \u0e23\u0e32\u0e22\u0e1b\u0e35').setFontWeight('bold').setFontColor('#1d4ed8');
  sh.getRange(4, 14, 1, 5).setValues([['Month / \u0e40\u0e14\u0e37\u0e2d\u0e19','Orders','Revenue \u0e3f','Paid \u0e3f','Outstanding \u0e3f']])
    .setFontWeight('bold').setFontColor('#ffffff').setBackground('#1f2937');
  var mrows = [];
  for (var k = 0; k < nM; k++) mrows.push([new Date(2026, 5 + k, 1)]);
  sh.getRange(6, 14, nM, 1).setValues(mrows).setNumberFormat('yyyy-mm');
  sh.getRange('O6').setFormula('=IFERROR(' + cnt('$N6') + ',0)');
  sh.getRange('P6').setFormula('=IFERROR(' + sumNC('$Q', '$N6') + ',0)');   // Revenue = Total col P
  sh.getRange('Q6').setFormula('=IFERROR(' + sumNC('$R', '$N6') + ',0)');   // Paid = Paid amount col Q
  sh.getRange('R6').setFormula('=P6-Q6');                                   // Outstanding
  sh.getRange('O6:R6').copyTo(sh.getRange('O7:R' + oLast));
  sh.getRange('N5').setValue('TOTAL');
  sh.getRange('O5').setFormula('=SUM(O6:O' + oLast + ')');
  sh.getRange('O5').copyTo(sh.getRange('P5:R5'));
  sh.getRange('N5:R5').setFontWeight('bold').setBackground('#fde9c8');
  sh.getRange('O5:R' + oLast).setNumberFormat('#,##0');
  sh.getRange('O5:O' + oLast).setNumberFormat('0');
  var curM = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=TEXT($N6,"yyyy-mm")=TEXT(TODAY(),"yyyy-mm")')
    .setBackground('#fff7cc').setBold(true)
    .setRanges([sh.getRange('N6:R' + oLast)]).build();
  sh.setConditionalFormatRules([curM]);

  // \u2500\u2500 Zone breakdown \u2014 each has its OWN day / month picker (view any past date) \u2500\u2500
  // Day by zone (cols T:V = 20-22) \u2014 own date picker in V3 (calendar)
  var DZ = 20;
  sh.getRange(3, DZ, 1, 3).setBackground('#fff7cc');
  sh.getRange(3, DZ).setValue('\ud83d\udcc5 Day by zone').setFontWeight('bold').setFontColor('#1d4ed8');
  sh.getRange(3, DZ + 2).setValue(today_).setNumberFormat('yyyy-mm-dd')
    .setDataValidation(SpreadsheetApp.newDataValidation().requireDate().build())
    .setFontWeight('bold').setHorizontalAlignment('center');
  sh.getRange(4, DZ, 1, 3).setValues([['Zone / \u0e42\u0e0b\u0e19', 'Orders', 'Sales \u0e3f']])
    .setFontWeight('bold').setFontColor('#ffffff').setBackground('#1f2937');
  var dzArr = Z.map(function(z){
    return [ z,
      '=COUNTIFS(\'' + z + '\'!$B:$B,">="&$V$3,\'' + z + '\'!$B:$B,"<"&($V$3+1),\'' + z + '\'!$C:$C,"<>Cancelled")',
      '=SUMIFS(\'' + z + '\'!$Q:$Q,\'' + z + '\'!$B:$B,">="&$V$3,\'' + z + '\'!$B:$B,"<"&($V$3+1),\'' + z + '\'!$C:$C,"<>Cancelled")' ];
  });
  sh.getRange(5, DZ, Z.length, 3).setValues(dzArr);
  sh.getRange(5, DZ + 1, Z.length, 1).setNumberFormat('0');
  sh.getRange(5, DZ + 2, Z.length, 1).setNumberFormat('#,##0');

  // Month by zone (cols X:Z = 24-26) \u2014 own month picker in Z3 (dropdown)
  var YZ = 24;
  sh.getRange(3, YZ, 1, 3).setBackground('#fde9c8');
  sh.getRange(3, YZ).setValue('\ud83d\uddd3 Month by zone').setFontWeight('bold').setFontColor('#1d4ed8');
  sh.getRange(3, YZ + 2).setNumberFormat('@')
    .setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(months, true).build())
    .setValue(Utilities.formatDate(new Date(), tz, 'yyyy-MM'))
    .setFontWeight('bold').setHorizontalAlignment('center');
  sh.getRange(4, YZ, 1, 3).setValues([['Zone / \u0e42\u0e0b\u0e19', 'Orders', 'Sales \u0e3f']])
    .setFontWeight('bold').setFontColor('#ffffff').setBackground('#1f2937');
  var mStart = 'DATEVALUE($Z$3&"-01")';
  var mzArr = Z.map(function(z){
    return [ z,
      '=COUNTIFS(\'' + z + '\'!$B:$B,">="&' + mStart + ',\'' + z + '\'!$B:$B,"<"&EDATE(' + mStart + ',1),\'' + z + '\'!$C:$C,"<>Cancelled")',
      '=SUMIFS(\'' + z + '\'!$Q:$Q,\'' + z + '\'!$B:$B,">="&' + mStart + ',\'' + z + '\'!$B:$B,"<"&EDATE(' + mStart + ',1),\'' + z + '\'!$C:$C,"<>Cancelled")' ];
  });
  sh.getRange(5, YZ, Z.length, 3).setValues(mzArr);
  sh.getRange(5, YZ + 1, Z.length, 1).setNumberFormat('0');
  sh.getRange(5, YZ + 2, Z.length, 1).setNumberFormat('#,##0');

  // Widths for the compact zone tables
  sh.setColumnWidth(DZ, 95);  sh.setColumnWidth(DZ + 1, 62); sh.setColumnWidth(DZ + 2, 95);
  sh.setColumnWidth(YZ, 95);  sh.setColumnWidth(YZ + 1, 62); sh.setColumnWidth(YZ + 2, 95);

  // \u2500\u2500 Total per product (all time) \u2014 merged from the old Products tab (cols H\u2013K) \u2500\u2500
  sh.getRange('H38').setValue('Total per product (all time) / \u0e23\u0e27\u0e21\u0e15\u0e48\u0e2d\u0e2a\u0e34\u0e19\u0e04\u0e49\u0e32')
    .setFontWeight('bold').setFontColor('#1d4ed8');
  sh.getRange('H39').setFormula(
    '=IFERROR(QUERY(' + LI + 'A2:I, "select E, G, sum(H), sum(I) where E is not null'
    + ' group by E, G order by sum(H) desc'
    + ' label E \'Code / \u0e23\u0e2b\u0e31\u0e2a\', G \'Grade\', sum(H) \'Total Stk\', sum(I) \'Total \u0e3f\'",0),"\u2014")');
  sh.getRange('H39:K39').setFontWeight('bold').setFontColor('#ffffff').setBackground('#1f2937');
  sh.getRange('J40:K').setNumberFormat('#,##0');

  sh.setColumnWidth(1, 175);
  sh.setColumnWidth(2, 100);
  sh.setColumnWidth(3, 120);
  sh.setColumnWidth(4, 130);
  sh.setColumnWidth(8, 70);    // Days: Day
  sh.setColumnWidth(9, 95);    // Days: Revenue
  sh.setColumnWidth(10, 60);   // Days: Orders
  sh.setColumnWidth(14, 80);   // Yearly: Month
  sh.setColumnWidth(15, 70);   // Yearly: Orders
}

// Category summary block (KP/K-PVC panels, L/T/U, clips) for a date range.
// hr = header row; dS/dE = start/end date refs (cell or expression strings).
function kpCatBlock_(sh, hr, dS, dE, LI) {
  var dr = hr + 1;   // first data row
  function q(cat){ return '=SUMIFS(' + LI + '$H:$H,' + LI + '$F:$F,"' + cat + '",' + LI + '$B:$B,">="&' + dS + ',' + LI + '$B:$B,"<"&' + dE + ')'; }
  function b(cat){ return '=SUMIFS(' + LI + '$I:$I,' + LI + '$F:$F,"' + cat + '",' + LI + '$B:$B,">="&' + dS + ',' + LI + '$B:$B,"<"&' + dE + ')'; }
  sh.getRange(hr, 1).setValue('Category / \u0e2b\u0e21\u0e27\u0e14').setFontWeight('bold');
  sh.getRange(hr, 2).setValue('Qty / \u0e08\u0e33\u0e19\u0e27\u0e19').setFontWeight('bold');
  sh.getRange(hr, 3).setValue('Baht \u0e3f').setFontWeight('bold');
  sh.getRange(hr, 1, 1, 3).setFontColor('#ffffff').setBackground('#1f2937');
  var rKP=dr, rKPVC=dr+1, rL=dr+3, rT=dr+4, rU=dr+5, rCS=dr+7, rCSp=dr+8, rFP=dr+9, rFG=dr+10, rGA=dr+11;
  var data = [
    ['KP (panels)',             q('KP'),                  b('KP')],
    ['K-PVC (panels)',          q('K-PVC'),               b('K-PVC')],
    ['>> Total panels',         '=B'+rKP+'+B'+rKPVC,      '=C'+rKP+'+C'+rKPVC],
    ['L-Corner',                q('L'),                   b('L')],
    ['H-Profile',                  q('T'),                   b('T')],
    ['U-Trim',                  q('U'),                   b('U')],
    ['>> Total L + T + U',      '=B'+rL+'+B'+rT+'+B'+rU,  '=C'+rL+'+C'+rT+'+C'+rU],
    ['Clips sold (packs)',      q('Clip sold'),           b('Clip sold')],
    ['  = sold pcs (x95)',      '=B'+rCS+'*95',           null],
    ['Clips free /panel (pcs)', q('Clip free/panel'),     null],
    ['Clips free gift (pcs)',   q('Clip free gift'),      null],
    ['>> Given away (pcs)',     '=B'+rFP+'+B'+rFG,        null],
    ['>> Total used (pcs)',     '=B'+rCSp+'+B'+rGA,       null],
    ['\u0e23\u0e27\u0e21\u0e21\u0e39\u0e25\u0e04\u0e48\u0e32\u0e2a\u0e34\u0e19\u0e04\u0e49\u0e32 (\u0e44\u0e21\u0e48\u0e23\u0e27\u0e21\u0e04\u0e48\u0e32\u0e2a\u0e48\u0e07/\u0e2a\u0e48\u0e27\u0e19\u0e25\u0e14) \u00b7 Goods value only', null, '=C'+(dr+2)+'+C'+(dr+6)]
  ];
  for (var i = 0; i < data.length; i++) {
    var rr = dr + i;
    sh.getRange(rr, 1).setValue(data[i][0]);
    if (data[i][1]) sh.getRange(rr, 2).setFormula(data[i][1]);
    if (data[i][2]) sh.getRange(rr, 3).setFormula(data[i][2]);
  }
  sh.getRange(dr, 2, 14, 2).setNumberFormat('#,##0');
  [dr+2, dr+6, dr+11, dr+12].forEach(function(rr){ sh.getRange(rr, 1, 1, 3).setFontWeight('bold').setBackground('#eef2ff'); });
  // Goods-value total (product value only, excl. shipping/discount)
  sh.getRange(dr+13, 1, 1, 3).setFontWeight('bold').setBackground('#fde68a').setFontColor('#92400e');
}

// Pre-Orders tab \u2014 snapshot of the app's preOrders node (pulled from Firebase).
function kpBuildPreOrders_(ss) {
  var sh = ss.getSheetByName('Pre Orders') || ss.insertSheet('Pre Orders');
  var H = ['Pre-ID', 'Status', 'Zone / \u0e42\u0e0b\u0e19', 'Customer / \u0e25\u0e39\u0e01\u0e04\u0e49\u0e32', 'Phone / \u0e40\u0e1a\u0e2d\u0e23\u0e4c',
           'Contact / \u0e0a\u0e48\u0e2d\u0e07\u0e17\u0e32\u0e07', 'Address / \u0e17\u0e35\u0e48\u0e2d\u0e22\u0e39\u0e48', 'Maps', 'Products / \u0e2a\u0e34\u0e19\u0e04\u0e49\u0e32',
           'Notes / \u0e42\u0e19\u0e49\u0e15', 'Created by / \u0e42\u0e14\u0e22', 'Created / \u0e2a\u0e23\u0e49\u0e32\u0e07\u0e40\u0e21\u0e37\u0e48\u0e2d', 'Converted to', 'Cancel reason'];
  kpHeader_(sh, H);
  var po = kpFetchFb_('preOrders');
  var rows = Object.keys(po).map(function(id){
    var p = po[id] || {};
    return [p.id || id, p.status || '', p.zone || '', p.customer || '', p.phone || '',
            p.contact || '', p.address || '', p.location || '', kpLiStr_(p.lineItems),
            p.notes || '', p.createdBy || '', p.createdAt ? new Date(p.createdAt) : '',
            p.convertedId || '', p.cancelReason || ''];
  });
  rows.sort(function(a, b){ return (b[11] ? b[11].getTime() : 0) - (a[11] ? a[11].getTime() : 0); });
  kpFill_(sh, rows, H.length);
  sh.getRange('L2:L').setNumberFormat('yyyy-mm-dd hh:mm');
  sh.setColumnWidth(4, 160); sh.setColumnWidth(7, 220); sh.setColumnWidth(9, 220);
  // red tint for cancelled pre-orders
  var rule = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=$B2="cancelled"').setBackground('#fde7e9')
    .setRanges([sh.getRange('A2:N2000')]).build();
  sh.setConditionalFormatRules([rule]);
}

// Customers tab + Blocklist tab \u2014 snapshot of customerMeta (pulled from Firebase).
function kpBuildCustomers_(ss) {
  var cm = kpFetchFb_('customerMeta');
  var cs = ss.getSheetByName('Customers') || ss.insertSheet('Customers');
  var H = ['Phone / \u0e40\u0e1a\u0e2d\u0e23\u0e4c', 'Name / \u0e0a\u0e37\u0e48\u0e2d', 'Address / \u0e17\u0e35\u0e48\u0e2d\u0e22\u0e39\u0e48', 'Note / \u0e42\u0e19\u0e49\u0e15',
           'Blocked? / \u0e1a\u0e25\u0e47\u0e2d\u0e01', 'Block reason / \u0e40\u0e2b\u0e15\u0e38\u0e1c\u0e25', 'Maps / Geo', 'Delete? / \u0e25\u0e1a'];
  kpHeader_(cs, H);
  var rows = [];
  Object.keys(cm).forEach(function(k){
    var m = cm[k] || {};
    var geo = (m.geo && typeof m.geo.lat === 'number') ? (m.geo.lat + ',' + m.geo.lng) : (m.loc || '');
    rows.push([k, m.name || '', m.address || '', m.note || '', m.blocked ? 'YES' : '', m.blockReason || '', geo]);
  });
  // blocked customers first (the in-sheet blocklist), then by name
  rows.sort(function(a, b){
    var ba = a[4] === 'YES' ? 0 : 1, bb = b[4] === 'YES' ? 0 : 1;
    if (ba !== bb) return ba - bb;
    return String(a[1]).localeCompare(String(b[1]));
  });
  kpFill_(cs, rows, 7);                          // write A\u2013G (data); H is the checkbox
  cs.getRange('H2:H').clearDataValidations();    // drop old checkboxes before re-adding
  if (rows.length) cs.getRange(2, 8, rows.length, 1).insertCheckboxes();
  cs.setColumnWidth(2, 160); cs.setColumnWidth(3, 240); cs.setColumnWidth(8, 70);
  var redRule = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=$E2="YES"').setBackground('#fde7e9')
    .setRanges([cs.getRange('A2:H2000')]).build();
  cs.setConditionalFormatRules([redRule]);
}

// Delete the customers whose "Delete?" checkbox (col H) is ticked \u2014 removes
// customerMeta/<phone> from Firebase, then refreshes the tab. Order history is
// NOT touched (that lives in the order data, not customerMeta).
function kpDeleteCheckedCustomers() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var ui = SpreadsheetApp.getUi();
  var sh = ss.getSheetByName('Customers');
  if (!sh || sh.getLastRow() < 2) { ss.toast('No customers', 'KP', 4); return; }
  var vals = sh.getRange(2, 1, sh.getLastRow() - 1, 8).getValues();
  var toDel = [];
  for (var i = 0; i < vals.length; i++) {
    if (vals[i][7] === true && String(vals[i][0]).trim()) toDel.push(String(vals[i][0]).trim());
  }
  if (!toDel.length) { ss.toast('Tick the "Delete?" box on the rows to remove first.', 'KP', 5); return; }
  if (ui.alert('Delete ' + toDel.length + ' customer(s)?',
      toDel.join('\n') + '\n\n(Order history is kept \u2014 only the saved customer entry is removed.)',
      ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var ok = 0;
  toDel.forEach(function(phone){
    try {
      var r = UrlFetchApp.fetch(KP_FB + 'customerMeta/' + encodeURIComponent(phone) + '.json' + kpFbAuth_(),
        { method: 'delete', muteHttpExceptions: true });
      if (r.getResponseCode() === 200) ok++;
    } catch (e) {}
  });
  kpBuildCustomers_(ss);
  ss.toast('Deleted ' + ok + ' / ' + toDel.length + ' customer(s)', 'KP', 6);
}


// === APP -> SHEET RECEIVER (doPost / upsert / Line Items) ===

/**
 * KP Wallpanel Order \u2014 App \u2192 Sheet receiver (NEW master sheet)
 * ------------------------------------------------------------------
 * Lives in the "KP Wallpanel Order" spreadsheet (same Apps Script
 * project as master-build.gs). Paste as a new file, then:
 *   Deploy \u2192 New deployment \u2192 Web app \u2192 Execute as: Me \u2192
 *   Who has access: Anyone \u2192 copy the /exec URL \u2192
 *   paste it into index.html  var SHEETS_WEBAPP_URL = '...'
 *
 * One row per order, upserted by Order No (col A) into the order's
 * zone tab. Writes all 38 columns A\u2013AL (Outstanding col Q is a value,
 * not a formula). Column order/headers must match master-build.gs.
 */

var TOKEN = 'kp-7h3x9q2'; // must equal SHEETS_TOKEN in index.html

// Column order (index = column \u2212 1). 38 columns A\u2013AL. MUST match KP_HEADERS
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

// \u2500\u2500 Line Items (one row per product line, for the Products report) \u2500\u2500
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
