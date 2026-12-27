/**
 * KP Wallpanel — CT settlement reader (Claude vision) + chat translator.
 *
 * WHAT IT DOES
 *   The shipper "CT" sends us a screenshot of their settlement sheet (one row per
 *   delivery: their bill no, our order no, what we owe them, the COD they collected,
 *   their 2 % cut, the payout) plus a bank-transfer slip for the payout total.
 *   This Web App takes both pictures and returns them as clean JSON so the app can
 *   compare every line against our own orders.
 *
 *   It ALSO still answers the old chat-translate request, so this file can simply
 *   replace `translate.gs` in the SAME Apps Script project — then the existing
 *   /exec URL keeps working for the chat and serves the CT reader too.
 *
 * SETUP
 *   1. Apps Script project (any project that may hold the key) → paste this file.
 *      • Replacing translate.gs?  Delete translate.gs first — two files cannot both
 *        define doPost().  Chat translation keeps working, same URL, nothing else to do.
 *      • New project?  Deploy separately (step 3) and paste the new URL into
 *        index.html → var KP_CT_OCR_URL.
 *   2. Project Settings → Script properties:  ANTHROPIC_API_KEY = sk-ant-...
 *      (NEVER commit the key to the repo.)
 *   3. Deploy → New deployment → Web app → Execute as ME, Access: "Anyone".
 *
 * REQUEST  (POST, text/plain JSON body)
 *   { "action":"ctocr", "sheet":"<data-url or bare base64 JPEG>", "slip":"<optional>" }
 *   { "action":"slipread", "slip":"<data-url or bare base64 JPEG>" }  ← ONE slip → amount
 *   { "action":"ask", "token":"<Firebase ID token>", "system":"...", "tools":[...], "messages":[...] }  ← AI helper, one step
 *   { "text":"...", "target":"th"|"my"|"en" }                      ← chat translate
 *
 * RESPONSE
 *   { "rows":[ {...} ], "totals":{...}, "slip":{...} }   or   { "error":"..." }
 *   slipread: { "amount":5482, "fee":0, "date":"2026-08-17", "ref":"...", "from":"...", "to":"..." }
 */

var KP_TR_MODEL  = 'claude-haiku-4-5-20251001'; // chat lines: fast + cheap
var KP_OCR_MODEL = 'claude-opus-5';             // settlement sheet: accuracy matters
var KP_SLIP_MODEL= 'claude-haiku-4-5-20251001'; // one number off one slip: fast + cheap
// Thinking depth for the OCR call. 'low' keeps the round trip inside Apps Script's
// UrlFetchApp timeout; raise to 'medium' if a sheet is ever read sloppily.
var KP_OCR_EFFORT = 'low';

function doPost(e) { return _kpHandle(e); }
function doGet(e)  { return _kpHandle(e); }   // ?text=..&target=.. for a quick browser test

function _kpHandle(e) {
  try {
    var p = {};
    if (e && e.postData && e.postData.contents) {
      try { p = JSON.parse(e.postData.contents); } catch (err) { p = {}; }
    }
    if (e && e.parameter) {
      if (p.action == null && e.parameter.action) p.action = e.parameter.action;
      if (p.text   == null && e.parameter.text)   p.text   = e.parameter.text;
      if (p.target == null && e.parameter.target) p.target = e.parameter.target;
    }
    if (p.action === 'ctocr')    return _json(_ctOcr(p));
    if (p.action === 'slipread') return _json(_slipRead(p));
    if (p.action === 'say')      return _json(_sayTh(p));
    if (p.action === 'ask')      return _json(_ask(p));
    if (p.action === 'ping')  return _json({ ok: true, ctocr: true, slipread: true, say: true, ask: 1 });
    return _json(_translate(p));
  } catch (err) {
    return _json({ error: String(err) });
  }
}

