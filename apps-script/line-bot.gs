/**
 * KP Wallpanel — LINE Bot (Apps Script Web App)
 * Buttons: Umsatz (gesamt) · Verkaufte Panele · Stock (Panele, WPC/PVC)
 *          · Incoming. Free-form questions via Claude. Per-user language.
 */

// ── CONFIG ─────────────────────────────────────────────────
var LINE_TOKEN   = 'PUT_LINE_CHANNEL_ACCESS_TOKEN';
var FIREBASE_URL = 'https://kp-wallpanel-default-rtdb.asia-southeast1.firebasedatabase.app';
// The app keeps all live data under the season prefix 'v2/' — the root still holds the
// old pre-season copy. Reading the root gave the bot months-old stock/orders (fixed 01.10.2026).
var SEASON = 'v2/';
// DB rules require auth — put the legacy database secret in Script Properties
// (key: FIREBASE_SECRET), never in this file.
var FIREBASE_SECRET = (function(){ try { return PropertiesService.getScriptProperties().getProperty('FIREBASE_SECRET') || ''; } catch(e){ return ''; } })();
var ANTHROPIC_API_KEY = '';
var MODEL = 'claude-3-5-haiku-latest';
var TZ = 'Asia/Bangkok';
var DEFAULT_LANG = 'th';
// Public site base (GitHub Pages) — product images live here, used for LINE image replies.
var SITE_BASE = 'https://andrkumbi-droid.github.io/kp-wallpanel/';
var IMG_BASE  = SITE_BASE + 'img/products/';

// ── ACCESS CONTROL + LANGUAGE ──────────────────────────────
// Open mode: USERS empty -> everyone sees everything (lang auto-detected).
//   var USERS = { 'U_ANDRE':{role:'admin',lang:'de'}, 'U_PIM':{role:'admin',lang:'th'}, ... };
var USERS = {};
var ROLE_PERMS = {
  admin: { revenue:true, panels:true, stock:true, incoming:true, unpaid:true, orders:true, claims:true, attendance:true, customers:true, images:true },
  staff: { revenue:true, panels:true, stock:true, incoming:true, unpaid:true, orders:true, claims:true, attendance:true, customers:true, images:true }
};
function userInfo(userId){
  if(!Object.keys(USERS).length) return { role:'admin', lang:DEFAULT_LANG };
  var u = USERS[userId]; if(!u) return null;
  if(typeof u === 'string') return { role:u, lang:DEFAULT_LANG };
  return { role:u.role || 'admin', lang:u.lang || DEFAULT_LANG };
}
function can(role, area){ var p = ROLE_PERMS[role]; return !!(p && p[area]); }
function de(lang){ return lang === 'de'; }
function detectLang(t){ if(/[฀-๿]/.test(t)) return 'th'; if(/[a-zA-Z]/.test(t)) return 'de'; return DEFAULT_LANG; }
function denied(lang){ return de(lang) ? 'Dafür hast du keine Berechtigung.' : 'คุณไม่มีสิทธิ์ดูข้อมูลนี้'; }

// Token gating the customer-parse endpoint (app + sheet send this).
var PARSE_TOKEN = 'kp-parse-9q2x';

