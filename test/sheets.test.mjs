import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCatalog, parseCSV, customerNote } from '../assets/sheets.mjs';
import { priceCsv, stockCsv, specsCsv } from './fixtures.mjs';

const NOW = Date.UTC(2026, 11, 13, 3, 0); // 10:00 13/12/2026 giờ VN

test('đọc CSV có ô nhiều dòng và dấu phẩy trong ngoặc', () => {
  assert.deepEqual(parseCSV('a,"b,c","d\ne"\n1,2,3'), [['a', 'b,c', 'd\ne'], ['1', '2', '3']]);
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
  assert.match(rf.thongSo, /677 lít/);
  const newest = rf.programs[0];
  assert.equal(newest.maCT, 'TOST12.13.1'); assert.ok(newest.moi && newest.giamSau && newest.baoMom);
  assert.notEqual(rf.programs[0].id, rf.programs[1].id);
  const mg = c.items.find(i => i.ma === 'ELXEWF1023P5SC');
  assert.equal(mg.tonSo, 0); assert.ok(mg.tags.includes('Cửa trước'));
  assert.match(mg.programs.find(p => p.maCT === 'ELX12.01.2').ghiChu, /mỗi đại lý 1 gói/);
  const pan = c.items.find(i => i.ma === 'PANNRBV');
  assert.equal(pan.tonSo, null); assert.ok(pan.programs[0].cam);
  assert.equal(c.errors.length, 1);
});

test('ghi chú cho khách bỏ báo mồm và không gửi giá', () => {
  assert.equal(customerNote('Gói 3 chiếc — Báo mồm'), 'Gói 3 chiếc');
  assert.equal(customerNote('Không gửi giá cho khách'), '');
});

test('khóa mật khẩu: đúng thì mở được, sai thì không', async () => {
  const { seal, open } = await import('../assets/lock.mjs');
  const box = seal('https://docs.google.com/x', 'dung-thu', '00112233445566778899aabbccddeeff');
  assert.equal(open(box, 'dung-thu'), 'https://docs.google.com/x');
  assert.equal(open(box, 'sai'), null);
});

test('bộ lọc Inverter và tính năng theo ngành', async () => {
  const { inverterOf, featuresOf } = await import('../assets/sheets.mjs');
  const tl = 'Kiểu: Multi Door | Số cánh: 4 | Inverter: Có | Dung tích: 533 lít | Ngăn đông mềm: Có | Làm đá tự động: Có | Xuất xứ: Trung Quốc';
  assert.equal(inverterOf('Tủ lạnh', 'Tủ lạnh Toshiba', tl), 'co');
  assert.deepEqual(featuresOf('Tủ lạnh', tl), ['Kiểu|Multi Door', 'Số cánh|4 cánh trở lên', 'Tiện ích|Ngăn đông mềm', 'Tiện ích|Làm đá tự động', 'Dung tích|Trên 500 lít']);
  assert.equal(inverterOf('Máy giặt', 'Máy giặt Sharp', 'Loại: Cửa trên | Inverter: Không'), 'khong');
  assert.equal(inverterOf('Tủ đông', 'Tủ đông Sanaky', 'Inverter: (chưa xác nhận)'), null);
  assert.equal(inverterOf('Lò vi sóng', 'Lò Inverter', ''), null);
  const mg = 'Loại: Cửa ngang | Khối lượng giặt: 11.5 kg | Inverter: Có | Truyền động: Truyền động trực tiếp | Tính năng: AutoDose, Giặt hơi nước, Wifi';
  assert.deepEqual(featuresOf('Máy giặt', mg), ['Loại|Cửa ngang', 'Khối lượng giặt|10–11.5 kg', 'Tiện ích|Giặt hơi nước', 'Tiện ích|Tự động phân bổ nước giặt', 'Tiện ích|Truyền động trực tiếp', 'Tiện ích|Wifi']);
  assert.deepEqual(featuresOf('Điều hòa', 'Kiểu: Treo tường | Chiều: 2 chiều | Inverter: Có | Công suất: 1.5 HP'), ['Chiều|2 chiều', 'Công suất|1.5 HP']);
  assert.deepEqual(featuresOf('Tủ đông', 'Kiểu: Tủ đông nằm | Số ngăn: 2 ngăn (đông + mát) | Dung tích sử dụng: 280 lít | Dàn lạnh: Đồng'), ['Kiểu|Tủ nằm', 'Số ngăn|2 ngăn đông + mát', 'Dàn lạnh|Dàn đồng', 'Dung tích|200–350 lít']);
});