// ── CT SETTLEMENT SHEET + SLIP ─────────────────────────────────────────────
function _ctOcr(p) {
  var key = PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY');
  if (!key) return { error: 'ANTHROPIC_API_KEY not set' };

  var sheetImg = _imgBlock(p.sheet);
  if (!sheetImg) return { error: 'no sheet image' };
  var slipImg = _imgBlock(p.slip);

  var content = [sheetImg];
  if (slipImg) content.push(slipImg);
  content.push({ type: 'text', text: slipImg ? CT_ASK_BOTH : CT_ASK_SHEET });

  var res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    payload: JSON.stringify({
      model: KP_OCR_MODEL,
      max_tokens: 8000,
      system: CT_SYSTEM,
      output_config: { effort: KP_OCR_EFFORT, format: { type: 'json_schema', schema: CT_SCHEMA } },
      messages: [{ role: 'user', content: content }]
    })
  });

  var code = res.getResponseCode();
  var body = {};
  try { body = JSON.parse(res.getContentText() || '{}'); } catch (err) { body = {}; }
  if (code !== 200) return { error: 'api ' + code + ': ' + ((body.error && body.error.message) || '') };
  if (body.stop_reason === 'refusal') return { error: 'refused' };

  // Thinking blocks come first — join every TEXT block, never read content[0] blindly.
  var out = _joinText(body);
  if (!out) return { error: 'empty answer' };
  var parsed;
  try { parsed = JSON.parse(out); } catch (err) { return { error: 'bad json from model' }; }
  parsed.rows = parsed.rows || [];
  return parsed;
}

function _joinText(body) {
  var blocks = (body && body.content) || [];
  var parts = [];
  for (var i = 0; i < blocks.length; i++) {
    if (blocks[i] && blocks[i].type === 'text' && blocks[i].text) parts.push(blocks[i].text);
  }
  return parts.join('').trim();
}

// Accepts a data-URL ("data:image/jpeg;base64,...") or bare base64.
function _imgBlock(s) {
  s = (s || '').toString();
  if (!s) return null;
  var media = 'image/jpeg', data = s;
  var m = s.match(/^data:([^;]+);base64,(.*)$/);
  if (m) { media = m[1]; data = m[2]; }
  if (data.length < 100) return null;
  return { type: 'image', source: { type: 'base64', media_type: media, data: data } };
}

var CT_SYSTEM =
  'You transcribe Thai logistics paperwork into JSON. You are precise with digits and never invent a row. ' +
  'Read only what is printed; if a cell is empty or unreadable use "" for text and 0 for numbers.';

var CT_COLS =
  'The picture is a settlement sheet from the Thai carrier "CT". Columns, left to right:\n' +
  '1 เลขที่บิล   = CT\'s own bill number (e.g. CT690710776) -> ctBill\n' +
  '2 วันที่ออกบิล = bill date, printed d/M/yyyy in the Gregorian year -> billDate (ISO yyyy-mm-dd)\n' +
  '3 ผู้รับสินค้า = OUR order number followed by the customer name, e.g. "#110 คุณดวงใจ นิยาย".\n' +
  '     Split it: the leading token (#110, #3-047, 4-049 ...) -> orderId (keep the digits and any dash,\n' +
  '     drop the "#"), the rest -> customer.\n' +
  '4 ผู้ส่งสินค้า = the sender (our staff) -> sender\n' +
  '5 จ.น.ชิ้นรวม = number of cartons -> qty\n' +
  '6 จำนวนเงิน   = the freight WE pay CT for this delivery -> shipAmount\n' +
  '7 จังหวัด      = province -> province\n' +
  '8 COD         = the amount the customer pays, collected by CT for us -> cod\n' +
  '9 2%          = CT\'s commission rate in percent -> feePct\n' +
  '10 หักเปอร์เซ็น = the commission in baht -> fee\n' +
  '11 คงเหลือ     = COD minus commission = what CT pays out to us -> net\n\n' +
  'The LAST line is a bold totals line, not a delivery: put it in "totals", never in "rows".\n' +
  'Numbers are printed with a comma as thousands separator and a dot as decimal point ' +
  '("13,673.00" = 13673.00). Return plain numbers without separators.';