// ── Webhook entry ──────────────────────────────────────────
function doPost(e){
  try{
    var b=JSON.parse(e.postData.contents);
    // Customer-blob AI parser (called by the app quick-paste and the sheet onEdit).
    if(b && b.action==='parseCustomer'){
      if(b.token!==PARSE_TOKEN) return _parseOut({error:'unauthorized'});
      return _parseOut(aiParseCustomer(b.text||''));
    }
    if(b && b.action==='tell') return tellOut(tellReport(b));   // new report → André's LINE (line-tell.gs)
    (b.events||[]).forEach(handleEvent);
  }catch(err){}
  return ContentService.createTextOutput('OK');
}
function _parseOut(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
// Use Claude to split a Thai customer blob into name/phone/maps/address.
function aiParseCustomer(text){
  if(!ANTHROPIC_API_KEY) return {error:'no_key'};
  if(!String(text||'').trim()) return {name:'',phone:'',maps:'',address:''};
  try{
    var res=UrlFetchApp.fetch('https://api.anthropic.com/v1/messages',{
      method:'post', contentType:'application/json',
      headers:{ 'x-api-key':ANTHROPIC_API_KEY, 'anthropic-version':'2023-06-01' }, muteHttpExceptions:true,
      payload: JSON.stringify({ model: MODEL, max_tokens: 300,
        system: 'You extract Thai customer order info from a pasted blob. Return ONLY valid JSON: {"name":"","phone":"","maps":"","address":""}. name = the person/shop name; it may appear anywhere (front, middle, or end), e.g. "ช่างเปิ๊ล","คุณสมชาย","ร้าน...". phone = digits only. maps = any URL. address = delivery address WITHOUT the name, phone, or URL. If a field is unknown, use "".',
        messages: [{ role:'user', content: String(text) }] })
    });
    var j=JSON.parse(res.getContentText());
    var t=(j.content && j.content[0] && j.content[0].text) || '';
    var m=t.match(/\{[\s\S]*\}/); if(!m) return {error:'no_json'};
    var o=JSON.parse(m[0]);
    return { name:o.name||'', phone:String(o.phone||'').replace(/[^\d]/g,''), maps:o.maps||'', address:o.address||'' };
  }catch(err){ return {error:String(err)}; }
}
function doGet(){ return ContentService.createTextOutput('KP Wallpanel LINE bot OK'); }
function handleEvent(ev){
  if(ev.type !== 'message' || !ev.message || ev.message.type !== 'text') return;
  var userId = ev.source && ev.source.userId;
  var text0 = (ev.message.text || '').trim();
  if(tellLink(ev)) return;   // André connects his LINE account (line-tell.gs)
  if(/whoami|meine id|my ?id|ไอดี|user ?id/i.test(text0)){
    return reply(ev.replyToken, [textMsg('LINE userId / ไอดี:\n' + (userId || '(?)'))]);
  }
  var info = userInfo(userId);
  if(!info){ return reply(ev.replyToken, [textMsg('ไม่มีสิทธิ์เข้าถึง / Kein Zugriff.\nSchreibe "meine id".')]); }
  var lang = Object.keys(USERS).length ? info.lang : detectLang(text0);
  // Product code(s) → send product image(s).
  var codes = detectProductCodes(text0);
  if(codes.length && can(info.role,'images')){
    var imgs = codes.slice(0,4).map(function(c){ return imageMsg(IMG_BASE+c+'.jpg'); });
    imgs.unshift(textMsg((de(lang)?'Bild: ':'รูป: ')+codes.slice(0,4).join(', ')));
    return reply(ev.replyToken, imgs);
  }
  reply(ev.replyToken, [withMenu(textMsg(route(text0, info.role, lang)), info.role, lang)]);
}
function route(text, role, lang){
  var t = text.toLowerCase();
  if(/umsatz|revenue|ยอดขาย|รายได้|sales/.test(t)){
    if(!can(role,'revenue')) return denied(lang);
    var day = parseDay(text);                       // "Umsatz 12/6" → that day
    return day ? fmtRevenueDay(day, lang) : fmtRevenue(lang);
  }
  if(/panele|panel|verkauft|sold|แผ่นที่ขาย|แผ่นขาย/.test(t))    return can(role,'panels')   ? fmtPanels(lang)   : denied(lang);
  if(/stock|lager|สต็อก|คลัง|bestand/.test(t))                  return can(role,'stock')    ? fmtStock(lang)    : denied(lang);
  if(/incoming|eingang|lieferung|container|ของเข้า|ตู้/.test(t)) return can(role,'incoming') ? fmtIncoming(lang) : denied(lang);
  if(/unpaid|offen|zahlung|ค้างชำระ|cod|ยังไม่/.test(t))         return can(role,'unpaid')   ? fmtUnpaid(lang)   : denied(lang);
  if(/claim|เคลม|reklamation|ตำหนิ/.test(t))                    return can(role,'claims')   ? fmtClaims(lang)   : denied(lang);
  if(/attendance|สาย|มาสาย|anwesen|versp/.test(t))              return can(role,'attendance')? fmtAttendance(lang): denied(lang);
  if(/customer|kunde|ลูกค้า|kunden/.test(t))                    return can(role,'customers')? fmtCustomers(lang): denied(lang);
  if(/order|bestell|ออเดอร์|ออเด/.test(t))                     return can(role,'orders')   ? fmtOrders(lang)   : denied(lang);
  if(/hilfe|help|menu|เมนู|\?/.test(t))                         return fmtHelp(lang);
  if(ANTHROPIC_API_KEY) return askClaude(text, role, lang);
  return de(lang) ? 'Bitte unten ein Thema wählen 👇' : 'เลือกเมนูด้านล่าง 👇';
}

// ── Firebase reads + helpers ───────────────────────────────
function fbGet(path){ var url=FIREBASE_URL+'/'+path+'.json'+(FIREBASE_SECRET?('?auth='+FIREBASE_SECRET):''); var res=UrlFetchApp.fetch(url,{muteHttpExceptions:true}); try{ return JSON.parse(res.getContentText()||'null'); }catch(e){ return null; } }
function asArr(v){ return v ? (Array.isArray(v) ? v.filter(Boolean) : Object.keys(v).map(function(k){return v[k];})) : []; }
function getOrders(){ return asArr(fbGet(SEASON+'orders')); }
function getStock(){ return asArr(fbGet(SEASON+'stockItems')); }
function getContainers(){ return asArr(fbGet(SEASON+'containerLog')); }
function amt(o){ return parseFloat(String(o && o.total!=null ? o.total : '0').replace(/[^0-9.]/g,'')) || 0; }
function f(n){ return Math.round(n).toLocaleString('en-US'); }
function dToday(){ return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function dMonth(){ return Utilities.formatDate(new Date(), TZ, 'yyyy-MM'); }
function dYear(){  return Utilities.formatDate(new Date(), TZ, 'yyyy'); }
function dmy(s){ if(!s) return ''; var p=String(s).split('-'); return p.length===3 ? (parseInt(p[2],10)+'/'+parseInt(p[1],10)) : String(s); }
function addDays(iso, n){ if(!iso) return ''; var d=new Date(iso+'T00:00:00'); if(isNaN(d)) return ''; d.setDate(d.getDate()+n); return d.getDate()+'/'+(d.getMonth()+1); }
function isPanelCode(code){ var c=String(code||'').toUpperCase(); return /^KP/.test(c) || /^K-?PVC/.test(c); }
function codeNum(c){ var m=String(c||'').match(/(\d+)/); return m ? parseInt(m[1],10) : 99999; }

// An order counts toward revenue if it exists (not cancelled) — matches the app.
function active(o){ return o && o.status!=='cancelled'; }

// ── 1) Revenue — button shows TOTAL only ───────────────────
function fmtRevenue(lang){
  var del = getOrders().filter(active);
  var t=dToday(), mk=dMonth(), yk=dYear();
  function sum(pred){ return del.filter(pred).reduce(function(a,o){ return a+amt(o); },0); }
  var aT=sum(function(o){return (o.date||'')===t;}), aM=sum(function(o){return (o.date||'').indexOf(mk)===0;}), aY=sum(function(o){return (o.date||'').indexOf(yk)===0;});
  if(de(lang)) return '💰 Umsatz (gesamt)\n\nHeute: '+f(aT)+' ฿\nMonat: '+f(aM)+' ฿\nJahr: '+f(aY)+' ฿';
  return '💰 ยอดขาย (รวม)\n\nวันนี้: '+f(aT)+' ฿\nเดือนนี้: '+f(aM)+' ฿\nปีนี้: '+f(aY)+' ฿';
}
// Revenue for a specific day (yyyy-mm-dd). Counts non-cancelled; shows paid share.
function fmtRevenueDay(iso, lang){
  var os=getOrders().filter(active);
  var day=os.filter(function(o){ return (o.date||'')===iso; });
  var total=day.reduce(function(a,o){return a+amt(o);},0);
  var paid=day.filter(function(o){return o.payMethod;}).reduce(function(a,o){return a+amt(o);},0);
  var d=dmy(iso);
  if(de(lang)) return '💰 Umsatz '+d+'\n\nGesamt: '+f(total)+' ฿\nDavon bezahlt: '+f(paid)+' ฿\nBestellungen: '+day.length;
  return '💰 ยอดขาย '+d+'\n\nรวม: '+f(total)+' ฿\nจ่ายแล้ว: '+f(paid)+' ฿\nออเดอร์: '+day.length;
}
// detailed (paid + total) — only for Claude context, when asked
function fmtRevenueFull(lang){
  var os=getOrders(); var paid=os.filter(function(o){return active(o)&&o.payMethod;}); var del=os.filter(active);
  var t=dToday(),mk=dMonth(),yk=dYear(); function sum(a,p){return a.filter(p).reduce(function(x,o){return x+amt(o);},0);}
  var pT=sum(paid,function(o){return (o.payDate||o.date||'')===t;}),aT=sum(del,function(o){return (o.date||'')===t;});
  var pM=sum(paid,function(o){return (o.payDate||o.date||'').indexOf(mk)===0;}),aM=sum(del,function(o){return (o.date||'').indexOf(mk)===0;});
  var pY=sum(paid,function(o){return (o.payDate||o.date||'').indexOf(yk)===0;}),aY=sum(del,function(o){return (o.date||'').indexOf(yk)===0;});
  return 'Umsatz — Heute paid '+f(pT)+' / total '+f(aT)+'; Monat paid '+f(pM)+' / total '+f(aM)+'; Jahr paid '+f(pY)+' / total '+f(aY)+' (Baht)';
}

// ── 2) Sold panels (day / month / year) ────────────────────
function countPanels(arr){ var n=0; arr.forEach(function(o){ if(o.panels&&o.panels!=='—') o.panels.split('·').forEach(function(p){ var m=p.trim().match(/^([A-Z0-9\-]+)\s*[×x]\s*(\d+)/i); if(m&&!/^CL/i.test(m[1])) n+=parseInt(m[2])||0; }); }); return n; }
function fmtPanels(lang){
  var del=getOrders().filter(active); var t=dToday(),mk=dMonth(),yk=dYear();
  var pt=countPanels(del.filter(function(o){return (o.date||'')===t;})); var pm=countPanels(del.filter(function(o){return (o.date||'').indexOf(mk)===0;})); var py=countPanels(del.filter(function(o){return (o.date||'').indexOf(yk)===0;}));
  if(de(lang)) return '🧱 Verkaufte Panele\n\nHeute: '+f(pt)+'\nMonat: '+f(pm)+'\nJahr: '+f(py);
  return '🧱 แผ่นที่ขาย\n\nวันนี้: '+f(pt)+'\nเดือนนี้: '+f(pm)+'\nปีนี้: '+f(py);
}

// ── 3) Stock — panels only, WPC then PVC, sorted by code # ──
function fmtStock(lang){
  var all = getStock().filter(function(x){ return isPanelCode(x.code); });
  if(!all.length) return de(lang) ? '📦 Kein Panel-Bestand.' : '📦 ไม่มีสต็อกแผ่น';
  var wpc = all.filter(function(x){ return /^KP/i.test(x.code); }).sort(function(a,b){ return codeNum(a.code)-codeNum(b.code); });
  var pvc = all.filter(function(x){ return /^K-?PVC/i.test(x.code); }).sort(function(a,b){ return codeNum(a.code)-codeNum(b.code); });
  function line(x){ var q=parseInt(x.qty)||0; return '• '+x.code+': '+q+(q<=50?' ⚠️':''); }
  var out = de(lang) ? '📦 Panel-Lager\n' : '📦 สต็อกแผ่น\n';
  if(wpc.length) out += '\nWPC:\n' + wpc.map(line).join('\n') + '\n';
  if(pvc.length) out += '\nPVC:\n' + pvc.map(line).join('\n');
  return out;
}

// ── 4) Incoming — panels only on the button; full list for AI ──
function fmtIncoming(lang){ return buildIncoming(lang, true, false); }       // button: panels only, no qty
function fmtIncomingFull(lang){ return buildIncoming(lang, false, true); }   // Claude: all items + qty
function buildIncoming(lang, panelsOnly, withQty){
  var cs = getContainers().filter(function(c){ return !c.arrivedWh; });
  if(!cs.length) return de(lang) ? '🚢 Keine Lieferungen unterwegs.' : '🚢 ไม่มีของเข้า';
  cs.sort(function(a,b){ return ((b.arrivedTh?2:b.loading?1:0)) - ((a.arrivedTh?2:a.loading?1:0)); });
  var lines = cs.slice(0,15).map(function(c){
    var its = (c.items||[]);
    if(panelsOnly) its = its.filter(function(i){ return isPanelCode(i.code); });
    var codes = its.map(function(i){ return withQty ? (i.code+'×'+i.qty) : i.code; }).filter(Boolean).join(', ') || '—';
    var line2;
    if(c.arrivedTh){
      var est = addDays(c.arrivedTh, 4); // +3–5 days customs -> warehouse
      line2 = de(lang) ? ('🏪 Zoll · vsl. im Lager ~'+est) : ('🏪 ถึงไทย · คาดถึงโกดัง ~'+est);
    } else if(c.loading){
      line2 = de(lang) ? ('🛳️ unterwegs · verladen '+dmy(c.loading)) : ('🛳️ กำลังมา · ออกเรือ '+dmy(c.loading));
    } else {
      line2 = de(lang) ? '🏭 Produktion' : '🏭 ผลิต';
    }
    return '• ' + (c.supplier||'?') + '\n   ' + line2 + '\n   ' + codes;
  });
  var head = de(lang) ? ('🚢 Incoming ('+cs.length+')\n\n') : ('🚢 ของเข้า ('+cs.length+')\n\n');
  return head + lines.join('\n\n');
}

// ── extra (keyword/AI only) ────────────────────────────────
function fmtUnpaid(lang){
  var os=getOrders(); var u=os.filter(function(o){return o.status==='delivered'&&!o.payMethod;}); var total=u.reduce(function(a,o){return a+amt(o);},0);
  u.sort(function(a,b){return amt(b)-amt(a);}); var lines=u.slice(0,15).map(function(o){return '• '+o.id+' — '+f(amt(o))+' ฿  '+String(o.customer||'').slice(0,18);});
  var head=de(lang)?('⏳ Offene Zahlungen\n\n'+u.length+' Bestellungen · '+f(total)+' ฿\n\n'):('⏳ ค้างชำระ\n\n'+u.length+' orders · '+f(total)+' ฿\n\n');
  return head+lines.join('\n')+(u.length>15?('\n… +'+(u.length-15)):'');
}
function fmtOrders(lang){
  var os=getOrders(); var t=dToday(); function c(p){return os.filter(p).length;} var td=c(function(o){return o.status==='delivered'&&(o.date||'')===t;});
  if(de(lang)) return '📊 Bestellungen\n\nHeute geliefert: '+td+'\n\nNeu: '+c(function(o){return o.status==='new';})+'\nPacken: '+c(function(o){return o.status==='packing';})+'\nBereit: '+c(function(o){return o.status==='ready';})+'\nGeladen: '+c(function(o){return o.status==='loaded';})+'\nGeliefert: '+c(function(o){return o.status==='delivered';});
  return '📊 ออเดอร์\n\nวันนี้ส่งแล้ว: '+td+'\n\nNew: '+c(function(o){return o.status==='new';})+'\nPacking: '+c(function(o){return o.status==='packing';})+'\nReady: '+c(function(o){return o.status==='ready';})+'\nLoaded: '+c(function(o){return o.status==='loaded';})+'\nDelivered: '+c(function(o){return o.status==='delivered';});
}
function fmtHelp(lang){ return de(lang)?'Hallo! 👋\nTippe einen Knopf, eine Frage, ein Datum (z.B. "Umsatz 12/6") oder einen Produktcode (z.B. KP009) für ein Bild.':'สวัสดีค่ะ 👋\nกดปุ่ม ถามคำถาม ใส่วันที่ (เช่น "ยอดขาย 12/6") หรือพิมพ์รหัสสินค้า (เช่น KP009) เพื่อดูรูป'; }

// ── Claims / Attendance / Customers (Office data) ──────────
function fmtClaims(lang){
  var cs=asArr(fbGet(SEASON+'claims')); var open=cs.filter(function(c){return c.status==='open';});
  open.sort(function(a,b){return (b.createdAt||0)-(a.createdAt||0);});
  var lines=open.slice(0,15).map(function(c){ return '• '+(c.orderId||'?')+' — '+String(c.reason||'').slice(0,30)+(c.items?(' ('+(Array.isArray(c.items)?c.items.join(','):c.items)+')'):''); });
  if(de(lang)) return '🛠️ Offene Claims: '+open.length+' / gesamt '+cs.length+(lines.length?('\n\n'+lines.join('\n')):'');
  return '🛠️ เคลมที่เปิด: '+open.length+' / ทั้งหมด '+cs.length+(lines.length?('\n\n'+lines.join('\n')):'');
}
function fmtAttendance(lang){
  var lg=asArr(fbGet(SEASON+'lateLog')); var mk=dMonth();
  var month=lg.filter(function(e){return String(e.date||'').indexOf(mk)===0;});
  var byStaff={}; month.forEach(function(e){ var n=e.staffName||e.staffId||'?'; byStaff[n]=(byStaff[n]||0)+(parseInt(e.minutes)||0); });
  var names=Object.keys(byStaff).sort(function(a,b){return byStaff[b]-byStaff[a];});
  var lines=names.map(function(n){ return '• '+n+': '+byStaff[n]+(de(lang)?' Min':' นาที'); });
  if(de(lang)) return '⏰ Verspätungen ('+mk+')\n'+month.length+' Einträge'+(lines.length?('\n\n'+lines.join('\n')):'\n\nKeine');
  return '⏰ มาสาย ('+mk+')\n'+month.length+' ครั้ง'+(lines.length?('\n\n'+lines.join('\n')):'\n\nไม่มี');
}
function fmtCustomers(lang){
  var os=getOrders(); var byPhone={};
  os.forEach(function(o){ var p=String(o.phone||'').replace(/[^0-9]/g,''); if(p.length>=8){ if(!byPhone[p]) byPhone[p]={name:o.customer,n:0,amt:0}; byPhone[p].n++; byPhone[p].amt+=amt(o); } });
  var keys=Object.keys(byPhone); keys.sort(function(a,b){return byPhone[b].amt-byPhone[a].amt;});
  var lines=keys.slice(0,10).map(function(k){ var c=byPhone[k]; return '• '+String(c.name||'—').slice(0,18)+' — '+c.n+(de(lang)?' Best.':' ออเดอร์')+' · '+f(c.amt)+' ฿'; });
  if(de(lang)) return '👤 Kunden: '+keys.length+'\n\nTop:\n'+lines.join('\n');
  return '👤 ลูกค้า: '+keys.length+'\n\nสูงสุด:\n'+lines.join('\n');
}

// ── Parsers / helpers for date queries + product images ────
var TH_MONTHS = {'ม.ค.':1,'มกราคม':1,'ก.พ.':2,'กุมภาพันธ์':2,'มี.ค.':3,'มีนาคม':3,'เม.ย.':4,'เมษายน':4,'พ.ค.':5,'พฤษภาคม':5,'มิ.ย.':6,'มิถุนายน':6,'ก.ค.':7,'กรกฎาคม':7,'ส.ค.':8,'สิงหาคม':8,'ก.ย.':9,'กันยายน':9,'ต.ค.':10,'ตุลาคม':10,'พ.ย.':11,'พฤศจิกายน':11,'ธ.ค.':12,'ธันวาคม':12};
// Parse a date out of free text → 'yyyy-mm-dd' (assumes current year if omitted). Returns '' if none.
function parseDay(text){
  var s=String(text||''); var now=new Date(); var y=parseInt(Utilities.formatDate(now,TZ,'yyyy'),10);
  // 12/6/2026 or 12.6.26 or 12-6
  var m=s.match(/(\d{1,2})[\/\.\-](\d{1,2})(?:[\/\.\-](\d{2,4}))?/);
  if(m){ var d=parseInt(m[1],10),mo=parseInt(m[2],10),yy=m[3]?parseInt(m[3],10):y; if(yy<100)yy+=2000; if(d>=1&&d<=31&&mo>=1&&mo<=12) return yy+'-'+_z(mo)+'-'+_z(d); }
  // Thai "12 มิ.ย." → current year (Gregorian, matching stored dates)
  var tm=s.match(/(\d{1,2})\s*([ก-๙\.]+)/);
  if(tm){ var mm=TH_MONTHS[tm[2]]; if(mm){ var dd=parseInt(tm[1],10); if(dd>=1&&dd<=31) return y+'-'+_z(mm)+'-'+_z(dd); } }
  return '';
}
function _z(n){ return (n<10?'0':'')+n; }
// Detect product code tokens (KP009, K-PVC-08). Corners/trims have no images.
function detectProductCodes(text){
  var out=[]; var re=/\b(KP\s?\d{2,3}|K-?PVC-?\d{1,3})\b/ig; var m;
  while((m=re.exec(text))){ out.push(m[1].toUpperCase().replace(/\s+/g,'')); }
  return out;
}
function imageMsg(url){ return { type:'image', originalContentUrl:url, previewImageUrl:url }; }

// ── Free-form via Claude (gets the FULL data incl. paid) ───
function askClaude(question, role, lang){
  try{
    var parts = [];
    if(can(role,'revenue'))  parts.push(fmtRevenueFull(lang));
    if(can(role,'panels'))   parts.push(fmtPanels(lang));
    if(can(role,'unpaid'))   parts.push(fmtUnpaid(lang));
    if(can(role,'orders'))   parts.push(fmtOrders(lang));
    if(can(role,'stock'))    parts.push(fmtStock(lang));
    if(can(role,'incoming')) parts.push(fmtIncomingFull(lang));
    if(can(role,'claims'))     parts.push(fmtClaims(lang));
    if(can(role,'attendance')) parts.push(fmtAttendance(lang));
    if(can(role,'customers'))  parts.push(fmtCustomers(lang));
    var langName = de(lang) ? 'German' : 'Thai';
    var res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
      method:'post', contentType:'application/json',
      headers:{ 'x-api-key':ANTHROPIC_API_KEY, 'anthropic-version':'2023-06-01' }, muteHttpExceptions:true,
      payload: JSON.stringify({ model: MODEL, max_tokens: 500,
        system: 'You are a concise assistant for KP Wallpanel (wall-panel business). Answer ONLY in '+langName+'. Use ONLY the data block provided; if not in the data, say you do not have it. Money is Thai Baht (฿).',
        messages: [{ role:'user', content: 'DATA:\n' + parts.join('\n\n') + '\n\nQUESTION: ' + question }] })
    });
    var j = JSON.parse(res.getContentText());
    return (j.content && j.content[0] && j.content[0].text) || (de(lang)?'Konnte nicht antworten.':'ตอบไม่ได้ตอนนี้');
  }catch(err){ return de(lang) ? 'Fehler beim Antworten.' : 'เกิดข้อผิดพลาด'; }
}

