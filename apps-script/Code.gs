/**
 * Link xem giá nhanh cho khách (Google Apps Script, gắn vào file Google Sheets).
 * - Trang tra cứu gọi POST để tạo link (cần KHOA đúng).
 * - Khách mở link: chỉ thấy tên hàng + giá, không có tên công ty / người gửi / ngày giờ.
 * - Link chưa mở: tự đóng sau 5 tiếng. Đã mở: tự đóng sau 20 phút kể từ lần mở đầu tiên.
 * Cài: Tiện ích mở rộng → Apps Script → dán file này → Triển khai → Ứng dụng web
 *      (Thực thi với tư cách: Tôi; Ai có quyền truy cập: Bất kỳ ai).
 */
var KHOA = 'DAN_MA_O_DAY';          // mã khóa trang tra cứu gửi lên (Claude điền sẵn khi gửi anh)
var CHUA_MO_MS = 5 * 60 * 60 * 1000; // 5 tiếng
var DA_MO_MS = 20 * 60 * 1000;       // 20 phút
var TOI_DA_LINK_MOT_LAN = 50, TOI_DA_DONG = 40;

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function store_() { return PropertiesService.getScriptProperties(); }

function donDep_(props, now) {
  var all = props.getProperties();
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('L_') !== 0) return;
    try {
      var l = JSON.parse(all[k]);
      if ((l.o && now > l.o + DA_MO_MS) || (!l.o && now > l.c + CHUA_MO_MS)) props.deleteProperty(k);
    } catch (e) { props.deleteProperty(k); }
  });
}

function doPost(e) {
  var b;
  try { b = JSON.parse(e.postData.contents); } catch (err) { return json_({ error: 'Dữ liệu không hợp lệ' }); }
  if (!b || b.key !== KHOA) return json_({ error: 'Sai mật khẩu tạo link' });
  var items = (b.items || []).slice(0, TOI_DA_DONG).map(function (x) {
    return { n: String(x.n || '').slice(0, 120), p: Math.round(Number(x.p) || 0) };
  }).filter(function (x) { return x.n && x.p > 0; });
  if (!items.length) return json_({ error: 'Chưa chọn hàng' });
  var n = Math.max(1, Math.min(TOI_DA_LINK_MOT_LAN, Number(b.count) || 1));
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    var props = store_(), now = Date.now(), base = ScriptApp.getService().getUrl(), links = [];
    donDep_(props, now);
    var data = JSON.stringify({ c: now, o: 0, i: items });
    for (var j = 0; j < n; j++) {
      var t = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
      props.setProperty('L_' + t, data);
      links.push(base + '?k=' + t);
    }
    return json_({ ok: true, links: links, closesUnopenedAt: now + CHUA_MO_MS });
  } finally { lock.releaseLock(); }
}

function doGet(e) {
  var k = String((e && e.parameter && e.parameter.k) || '').replace(/[^0-9a-f]/gi, '');
  if (k === 'ping') return json_({ ok: true });
  var props = store_(), raw = k ? props.getProperty('L_' + k) : null, now = Date.now(), l = null;
  if (raw) {
    l = JSON.parse(raw);
    if (!l.o) {
      if (now > l.c + CHUA_MO_MS) { props.deleteProperty('L_' + k); l = null; }
      else { l.o = now; props.setProperty('L_' + k, JSON.stringify(l)); }
    } else if (now > l.o + DA_MO_MS) { props.deleteProperty('L_' + k); l = null; }
  }
  var t = HtmlService.createTemplateFromFile('Xem');
  t.data = l ? JSON.stringify({ i: l.i, left: l.o + DA_MO_MS - now }).replace(/</g, '\\u003c') : 'null';
  return t.evaluate().setTitle('Thông tin')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no');
}
