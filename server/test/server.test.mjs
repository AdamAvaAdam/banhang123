import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildCatalog, parseCSV, customerNote } from '../lib/sheets.mjs';
import { createApp } from '../server.mjs';
import { priceCsv, stockCsv, specsCsv } from './fixtures.mjs';

const NOW = Date.UTC(2026, 11, 13, 3, 0); // 10:00 13/12/2026 giờ VN

test('đọc CSV có ô nhiều dòng và dấu phẩy trong ngoặc', () => {
  const r = parseCSV('a,"b,c","d\ne"\n1,2,3');
  assert.deepEqual(r, [['a', 'b,c', 'd\ne'], ['1', '2', '3']]);
});

test('ghép tồn – giá – thông số theo mã', () => {
  const c = buildCatalog({ priceCsv, stockCsv, specsCsv }, new Date(NOW));
  assert.equal(c.items.length, 4);
  const rf = c.items.find(i => i.ma === 'TOSTLR677WIMG');
  assert.equal(rf.tonSo, 12);
  assert.equal(rf.programs.length, 2);
  assert.equal(rf.giaTu, 11510000);
  assert.equal(rf.brand, 'Toshiba'); assert.equal(rf.group, 'Tủ lạnh');
  assert.ok(rf.tags.includes('4 cánh') && rf.tags.includes('Làm đá tự động') && rf.tags.includes('Inverter'));
  const newest = rf.programs[0];
  assert.equal(newest.maCT, 'TOST12.13.1'); assert.ok(newest.moi && newest.giamSau && newest.baoMom);
  assert.equal(newest.khach, 'Lấy từ 5 chiếc'); // bỏ "Báo mồm" khỏi phần khách thấy
  const mg = c.items.find(i => i.ma === 'ELXEWF1023P5SC');
  assert.equal(mg.tonSo, 0); assert.ok(mg.tags.includes('Cửa trước'));
  const pan = c.items.find(i => i.ma === 'PANNRBV');
  assert.equal(pan.tonSo, null); assert.ok(pan.programs[0].cam);
  assert.equal(c.errors.length, 1);
});