// ── LINE messaging helpers ─────────────────────────────────
function textMsg(t){ return { type:'text', text:t }; }
function withMenu(msg, role, lang){
  var L = de(lang)
    ? { rev:'💰 Umsatz', pan:'🧱 Panele', stk:'📦 Stock', inc:'🚢 Incoming' }
    : { rev:'💰 ยอดขาย', pan:'🧱 แผ่นที่ขาย', stk:'📦 สต็อก', inc:'🚢 ของเข้า' };
  var items = [];
  if(can(role,'revenue'))  items.push(qr(L.rev, de(lang)?'Umsatz':'ยอดขาย'));
  if(can(role,'panels'))   items.push(qr(L.pan, de(lang)?'Panele':'แผ่นที่ขาย'));
  if(can(role,'stock'))    items.push(qr(L.stk, de(lang)?'Stock':'สต็อก'));
  if(can(role,'incoming')) items.push(qr(L.inc, de(lang)?'Incoming':'ของเข้า'));
  if(items.length) msg.quickReply = { items: items };
  return msg;
}
function qr(label, text){ return { type:'action', action:{ type:'message', label:label, text:text } }; }
function reply(token, messages){
  UrlFetchApp.fetch('https://api.line.me/v2/bot/message/reply', {
    method:'post', contentType:'application/json',
    headers:{ Authorization:'Bearer '+LINE_TOKEN }, muteHttpExceptions:true,
    payload: JSON.stringify({ replyToken:token, messages:messages })
  });
}