var CT_SLIP =
  '\n\nThe second picture is a Thai bank transfer slip (the payout for this sheet). Read:\n' +
  'จำนวน (amount, baht) -> slip.amount ; ค่าธรรมเนียม (fee) -> slip.fee ;\n' +
  'เลขที่รายการ (transaction reference) -> slip.ref ; the date+time at the top -> slip.date.\n' +
  'Slip dates use the Buddhist era in short form ("5 ส.ค. 69" = 5 August 2569 BE = 2026-08-05):\n' +
  'subtract 543 from the Buddhist year and output ISO yyyy-mm-dd.\n' +
  'slip.from = the account the money came from, slip.to = the receiver.';

var CT_ASK_SHEET = CT_COLS + '\n\nThere is no slip picture: return slip with amount 0 and empty strings.';
var CT_ASK_BOTH  = CT_COLS + CT_SLIP;

var _num = { type: 'number' };
var _str = { type: 'string' };
var CT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['rows', 'totals', 'slip'],
  properties: {
    rows: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['ctBill', 'billDate', 'orderId', 'customer', 'sender', 'qty',
                   'shipAmount', 'province', 'cod', 'feePct', 'fee', 'net'],
        properties: {
          ctBill: _str, billDate: _str, orderId: _str, customer: _str, sender: _str,
          qty: _num, shipAmount: _num, province: _str,
          cod: _num, feePct: _num, fee: _num, net: _num
        }
      }
    },
    totals: {
      type: 'object',
      additionalProperties: false,
      required: ['qty', 'shipAmount', 'cod', 'fee', 'net'],
      properties: { qty: _num, shipAmount: _num, cod: _num, fee: _num, net: _num }
    },
    slip: {
      type: 'object',
      additionalProperties: false,
      required: ['amount', 'fee', 'date', 'ref', 'from', 'to'],
      properties: { amount: _num, fee: _num, date: _str, ref: _str, from: _str, to: _str }
    }
  }
};

// ── ONE TRANSFER SLIP → amount ─────────────────────────────────────────────
// Used by the app right after a slip photo is uploaded: it reads the baht
// amount so the app can say it out loud in Thai. Small + fast on purpose —
// one picture, one tiny JSON, Haiku instead of Opus.
var SLIP_SYSTEM =
  'You read Thai bank transfer slips. You are precise with digits and never invent a number.';
var SLIP_ASK =
  'The picture is a Thai bank transfer slip (K PLUS, SCB Easy, Krungthai NEXT, TrueMoney, ...).\n' +
  'Read ONLY what is printed:\n' +
  'จำนวน / จำนวนเงิน  = the transferred amount in baht -> amount\n' +
  'ค่าธรรมเนียม        = fee (0 when none) -> fee\n' +
  'เลขที่รายการ / รหัสอ้างอิง = transaction reference -> ref ("" when none)\n' +
  'the sender line -> from ; the receiver line -> to\n' +
  'the date + time at the top -> date. Slip dates use the Buddhist era in short form\n' +
  '("17 ส.ค. 69" = 17 August 2569 BE = 2026-08-17): subtract 543 and output ISO yyyy-mm-dd.\n' +
  'Amounts print a comma as thousands separator and a dot as decimal point\n' +
  '("5,482.00" = 5482.00) — return a plain number without separators.\n' +
  'If the picture is not a transfer slip, or the amount is unreadable, return amount 0.';
var SLIP_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['amount', 'fee', 'date', 'ref', 'from', 'to'],
  properties: { amount: _num, fee: _num, date: _str, ref: _str, from: _str, to: _str }
};

function _slipRead(p) {
  var key = PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY');
  if (!key) return { error: 'ANTHROPIC_API_KEY not set' };

  var img = _imgBlock(p.slip || p.img || p.sheet);
  if (!img) return { error: 'no slip image' };

  var res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    payload: JSON.stringify({
      model: KP_SLIP_MODEL,
      max_tokens: 512,
      system: SLIP_SYSTEM,
      // No `effort` here on purpose: Haiku 4.5 rejects the effort parameter,
      // it only accepts the json_schema format.
      output_config: { format: { type: 'json_schema', schema: SLIP_SCHEMA } },
      messages: [{ role: 'user', content: [img, { type: 'text', text: SLIP_ASK }] }]
    })
  });

  var code = res.getResponseCode();
  var body = {};
  try { body = JSON.parse(res.getContentText() || '{}'); } catch (err) { body = {}; }
  if (code !== 200) return { error: 'api ' + code + ': ' + ((body.error && body.error.message) || '') };
  if (body.stop_reason === 'refusal') return { error: 'refused' };

  var out = _joinText(body);
  if (!out) return { error: 'empty answer' };
  try { return JSON.parse(out); } catch (err) { return { error: 'bad json from model' }; }
}