test('ghi chú cho khách bỏ báo mồm và không gửi giá', () => {
  assert.equal(customerNote('Gói 3 chiếc — Báo mồm'), 'Gói 3 chiếc');
  assert.equal(customerNote('Không gửi giá cho khách'), '');
});

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bh-'));
  let t = NOW;
  const app = createApp({ dataDir: dir, now: () => t, secureCookie: false, log: () => {},
    fetchText: async url => ({ s: stockCsv, p: priceCsv, t: specsCsv })[url.slice(-1)] });
  return new Promise(res => app.server.listen(0, '127.0.0.1', () => res({ ...app, dir, base: `http://127.0.0.1:${app.server.address().port}`, tick: ms => { t += ms; } })));
}
async function call(base, p, data, cookie) {
  const r = await fetch(base + p, { method: data ? 'POST' : 'GET', redirect: 'manual', headers: { ...(data ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) }, body: data ? JSON.stringify(data) : undefined });
  const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch {}
  return { status: r.status, j, text, cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
}

test('luồng đầy đủ: cài đặt, đăng nhập, tạo link, hết hạn, thu hồi, phân quyền', async () => {
  const a = await setup();
  try {
    assert.equal((await call(a.base, '/')).status, 302);
    assert.equal((await call(a.base, '/api/state')).j.needSetup, true);
    assert.equal((await call(a.base, '/api/setup', { code: 'sai', user: 'dung', pass: '12345678' })).status, 403);
    assert.equal((await call(a.base, '/api/setup', { code: a.setupCode(), user: 'dung', name: 'Nguyễn Tiến Dũng', phone: '0328096622', pass: 'matkhau123' })).status, 200);
    assert.equal((await call(a.base, '/api/setup', { code: 'x', user: 'b', pass: '12345678' })).status, 409);
    assert.equal((await call(a.base, '/api/login', { user: 'dung', pass: 'sai' })).status, 401);
    const lg = await call(a.base, '/api/login', { user: 'Dung', pass: 'matkhau123' });
    assert.equal(lg.status, 200); const ck = lg.cookie;

    // Chưa cài link Sheets
    let d = await call(a.base, '/api/data', null, ck);
    assert.equal(d.j.items.length, 0); assert.match(d.j.warning, /Chưa cài/);
    // Chặn link không phải Google Sheets
    assert.equal((await call(a.base, '/api/admin/config', { urlPrice: 'https://evil.example/x' }, ck)).status, 400);
    const G = 'https://docs.google.com/spreadsheets/d/e/X/pub?output=csv&k=';
    const cf = await call(a.base, '/api/admin/config', { urlPrice: G + 'p', urlStock: G + 's', urlSpecs: G + 't' }, ck);
    assert.equal(cf.j.items, 4);
    d = await call(a.base, '/api/data', null, ck);
    const rf = d.j.items.find(i => i.ma === 'TOSTLR677WIMG');

    // Tạo nhân viên
    const nu = await call(a.base, '/api/admin/users', { user: 'thu.bh', name: 'Thu', role: 'banhang' }, ck);
    assert.ok(nu.j.password);
    const ck2 = (await call(a.base, '/api/login', { user: 'thu.bh', pass: nu.j.password })).cookie;
    assert.equal((await call(a.base, '/api/admin/users', null, ck2)).status, 403);

    // Link: giá lấy từ máy chủ, không tin giá gửi lên
    const exp = NOW + 24 * 3600e3;
    const mk = await call(a.base, '/api/links', { customer: 'Điện máy Tuấn Ngoan <HY>', expiresAt: exp, showSpecs: true, items: [{ ma: rf.ma, id: rf.programs[1].id, gia: 1 }] }, ck2);
    assert.equal(mk.status, 200);
    const page = await call(a.base, mk.j.path);
    assert.equal(page.status, 200);
    assert.match(page.text, /12\.010\.000đ/);
    assert.match(page.text, /Tuấn Ngoan &lt;HY&gt;/); assert.doesNotMatch(page.text, /<HY>/);
    assert.match(page.text, /làm đá tự động/);
    assert.doesNotMatch(page.text, /TOSTLR677WIMG/); // không lộ mã nội bộ
    // Dòng "Không gửi giá" bị chặn
    const pan = d.j.items.find(i => i.ma === 'PANNRBV');
    assert.equal((await call(a.base, '/api/links', { customer: 'A', expiresAt: exp, items: [{ ma: pan.ma, id: pan.programs[0].id }] }, ck2)).status, 400);
    // Thời hạn sai
    assert.equal((await call(a.base, '/api/links', { customer: 'A', expiresAt: NOW + 60e3, items: [{ ma: rf.ma, id: rf.programs[0].id }] }, ck2)).status, 400);
    // Lượt mở được ghi
    const ls = await call(a.base, '/api/links', null, ck2);
    assert.equal(ls.j.list[0].views, 1);
    // Người khác (không phải quản trị) không thấy / thu hồi được link của mình
    const nu2 = await call(a.base, '/api/admin/users', { user: 'lan', name: 'Lan', role: 'banhang' }, ck);
    const ck3 = (await call(a.base, '/api/login', { user: 'lan', pass: nu2.j.password })).cookie;
    assert.equal((await call(a.base, '/api/links', null, ck3)).j.list.length, 0);
    assert.equal((await call(a.base, `/api/links/${mk.j.id}/revoke`, {}, ck3)).status, 404);
    assert.equal((await call(a.base, '/api/links?all=1', null, ck)).j.list.length, 1);

    // Hết hạn
    a.tick(25 * 3600e3);
    const ex = await call(a.base, mk.j.path);
    assert.equal(ex.status, 410); assert.match(ex.text, /hết hạn/); assert.doesNotMatch(ex.text, /12\.010\.000/);
    // Gia hạn rồi thu hồi
    assert.equal((await call(a.base, `/api/links/${mk.j.id}/extend`, { expiresAt: NOW + 50 * 3600e3 }, ck2)).status, 200);
    assert.equal((await call(a.base, mk.j.path)).status, 200);
    assert.equal((await call(a.base, `/api/links/${mk.j.id}/revoke`, {}, ck2)).status, 200);
    const rv = await call(a.base, mk.j.path);
    assert.equal(rv.status, 410); assert.match(rv.text, /thu hồi/);
    assert.equal((await call(a.base, '/b/khongcomaaaaaaaaaaaa')).status, 404);

    // Chống CSRF: POST không phải JSON / khác nguồn bị chặn
    const r = await fetch(a.base + '/api/links', { method: 'POST', headers: { cookie: ck2, 'content-type': 'text/plain' }, body: '{}' });
    assert.equal(r.status, 403);
    const r2 = await fetch(a.base + '/api/logout', { method: 'POST', headers: { cookie: ck2, 'content-type': 'application/json', origin: 'https://evil.example' }, body: '{}' });
    assert.equal(r2.status, 403);

    // Khóa tài khoản → mất phiên
    await call(a.base, '/api/admin/users', { user: 'thu.bh', name: 'Thu', role: 'banhang', disabled: true }, ck);
    assert.equal((await call(a.base, '/api/data', null, ck2)).status, 401);
    // Sai mật khẩu 5 lần thì tạm khóa
    for (let i = 0; i < 5; i++) await call(a.base, '/api/login', { user: 'lan', pass: 'sai' });
    assert.equal((await call(a.base, '/api/login', { user: 'lan', pass: nu2.j.password })).status, 429);
    // Đọc lỗi Sheets vẫn giữ dữ liệu cũ
    a.tick(10 * 60e3);
    assert.ok(fs.existsSync(path.join(a.dir, 'catalog.json')));
  } finally { a.server.close(); }
});
