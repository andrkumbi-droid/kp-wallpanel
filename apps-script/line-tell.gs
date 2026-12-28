/**
 * KP Wallpanel — new reports ("แจ้ง" button) to André's phone, over LINE.
 *
 * Second file in the Apps Script project "KP Wallpanel LINE Bot". Code.gs calls it in two
 * places (see line-bot.gs): doPost → tellReport(), handleEvent → tellLink().
 * The LINE token stays in Code.gs (LINE_TOKEN), never in this repo.
 *
 * REQUEST (POST, text/plain JSON):  { "action":"tell", "id":"<report id>", "token":"<Firebase ID token>" }
 * The caller sends no text. This script reads the report from the database with the caller's own
 * sign-in and only sends what really stands there, each step once, to one fixed person.
 *
 * SETUP (once): run tellSetup(), it logs the bot name and a code. André sends that code to the
 * bot in LINE; from then on his LINE account gets the messages. tellTest() sends one to try it.
 */
var TELL_DB   = 'https://kp-wallpanel-default-rtdb.asia-southeast1.firebasedatabase.app';
var TELL_APP  = 'https://andrkumbi-droid.github.io/kp-wallpanel/';
var TELL_TR   = 'https://script.google.com/macros/s/AKfycbwW91FhwTI61HMSpONi92Fk34C9x-wIHBoTDg6g0tu1YgnCRkR_nSogk7pPpiYIS_crkg/exec';   // KP Translate
var TELL_DAY  = 40;                 // messages a day, so nobody can use up the free 300 a month at once
var TELL_ASK  = false;              // the old question part of the bot (Code.gs). Off: it would answer anybody who adds the bot, and with old numbers
var TELL_KIND = { urgent: 'DRINGEND, kann nicht weiterarbeiten', broken: 'Etwas ist kaputt', change: 'Änderungswunsch', ask: 'Frage' };

function tellOut(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function tellReport(p) {
  try {
    var id = String(p.id || ''), token = String(p.token || ''), props = PropertiesService.getScriptProperties(), to = props.getProperty('TELL_TO');
    if (!/^-[\w-]{10,40}$/.test(id)) return { error: 'id' };
    if (token.length < 100 || token.length > 4000 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return { error: 'login' };
    if (!to) return { error: 'not connected' };
    var q = UrlFetchApp.fetch(TELL_DB + '/v2/reports/' + id + '.json?auth=' + token, { muteHttpExceptions: true });
    if (q.getResponseCode() !== 200) return { error: 'login' };
    var r = JSON.parse(q.getContentText() || 'null');
    if (!r || typeof r !== 'object') return { error: 'no report' };
    if (!r.unBoss || !(r.last > Date.now() - 2 * 864e5)) return { ok: true, sent: false };   // already read, or old

    var ok = tellBook(props, id + '_' + r.last);
    if (ok !== true) return ok === 'twice' ? { ok: true, sent: false } : { error: ok };
    var code = tellPush(to, tellText(id, r));
    if (code !== 200) { CacheService.getScriptCache().remove('t' + id + '_' + r.last); return { error: 'line ' + code }; }
    return { ok: true, sent: true };
  } catch (e) { return { error: 'script' }; }
}

// Each step of a report once, and not more than TELL_DAY a day.
function tellBook(props, step) {
  var lock = LockService.getScriptLock(); if (!lock.tryLock(8000)) return 'busy';
  try {
    var c = CacheService.getScriptCache(), d = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd'), v = {};
    if (c.get('t' + step)) return 'twice';
    try { v = JSON.parse(props.getProperty('TELL_USE') || '{}') || {}; } catch (e) {}
    if (v.d !== d) v = { d: d, n: 0 };
    if (v.n >= TELL_DAY) return 'day limit';
    v.n++; props.setProperty('TELL_USE', JSON.stringify(v)); c.put('t' + step, '1', 21600);
    return true;
  } finally { lock.releaseLock(); }
}

// What André reads. The newest words of the person who reported, with an English translation.
function tellText(id, r) {
  var m = r.msgs || {}, own = Object.keys(m).map(function (k) { return m[k] || {}; }).filter(function (x) { return x.by === r.by && x.t; }).sort(function (a, b) { return (a.at || 0) - (b.at || 0); }), last = own[own.length - 1];
  var t = tellCut(last ? last.t : r.text, 500), n = r.no ? ' Nr. ' + (+r.no) : '';
  var head = r.ai === 'up' ? 'Frage' + n + ', die KI gibt sie an dich weiter' : r.ai === 'fail' ? 'Frage' + n + ', die KI konnte nicht antworten' : last ? 'Neue Antwort zu Meldung' + n : 'Neue Meldung' + n;
  if (!last && r.ai !== 'up' && r.ai !== 'fail') head += ': ' + (TELL_KIND[r.type] || TELL_KIND.change);
  else if (r.type === 'urgent') head = 'DRINGEND. ' + head;
  var out = [head, tellCut(r.byName, 40) + ' · ' + tellCut(r.pageName || r.page, 80), '', t || '(nur ein Bild)'];
  if (/[\u0E00-\u0E7F\u1000-\u109F]/.test(t)) { var en = tellEnglish(t); if (en) out.push('', '→ ' + en); }
  if (!last && r.pics) out.push('', r.pics > 1 ? (+r.pics) + ' Bilder dabei' : '1 Bild dabei');
  out.push('', TELL_APP + '?rep=' + id + '&openExternalBrowser=1');
  return out.join('\n');
}
function tellCut(s, n) { s = String(s == null ? '' : s).trim(); return s.length > n ? s.slice(0, n) + ' …' : s; }
function tellEnglish(t) {
  try { return tellCut(JSON.parse(UrlFetchApp.fetch(TELL_TR, { method: 'post', contentType: 'text/plain', payload: JSON.stringify({ text: t, target: 'en' }), muteHttpExceptions: true }).getContentText()).text, 600); } catch (e) { return ''; }
}
function tellPush(to, text) {
  return UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + LINE_TOKEN }, payload: JSON.stringify({ to: to, messages: [{ type: 'text', text: text }] }) }).getResponseCode();
}

