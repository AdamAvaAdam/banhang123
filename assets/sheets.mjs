// Dùng chung cho trình duyệt và bộ kiểm thử. Đọc 3 tab Google Sheets đã xuất bản (Tồn, Giá–chương trình, Thông số) và ghép theo mã.
// Giữ đúng cách ghép của app cũ (Sales Pro V16.6): cột 0 = mã ở cả 3 tab;
// tồn ở cột 3; thông số ở cột 2; bảng giá theo mẫu 9 cột Bravo:
// Mã | Tên | Model | Giá gốc | Chiết khấu | Giá cuối | Ngày HL | Mã CT | Ghi chú.
// Nếu dòng đầu có tiêu đề thì dò cột theo tên tiêu đề.

export function parseCSV(text) {
  const rows = []; let row = [], cur = '', q = false;
  text = String(text || '').replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += c;
      continue;
    }
    if (c === '"') { q = true; continue; }
    if (c === ',') { row.push(cur); cur = ''; continue; }
    if (c === '\r') continue;
    if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; continue; }
    cur += c;
  }
  row.push(cur); rows.push(row);
  return rows.map(r => r.map(x => x.trim())).filter(r => r.some(Boolean));
}

export const normCode = s => String(s || '').trim().toUpperCase().normalize('NFC').replace(/[`'’\s]+$/g, '');
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
export const money = v => { const n = Number(String(v || '').replace(/[^\d-]/g, '')); return Number.isFinite(n) ? n : 0; };

function findCol(header, patterns, fallback) {
  const h = header.map(fold);
  for (const p of patterns) { const i = h.findIndex(x => p.test(x)); if (i >= 0) return i; }
  return fallback;
}
const looksLikeHeader = r => r.some(x => /^(ma|ten|gia|ton|ma hang|ma vt|model|thong so)/.test(fold(x)));

// Ngày dạng dd/mm/yyyy, dd/mm/yy, yyyy-mm-dd → 'yyyy-mm-dd' hoặc ''.
export function parseDate(s) {
  s = String(s || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/);
  if (!m) return '';
  const y = m[3].length === 2 ? '20' + m[3] : m[3];
  return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}
export function todayVN(now = new Date()) {
  return new Date(now.getTime() + 7 * 3600e3).toISOString().slice(0, 10);
}

const BRANDS = ['Panasonic', 'Toshiba', 'Sharp', 'Electrolux', 'Hitachi', 'Daikin', 'Sanaky', 'Aufit', 'Pinimax', 'Samsung', 'LG', 'Aqua', 'Casper', 'Midea', 'Funiki', 'Kangaroo'];
export function brandOf(name, code) {
  const s = fold(name + ' ' + code);
  return BRANDS.find(b => new RegExp('\\b' + fold(b) + '\\b').test(s)) || 'Khác';
}
const GROUPS = ['Máy giặt sấy', 'Máy giặt', 'Máy sấy', 'Tủ lạnh', 'Tủ đông', 'Tủ mát', 'Điều hòa', 'Máy hút ẩm', 'Máy lọc không khí', 'Máy lọc nước', 'Bình nóng lạnh', 'Bếp từ', 'Bếp', 'Lò vi sóng', 'Lò nướng', 'Máy hút mùi', 'Máy rửa bát', 'Máy hút bụi', 'Nồi cơm', 'Nồi', 'Bình đun', 'Bàn là', 'Quạt', 'Chân đế', 'Tivi'];
export function groupOf(name) {
  const s = fold(name);
  return GROUPS.find(g => s.includes(fold(g))) || 'Khác';
}
// Dòng / tính năng nhận ra từ tên + thông số.
const TAGS = [
  ['Inverter', /inverter/],
  ['Giặt sấy', /giat say|say kho/],
  ['Cửa trên', /cua tren|cua dung|long dung/],
  ['Cửa trước', /cua truoc|cua ngang|long ngang/],
  ['Phân bổ nước giặt tự động', /phan bo|tu dong (cho|cap) nuoc giat|auto ?dos|autodos/],
  ['Bơm nhiệt', /bom nhiet|heat ?pump/],
  ['Side by side', /side ?by ?side|sbs/],
  ['4 cánh', /4 canh|4 cua|so canh: ?4|multi ?door|french ?door/],
  ['3 cánh', /3 canh|3 cua|so canh: ?3/],
  ['2 cánh', /2 canh|2 cua|so canh: ?2/],
  ['1 cánh', /1 canh|1 cua|so canh: ?1/],
  ['Ngăn đá dưới', /ngan da duoi|bottom ?freezer/],
  ['Ngăn đông mềm', /dong mem|cap dong mem|prime ?fresh/],
  ['Làm đá tự động', /lam da tu dong|auto ?ice|ice ?maker/],
  ['Lấy nước ngoài', /lay nuoc ngoai|lay nuoc ben ngoai|dispenser/],
  ['1 chiều', /1 chieu/],
  ['2 chiều', /2 chieu/],
];
export function tagsOf(text) {
  const s = fold(text);
  // "Inverter: Không" / "Inverter: (chưa xác nhận)" thì không gắn nhãn Inverter.
  const noInv = /inverter: ?(khong|\(chua)/.test(s);
  return TAGS.filter(([t, re]) => re.test(s) && !(t === 'Inverter' && noInv)).map(([t]) => t);
}

// ---------- Thông số chuẩn "Khóa: giá trị | …" → bộ lọc tính năng theo ngành ----------
export function specMap(text) {
  const m = {};
  for (const part of String(text || '').split('|')) {
    const i = part.indexOf(':'); if (i < 0) continue;
    m[fold(part.slice(0, i)).trim()] = part.slice(i + 1).trim();
  }
  return m;
}
const num = v => { const n = parseFloat(String(v || '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
// Inverter: chỉ tính cho các ngành có máy nén/động cơ (Cách A).
export const INVERTER_GROUPS = ['Điều hòa', 'Tủ lạnh', 'Tủ đông', 'Tủ mát', 'Máy giặt', 'Máy giặt sấy', 'Máy sấy'];
export function inverterOf(group, ten, thongSo) {
  if (!INVERTER_GROUPS.includes(group)) return null;
  const v = fold(specMap(thongSo)['inverter'] || '');
  if (/^co/.test(v)) return 'co';
  if (/^khong/.test(v)) return 'khong';
  if (/chua/.test(v)) return null;
  return /inverter/.test(fold(ten)) ? 'co' : null; // thông số chưa chuẩn: dựa vào tên hàng
}
const has = re => (sp, s) => re.test(s);
const key = (k, re) => sp => re.test(fold(sp[k] || ''));
const range = (k, lo, hi) => sp => { const n = num(sp[k]); return n != null && n >= lo && n < hi; };
const DUNG_TICH = (k = 'dung tich su dung') => ({ name: 'Dung tích', opts: [
  ['Dưới 200 lít', range(k, 0, 200)], ['200–350 lít', range(k, 200, 350)], ['350–500 lít', range(k, 350, 500)], ['Trên 500 lít', range(k, 500, 1e9)]] });
const GIAT = [
  { name: 'Loại', opts: [['Cửa trên', key('loai', /cua tren/)], ['Cửa ngang', key('loai', /cua ngang/)]] },
  { name: 'Khối lượng giặt', opts: [['Dưới 10 kg', range('khoi luong giat', 0, 10)], ['10–11.5 kg', range('khoi luong giat', 10, 12)], ['12–13.5 kg', range('khoi luong giat', 12, 14)], ['Từ 14 kg', range('khoi luong giat', 14, 1e9)]] },
  { name: 'Tiện ích', opts: [
    ['Giặt hơi nước', has(/hoi nuoc|steam/)], ['Giặt nước nóng', has(/nuoc nong|stainmaster\+/)],
    ['Tự động phân bổ nước giặt', has(/autodose|auto dose|phan bo/)], ['Truyền động trực tiếp', key('truyen dong', /truc tiep/)],
    ['Siêu bọt khí / ActiveFoam', has(/bot khi|ultra fine bubble|activefoam/)], ['Wifi', has(/wifi/)]] },
];
export const FEATURES = {
  'Điều hòa': [
    { name: 'Chiều', opts: [['1 chiều', key('chieu', /^1/)], ['2 chiều', key('chieu', /^2/)]] },
    { name: 'Công suất', opts: ['1', '1.5', '2', '2.5', '3'].map(h => [h + ' HP', sp => num(sp['cong suat']) === Number(h) && /hp/i.test(sp['cong suat'] || '')]) },
  ],
  'Tủ lạnh': [
    { name: 'Kiểu', opts: [['Ngăn đá trên', key('kieu', /ngan da tren/)], ['Ngăn đá dưới', key('kieu', /ngan da duoi/)], ['Side by Side', key('kieu', /side/)], ['Multi Door', key('kieu', /multi/)], ['Mini', key('kieu', /mini/)]] },
    { name: 'Số cánh', opts: [['1 cánh', range('so canh', 1, 2)], ['2 cánh', range('so canh', 2, 3)], ['3 cánh', range('so canh', 3, 4)], ['4 cánh trở lên', range('so canh', 4, 99)]] },
    { name: 'Tiện ích', opts: [['Ngăn đông mềm', key('ngan dong mem', /co/)], ['Làm đá tự động', key('lam da tu dong', /co/)], ['Lấy nước ngoài', key('lay nuoc ngoai', /co/)]] },
    DUNG_TICH('dung tich'),
  ],
  'Máy giặt': GIAT,
  'Máy giặt sấy': GIAT.filter(g => g.name !== 'Loại'),
  'Máy sấy': [
    { name: 'Loại', opts: [['Sấy bơm nhiệt', key('loai', /bom nhiet/)], ['Sấy thông hơi', key('loai', /thong hoi/)]] },
    { name: 'Khối lượng sấy', opts: [['Dưới 9 kg', range('khoi luong say', 0, 9)], ['9–9.5 kg', range('khoi luong say', 9, 10)], ['Từ 10 kg', range('khoi luong say', 10, 1e9)]] },
  ],
  'Tủ đông': [
    { name: 'Kiểu', opts: [['Tủ nằm', key('kieu', /nam/)], ['Nắp kính', key('kieu', /kinh/)], ['Tủ đứng', key('kieu', /dung/)]] },
    { name: 'Số ngăn', opts: [['1 ngăn đông', key('so ngan', /^1/)], ['2 ngăn đông + mát', key('so ngan', /^2/)]] },
    { name: 'Dàn lạnh', opts: [['Dàn đồng', key('dan lanh', /dong/)], ['Dàn nhôm', key('dan lanh', /nhom/)]] },
    DUNG_TICH(),
  ],
  'Tủ mát': [
    { name: 'Số cánh', opts: [['1 cánh', range('so canh', 1, 2)], ['2 cánh', range('so canh', 2, 3)], ['3 cánh', range('so canh', 3, 4)]] },
    DUNG_TICH(),
  ],
};
// Trả về danh sách "Nhóm|Giá trị" mà sản phẩm có (chỉ trong ngành của nó).
export function featuresOf(group, thongSo) {
  const groups = FEATURES[group]; if (!groups) return [];
  const sp = specMap(thongSo), s = fold(thongSo);
  return groups.flatMap(g => g.opts.filter(([, f]) => f(sp, s)).map(([label]) => g.name + '|' + label));
}

export const isBlocked = note => /khong\s*(duoc\s*)?gui\s*gia/.test(fold(note));
export const isVerbal = note => /bao\s*mom|moi\s*mom|bao\s*mieng/.test(fold(note));
// Ghi chú cho khách: bỏ phần "báo mồm…" và "không gửi giá…".
export function customerNote(note) {
  return String(note || '').split(/\s*(?:[—|;\n]|\s-\s)\s*/).map(x => x.trim())
    .filter(x => x && !isVerbal(x) && !isBlocked(x) && x !== '0.00' && x !== '-').join(' — ');
}

function progId(code, p) {
  let h = 2166136261; const s = [code, p.gia, p.maCT, p.ngay, p.ghiChu].join('|');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

export function buildCatalog({ stockCsv, priceCsv, specsCsv }, now = new Date()) {
  const today = todayVN(now);
  const stockRows = parseCSV(stockCsv), specRows = parseCSV(specsCsv), priceRows = parseCSV(priceCsv);

  let sCode = 0, sQty = 3, sStart = 0;
  if (stockRows[0] && looksLikeHeader(stockRows[0])) {
    sCode = findCol(stockRows[0], [/^ma/], 0);
    sQty = findCol(stockRows[0], [/ton cuoi|so luong ton|^ton( |$)|cuoi ky|sl ton|so luong/], 3); sStart = 1;
  }
  const stock = new Map();
  for (const r of stockRows.slice(sStart)) {
    const k = normCode(r[sCode]); if (!k) continue;
    const raw = (r[sQty] ?? '').trim();
    const n = Number(raw.replace(/\./g, '').replace(',', '.'));
    const prev = stock.get(k);
    if (prev && Number.isFinite(prev.n) && Number.isFinite(n)) prev.n += n, prev.raw = String(prev.n);
    else stock.set(k, { raw, n: raw === '' ? NaN : n });
  }

  let pCode = 0, pSpec = 2, pStart = 0;
  if (specRows[0] && looksLikeHeader(specRows[0])) {
    pCode = findCol(specRows[0], [/^ma/], 0); pSpec = findCol(specRows[0], [/thong so|mo ta|dac diem/], 2); pStart = 1;
  }
  const specs = new Map();
  for (const r of specRows.slice(pStart)) { const k = normCode(r[pCode]); if (k && r[pSpec]) specs.set(k, r[pSpec]); }

  // Bảng giá: app cũ luôn bỏ dòng đầu (tiêu đề).
  let c = { code: 0, name: 1, model: 2, base: 3, ck: 4, price: 5, date: 6, prog: 7, note: 8 }, start = 1;
  if (priceRows[0] && looksLikeHeader(priceRows[0])) {
    const h = priceRows[0];
    c = {
      code: findCol(h, [/^ma (noi bo|vt|vat tu|hang)$/, /^ma$/], 0),
      name: findCol(h, [/ten/], 1),
      model: findCol(h, [/model/], 2),
      base: findCol(h, [/gia goc|gia ban$|^gia niem yet/], 3),
      ck: findCol(h, [/chiet khau|^ck|ho tro/], 4),
      price: findCol(h, [/gia cuoi|gia sau|gia ban cuoi/], 5),
      date: findCol(h, [/ngay/], 6),
      prog: findCol(h, [/ma ct|so cskm|chuong trinh/], 7),
      note: findCol(h, [/ghi chu|dieu kien|khuyen mai/], 8),
    };
  } else if (priceRows[0] && money(priceRows[0][5]) > 0) start = 0;

  const items = new Map(), errors = [];
  priceRows.slice(start).forEach((r, i) => {
    const code = normCode(r[c.code]); if (!code) return;
    const gia = money(r[c.price]);
    if (gia <= 0) { if ((r[c.price] || '').trim()) errors.push(`Dòng ${i + start + 1} (${code}): giá "${r[c.price]}" không đọc được`); return; }
    const ghiChu = (r[c.note] || '').trim();
    const ngay = parseDate(r[c.date]);
    const ck = money(r[c.ck]);
    const p = {
      gia, giaGoc: money(r[c.base]) || null, ck: ck || null, ngay, ngayRaw: (r[c.date] || '').trim(),
      maCT: (r[c.prog] || '').trim().replace(/^0\.00$/, ''), ghiChu,
    };
    p.id = progId(code, p);
    p.moi = !!ngay && ngay === today;
    p.giamSau = p.moi && ck > 500000;
    p.baoMom = isVerbal(ghiChu);
    p.cam = isBlocked(ghiChu);
    p.khach = customerNote(ghiChu);
    p.le = /\b(ban )?le\b/.test(fold(ghiChu + ' ' + p.maCT)); // chương trình giá lẻ (app cũ ưu tiên làm giá đại diện)
    if (!items.has(code)) {
      const ten = (r[c.name] || code).trim();
      const st = stock.get(code);
      const thongSo = specs.get(code) || '';
      items.set(code, {
        ma: code, model: (r[c.model] || '').trim(), ten,
        ton: st ? st.raw : '', tonSo: st && Number.isFinite(st.n) ? st.n : null,
        thongSo, brand: brandOf(ten, code), group: groupOf(ten),
        tags: tagsOf(ten + ' ' + thongSo), programs: [],
      });
      const it0 = items.get(code);
      it0.inv = inverterOf(it0.group, ten, thongSo);
      it0.feats = featuresOf(it0.group, thongSo);
    }
    const it = items.get(code);
    if (!it.programs.some(x => x.id === p.id)) it.programs.push(p);
  });

  const list = [...items.values()];
  for (const it of list) {
    it.programs.sort((a, b) => (b.ngay || '').localeCompare(a.ngay || '') || a.gia - b.gia);
    const min = Math.min(...it.programs.map(p => p.gia));
    it.programs.forEach(p => { p.reNhat = p.gia === min && it.programs.length > 1; });
    it.giaTu = min;
    it.moi = it.programs.some(p => p.moi);
    it.giamSau = it.programs.some(p => p.giamSau);
  }
  list.sort((a, b) => a.brand.localeCompare(b.brand, 'vi') || a.ten.localeCompare(b.ten, 'vi'));
  return { items: list, errors, counts: { stock: stock.size, specs: specs.size, priceRows: Math.max(0, priceRows.length - start) } };
}

export function findProgram(catalog, code, id) {
  const it = catalog.items.find(x => x.ma === code);
  const p = it && it.programs.find(x => x.id === id);
  return p ? { item: it, prog: p } : null;
}