// ── THAI SPEECH: text → mp3 (female voice) ─────────────────────────────────
// The app says the slip / delivery amount out loud in Thai. Windows only ships a
// MALE Thai voice, and Google's tts endpoint refuses requests that come straight
// from a browser — from here (server side) it answers fine, so this relay is what
// gets a female voice onto the office PC. Answers { mp3: "<base64>" }.
// Not an official API: if it ever stops answering, the app falls back to the
// syllable clips it ships in snd/th/, so nothing breaks — it just sounds flatter.
function _sayTh(p) {
  // The app sends the sentence as `say`, NOT as `text`: a deployment that
  // predates this action then falls through to the chat translator, which
  // answers {error:'no text'} at once instead of paying for a translation.
  var text = (p.say || p.text || '').toString().trim();
  if (!text) return { error: 'no text' };
  if (text.length > 200) text = text.slice(0, 200);

  // Amounts repeat (slip upload + delivery confirm of the same order), so keep
  // each rendering for 6 h — a cache hit answers in well under a second.
  var cache = CacheService.getScriptCache();
  var key = 'tts_' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, text, Utilities.Charset.UTF_8));
  var hit = null;
  try { hit = cache.get(key); } catch (err) { hit = null; }
  if (hit) return { mp3: hit, cached: true };

  var res = UrlFetchApp.fetch(
    'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=th&q=' + encodeURIComponent(text),
    { muteHttpExceptions: true, followRedirects: true,
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' } });
  if (res.getResponseCode() !== 200) return { error: 'tts ' + res.getResponseCode() };

  var b64 = Utilities.base64Encode(res.getBlob().getBytes());
  if (b64.length < 500) return { error: 'tts empty' };
  try { if (b64.length < 95000) cache.put(key, b64, 21600); } catch (err) {}   // 100 KB per cache entry
  return { mp3: b64 };
}

// ── CHAT TRANSLATE (unchanged behaviour of the old translate.gs) ───────────
function _translate(p) {
  var text = (p.text || '').toString().trim();
  var target = (p.target || 'th').toString().toLowerCase();
  if (!text) return { error: 'no text' };
  if (text.length > 2000) text = text.slice(0, 2000);

  var key = PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY');
  if (!key) return { error: 'ANTHROPIC_API_KEY not set' };

  var langName = target === 'my' ? 'Burmese (Myanmar)' : target === 'en' ? 'English' : 'Thai';
  var sys = 'You are a translation engine for a warehouse/logistics team chat. '
    + 'Translate the user message into ' + langName + '. '
    + 'Keep it natural and casual, preserve numbers, order codes (e.g. 2-028, #027, KP065), '
    + 'product codes and emoji unchanged. Output ONLY the translation, no quotes, no notes, '
    + 'no romanization. If the text is already in ' + langName + ', return it unchanged.';

  var res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    payload: JSON.stringify({
      model: KP_TR_MODEL, max_tokens: 1024, system: sys,
      messages: [{ role: 'user', content: text }]
    })
  });

  var code = res.getResponseCode();
  var body = JSON.parse(res.getContentText() || '{}');
  if (code !== 200) return { error: 'api ' + code + ': ' + ((body.error && body.error.message) || '') };
  return { text: _joinText(body) };
}