// ── connect André's LINE account ──
// True = done, the old question part does not get the message.
function tellLink(ev) {
  var props = PropertiesService.getScriptProperties(), c = {}, t = String(((ev || {}).message || {}).text || '').trim(), u = ((ev || {}).source || {}).userId;
  if (!/^KP-\d{6}$/i.test(t)) {
    if (TELL_ASK) return false;
    if (u && u === props.getProperty('TELL_TO')) reply(ev.replyToken, [textMsg('Hier kommen nur Meldungen aus der KP-App an. Antworten kannst du in der App.')]);
    return true;
  }
  try { c = JSON.parse(props.getProperty('TELL_CODE') || '{}') || {}; } catch (e) {}
  if (!c.code) return true;
  if (!(c.till > Date.now()) || c.tries >= 20) { props.deleteProperty('TELL_CODE'); return true; }
  if (t.toUpperCase() !== c.code || !/^U[0-9a-f]{32}$/.test(u || '')) { c.tries = (c.tries || 0) + 1; props.setProperty('TELL_CODE', JSON.stringify(c)); return true; }
  props.setProperty('TELL_TO', u); props.deleteProperty('TELL_CODE');
  reply(ev.replyToken, [textMsg('Verbunden. Neue Meldungen aus der KP-App kommen ab jetzt hier an.')]);
  return true;
}
function tellGet(path) { var r = UrlFetchApp.fetch('https://api.line.me/v2/bot/' + path, { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + LINE_TOKEN } }); return r.getResponseCode() + ' ' + r.getContentText().slice(0, 300); }
function tellSetup() {
  var code = 'KP-' + String(100000 + parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 8), 16) % 900000);
  PropertiesService.getScriptProperties().setProperty('TELL_CODE', JSON.stringify({ code: code, till: Date.now() + 7 * 864e5, tries: 0 }));
  Logger.log('Bot: ' + tellGet('info')); Logger.log('Webhook: ' + tellGet('channel/webhook/endpoint'));
  Logger.log('Limit: ' + tellGet('message/quota') + ' used: ' + tellGet('message/quota/consumption')); Logger.log('Code: ' + code);
}
// What is set and what the old question part of the bot could read. Shows no values.
function tellState() {
  var p = PropertiesService.getScriptProperties(), o = fbGet('orders');
  Logger.log('connected: ' + !!p.getProperty('TELL_TO') + ', database secret set: ' + !!FIREBASE_SECRET + ', orders readable: ' + (o && !o.error ? Object.keys(o).length : 'no') + ', people in USERS: ' + Object.keys(USERS).length);
}
function tellTest() {
  var to = PropertiesService.getScriptProperties().getProperty('TELL_TO');
  Logger.log(to ? 'LINE: ' + tellPush(to, 'Test. So kommen neue Meldungen aus der KP-App bei dir an.') : 'not connected yet');
}