// ── AI HELPER ("Question" in the report window) ────────────────────────────
// One step of the conversation. The app holds the instructions, looks things up
// itself (read only, only what the person may see) and calls again with the result.
// This script only: checks that the caller is signed in to the KP app, fixes the
// model, and stops at the monthly budget. No KP data is read or stored here.
var KP_ASK_DB     = 'https://kp-wallpanel-default-rtdb.asia-southeast1.firebasedatabase.app';
// US$ per million tokens (in, out, cache read) and what a prompt above 100,000 tokens costs more.
// The model is chosen here (Script property ASK_MODEL, else the first one), never by the caller.
var KP_ASK_MODELS = { 'claude-haiku-5-5': [0.10, 0.50, 0.01, 5], 'claude-sonnet-5-6': [2, 10, 0.10, 1] };
var KP_ASK_MONTH  = 20;                     // US$ per month, then the helper pauses
var KP_ASK_DAY    = 1500;                   // calls per day, everybody together (a question needs 1 to 6)
var KP_ASK_DEV    = 300;                    // calls per device in 6 hours
var KP_ASK_OUT    = 4000;                   // tokens per answer
var KP_ASK_CHARS  = 240000;                 // text of one call, instructions included
var KP_ASK_PICS   = 1200000;                // pictures of one call, base64

function _ask(p) {
  var uid = _askUser(p.token);
  if (!uid) return { error: 'login' };
  var msgs = _askClean(p.messages), tools = _askTools(p.tools), system = String(p.system || '');
  if (!msgs) return { error: 'messages' };
  var props = PropertiesService.getScriptProperties(), model = props.getProperty('ASK_MODEL') === 'claude-sonnet-5-6' ? 'claude-sonnet-5-6' : 'claude-haiku-5-5', price = KP_ASK_MODELS[model];
  var body = { model: model, max_tokens: KP_ASK_OUT, output_config: { effort: p.effort === 'low' || p.effort === 'high' ? p.effort : 'medium' },
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    messages: msgs.list, cache_control: { type: 'ephemeral' } };
  if (tools.length) body.tools = tools;
  var chars = system.length + JSON.stringify(tools).length + msgs.chars;
  if (chars > KP_ASK_CHARS || msgs.pics > KP_ASK_PICS) return { error: 'too long' };

  var key = props.getProperty('ANTHROPIC_API_KEY');
  if (!key) return { error: 'ANTHROPIC_API_KEY not set' };
  // Booked before the call at the highest price it can have, corrected afterwards. So calls
  // at the same moment cannot pass the limit together, and a call that breaks off stays counted.
  var tok = chars + msgs.n * 3000, most = (1.25 * tok * price[0] + KP_ASK_OUT * price[1]) * (tok > 100000 ? price[3] : 1) / 1e6;
  var ok = _askBook(uid, most, 1);
  if (ok !== true) return { error: ok };

  var res, code, raw = JSON.stringify(body);
  for (var i = 0; i < 2; i++) {
    res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', { method: 'post', contentType: 'application/json',
      muteHttpExceptions: true, headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, payload: raw });
    code = res.getResponseCode();
    if (code !== 429 && code < 500) break;
    if (!i) Utilities.sleep(1500);
  }
  var out = {}; try { out = JSON.parse(res.getContentText() || '{}'); } catch (e) {}
  if (code !== 200) { if (code < 500) _askBook(uid, -most, 0); return { error: 'api ' + code + ': ' + ((out.error && out.error.message) || '') }; }
  var u = out.usage || {}, cw = u.cache_creation_input_tokens || 0, cr = u.cache_read_input_tokens || 0, inp = u.input_tokens || 0;
  var usd = ((inp + 1.25 * cw) * price[0] + cr * price[2] + (u.output_tokens || 0) * price[1]) * (inp + cw + cr > 100000 ? price[3] : 1) / 1e6;
  _askBook(uid, usd - most, 0);
  return { content: out.content, stop: out.stop_reason, usd: usd, usage: u };
}

// Only what the app itself sends: text, its own pictures, look-ups and their results.
// No addresses to fetch, no tools that run at Anthropic and cost extra.
function _askClean(list) {
  if (!Array.isArray(list) || !list.length || list.length > 60) return null;
  var o = { list: [], chars: 0, pics: 0, n: 0 };
  for (var i = 0; i < list.length; i++) {
    var m = list[i] || {}, c = [], parts = Array.isArray(m.content) ? m.content : [{ type: 'text', text: m.content }];
    if (m.role !== 'user' && m.role !== 'assistant') return null;
    for (var k = 0; k < parts.length; k++) {
      var b = parts[k] || {}, x = null;
      if (b.type === 'text' && b.text) x = { type: 'text', text: String(b.text) };
      else if (b.type === 'tool_use') x = { type: 'tool_use', id: String(b.id), name: String(b.name), input: b.input || {} };
      else if (b.type === 'tool_result') { x = { type: 'tool_result', tool_use_id: String(b.tool_use_id), content: String(b.content || '') }; if (b.is_error) x.is_error = true; }
      else if (b.type === 'thinking') x = { type: 'thinking', thinking: String(b.thinking || ''), signature: String(b.signature || '') };
      else if (b.type === 'redacted_thinking') x = { type: 'redacted_thinking', data: String(b.data || '') };
      else if (b.type === 'image' && b.source && b.source.type === 'base64' && /^image\/(jpeg|png)$/.test(b.source.media_type)) {
        x = { type: 'image', source: { type: 'base64', media_type: b.source.media_type, data: String(b.source.data || '') } };
        o.pics += x.source.data.length; o.n++; c.push(x); continue;
      }
      if (!x) return null;
      o.chars += JSON.stringify(x).length; c.push(x);
    }
    if (!c.length) return null;
    o.list.push({ role: m.role, content: c });
  }
  return o.n > 6 ? null : o;
}
function _askTools(list) {
  return (Array.isArray(list) ? list : []).slice(0, 20).map(function (t) {
    return { name: String(t.name || ''), description: String(t.description || ''), input_schema: { type: 'object', properties: (t.input_schema && t.input_schema.properties) || {}, required: (t.input_schema && t.input_schema.required) || [] } };
  });
}

// Reading a v2 path needs a KP sign-in (partner accounts are refused by the database
// rules), so the database itself tells us whether the token is real and still valid.
// Returns the user id, or '' when it is not ours.
function _askUser(token) {
  token = String(token || '');
  if (token.length < 100 || token.length > 4000 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return '';
  var c = CacheService.getScriptCache(), k = 'tok' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  var uid = c.get(k);
  if (uid) return uid;
  var r = UrlFetchApp.fetch(KP_ASK_DB + '/v2/aiPing.json?auth=' + token, { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return '';
  var seg = token.split('.')[1]; while (seg.length % 4) seg += '=';
  try { uid = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(seg)).getDataAsString()).user_id || ''; } catch (e) { uid = ''; }
  if (uid) c.put(k, uid, 600);
  return uid;
}

// Books an amount (calls = 1: a new call, 0: only the correction of one). Not true = the limit of
// the month, of the day or of this device is reached ('budget'), or the counter is not free ('counter busy'): no call then.
function _askBook(uid, usd, calls) {
  var now = new Date(), m = Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM'), d = Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM-dd'), h = 'q' + Math.floor(now.getTime() / 216e5);
  if (!isFinite(usd)) return 'budget';
  var lock = LockService.getScriptLock(); if (!lock.tryLock(8000)) return 'counter busy';
  try {
    var props = PropertiesService.getScriptProperties(), c = CacheService.getScriptCache(), v = {};
    try { v = JSON.parse(props.getProperty('ASK_USE') || '{}'); } catch (e) {}
    if (v.m !== m) v = { m: m, usd: 0 };
    if (typeof v.usd !== 'number' || !isFinite(v.usd)) v.usd = KP_ASK_MONTH;   // unreadable counter: closed, not open
    if (v.d !== d) { v.d = d; v.n = 0; }
    if (calls) {
      var n = (parseInt(c.get(h + uid), 10) || 0) + 1;
      if (v.usd + usd > KP_ASK_MONTH || v.n >= KP_ASK_DAY || n > KP_ASK_DEV) return 'budget';
      c.put(h + uid, String(n), 21600); v.n++;
    }
    v.usd = Math.max(0, v.usd + usd);
    props.setProperty('ASK_USE', JSON.stringify(v));
    return true;
  } finally { lock.releaseLock(); }
}

function _json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
