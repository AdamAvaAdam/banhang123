// Tra cứu hàng hóa: đọc 3 tab Google Sheets đã xuất bản (như app Sales Pro cũ), ghép tồn – giá – thông số theo mã.
import { buildCatalog, FEATURES } from './sheets.mjs';
import { open as unlockBox, sha256 } from './lock.mjs';

// Link Sheets được mã hóa bằng mật khẩu đăng nhập (assets/lock.mjs); không có mật khẩu thì không đọc được.
const BOX = {"salt": "80741f6056a5a405d6b08b6386e4bcb6", "check": "5689186c2970f0e0", "data": "24f4f25c676497d89d380744da9b36a5b3f62f7ba1d4d8788c12dcd75a84343453db99806d0c7896e5dcd8e3f0a39cd6d4b7d2b427ae8927de054a4ca6ec158099c2da02cef4ac5e128831c85a62f83641aedb9210b37862db433b7892acc79b35c7f200a0a235dac5e50de88fbc5cd809c3bb039beee009fbe7a34fedd4fd2100d92c"};
const KEY = 'vt-tracuu-k', LKEY = 'vt-tracuu-lk';
// Địa chỉ ứng dụng web Apps Script (apps-script/Code.gs) để tạo link xem giá cho khách. Để trống = chưa cài.
const LINK_API = 'https://script.google.com/macros/s/AKfycbwmEbtWJ9F6Wbiu5D-AY7CSLPBIuHT9I0GuUoy8_s6rySwjHSENHc2IEg8yVIyPFxhhFA/exec';
const linkKeyOf = pw => [...sha256(new TextEncoder().encode('vt-link|' + String(pw).normalize('NFC')))].map(b => b.toString(16).padStart(2, '0')).join('');
let SRC = null;
function setSources(base) {
  SRC = {
    stockCsv: base + '?gid=656473693&single=true&output=csv',
    priceCsv: base + '?gid=1327420648&single=true&output=csv',
    specsCsv: base + '?gid=1649169229&single=true&output=csv',
  };
}
const CACHE = 'vt-tracuu-v1';

const $ = id => document.getElementById(id);
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
const vnd = n => Number(n || 0).toLocaleString('vi-VN') + 'đ';
const dmy = iso => iso ? iso.split('-').reverse().join('/') : '';
const p2 = n => String(n).padStart(2, '0');
const hm = ms => { const d = new Date(ms); return `${p2(d.getHours())}:${p2(d.getMinutes())} ${p2(d.getDate())}/${p2(d.getMonth() + 1)}`; };
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
}
function toast(t) { const n = $('toast'); n.textContent = t; n.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => n.hidden = true, 2400); }
async function copy(t, msg) {
  try { await navigator.clipboard.writeText(t); }
  catch { const a = el('textarea', { style: 'position:fixed;opacity:0' }); a.value = t; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); }
  toast(msg || 'Đã copy');
}

const S = { items: [], brand: '', limit: 80, open: new Set(), specOpen: new Set(), sel: new Map(), feat: new Set() };

function useCatalog(c, at, note) {
  S.items = c.items;
  for (const it of S.items) it._s = fold([it.ten, it.ma, it.model, it.thongSo, it.brand, it.group, it.tags.join(' '), ...it.programs.map(p => p.maCT + ' ' + p.ghiChu)].join(' '));
  $('dataTime').textContent = 'Dữ liệu lúc ' + hm(at);
  const w = [note, c.errors.length ? `Bỏ qua ${c.errors.length} dòng giá lỗi: ${c.errors.slice(0, 3).join('; ')}${c.errors.length > 3 ? '…' : ''}` : ''].filter(Boolean).join('\n');
  $('warn').hidden = !w; $('warn').textContent = w;
  const valid = new Set(S.items.flatMap(it => it.programs.map(p => it.ma + '|' + p.id)));
  for (const k of [...S.sel.keys()]) if (!valid.has(k)) S.sel.delete(k);
  buildFilters(); render(); renderCart();
}

async function load() {
  $('reload').disabled = true; $('dataTime').textContent = 'Đang đọc dữ liệu…';
  try {
    const t = Date.now();
    const texts = await Promise.all(Object.values(SRC).map(u => fetch(u + '&t=' + t, { cache: 'no-store' }).then(r => { if (!r.ok) throw Error('HTTP ' + r.status); return r.text(); })));
    const raw = Object.fromEntries(Object.keys(SRC).map((k, i) => [k, texts[i]]));
    const c = buildCatalog(raw);
    if (!c.items.length) throw Error('Bảng giá đọc được 0 mã hàng');
    try { localStorage.setItem(CACHE, JSON.stringify({ at: t, raw })); } catch {}
    useCatalog(c, t, '');
  } catch (e) {
    let saved = null; try { saved = JSON.parse(localStorage.getItem(CACHE) || 'null'); } catch {}
    if (saved) useCatalog(buildCatalog(saved.raw), saved.at, `Không đọc được Google Sheets (${e.message}). Đang xem dữ liệu lúc ${hm(saved.at)}.`);
    else { $('dataTime').textContent = ''; $('warn').hidden = false; $('warn').textContent = 'Không đọc được Google Sheets: ' + e.message; }
  } finally { $('reload').disabled = false; }
}

// ---------- Bộ lọc ----------
const count = arr => arr.reduce((m, x) => (m[x] = (m[x] || 0) + 1, m), {});
function buildFilters() {
  const brands = count(S.items.map(i => i.brand));
  const bc = $('brandChips'); bc.replaceChildren();
  const chip = (label, val) => el('button', { class: 'chip' + (S.brand === val ? ' on' : ''), onclick: () => { S.brand = S.brand === val ? '' : val; S.limit = 80; buildFilters(); render(); } }, label);
  bc.append(chip('Tất cả', ''), ...Object.keys(brands).sort((a, b) => (a === 'Khác') - (b === 'Khác') || brands[b] - brands[a]).map(b => chip(`${b} ${brands[b]}`, b)));
  const scope = S.items.filter(i => !S.brand || i.brand === S.brand);
  fill($('group'), 'Mọi ngành hàng', count(scope.map(i => i.group)));
}
function fill(sel, first, counts) {
  const cur = sel.value; sel.replaceChildren(el('option', { value: '' }, first));
  for (const k of Object.keys(counts).sort((a, b) => a.localeCompare(b, 'vi'))) sel.append(el('option', { value: k }, `${k} (${counts[k]})`));
  sel.value = counts[cur] ? cur : '';
}
// Lọc mọi điều kiện, trừ nhóm tính năng `skip` (để đếm số lượng cho từng nút tính năng).
function matches(i, skip) {
  const words = S._words, g = $('group').value, inv = $('invF').value, st = $('stockF').value, pf = $('progF').value, ct = S._ct, min = S._min, max = S._max;
  if (S.brand && i.brand !== S.brand) return false;
  if (g && i.group !== g) return false;
  if (inv && i.inv !== inv) return false;
  if (!words.every(w => i._s.includes(w))) return false;
  if (st && !(st === 'in' ? (i.tonSo == null ? i.ton !== '' && i.ton !== '0' : i.tonSo > 0) : (i.tonSo != null && i.tonSo <= 0))) return false;
  if (pf && !(pf === 'moi' ? i.moi : pf === 'giamsau' ? i.giamSau : i.programs.length > 1)) return false;
  if (ct && !i.programs.some(p => fold(p.maCT + ' ' + p.ghiChu).includes(ct))) return false;
  if (min != null && !i.programs.some(p => p.gia >= min)) return false;
  if (max != null && !i.programs.some(p => p.gia <= max)) return false;
  // Tính năng: cùng nhóm là HOẶC, khác nhóm là VÀ.
  const byGroup = {};
  for (const f of S.feat) { const n = f.split('|')[0]; if (n !== skip) (byGroup[n] ||= []).push(f); }
  return Object.values(byGroup).every(fs => fs.some(f => i.feats.includes(f)));
}
function prep() {
  S._words = fold($('q').value).split(/\s+/).filter(Boolean);
  S._ct = fold($('ct').value.trim());
  const tr = v => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n * 1e6 : null; };
  S._min = tr($('pMin').value); S._max = tr($('pMax').value);
}
function filtered() {
  prep();
  const list = S.items.filter(i => matches(i));
  const s = $('sort').value;
  if (s === 'price') list.sort((a, b) => a.giaTu - b.giaTu);
  else if (s === 'priceDesc') list.sort((a, b) => b.giaTu - a.giaTu);
  else if (s === 'stock') list.sort((a, b) => (b.tonSo ?? -1) - (a.tonSo ?? -1));
  else if (s === 'new') list.sort((a, b) => (b.moi - a.moi) || (b.giamSau - a.giamSau));
  return list;
}
// ---------- Nút tính năng theo ngành ----------
function renderFeat() {
  const box = $('feat'); box.replaceChildren();
  const g = $('group').value;
  const toggle = (cat, f) => {
    if ($('group').value !== cat) { $('group').value = cat; S.feat.clear(); } // bấm tính năng thì khóa luôn ngành hàng
    S.feat.has(f) ? S.feat.delete(f) : S.feat.add(f); S.limit = 80; render();
  };
  const chipsFor = (cat, groups, withHead) => {
    const out = [];
    for (const grp of groups) {
      const pool = S.items.filter(i => i.group === cat && matches(i, grp.name));
      const chips = grp.opts.map(([label]) => {
        const f = grp.name + '|' + label, n = pool.filter(i => i.feats.includes(f)).length, on = S.feat.has(f);
        return n || on ? el('button', { class: 'chip' + (on ? ' on' : ''), type: 'button', onclick: () => toggle(cat, f) }, `${label} ${n}`) : null;
      }).filter(Boolean);
      if (chips.length) out.push(withHead ? chips : el('div', { class: 'frow' }, el('span', { class: 'fname' }, grp.name), el('div', { class: 'chips' }, chips)));
    }
    return out;
  };
  if (g) {
    if (!FEATURES[g]) return;
    const clear = () => { $('group').value = ''; S.feat.clear(); S.limit = 80; render(); };
    box.append(el('div', { class: 'frow' }, el('span', { class: 'fname' }, 'Ngành hàng'),
      el('div', { class: 'chips' }, el('button', { class: 'chip on', type: 'button', title: 'Bỏ chọn ngành', onclick: clear }, g + ' ✕'))),
      ...chipsFor(g, FEATURES[g], false));
  } else {
    // Chưa chọn ngành: hiện tính năng của mọi ngành, bấm vào là khóa ngành đó.
    for (const cat of Object.keys(FEATURES)) {
      const chips = chipsFor(cat, FEATURES[cat], true).flat();
      if (chips.length) box.append(el('div', { class: 'frow' }, el('span', { class: 'fname' }, cat), el('div', { class: 'chips' }, chips)));
    }
  }
}
function activeFilters() {
  return ['group', 'invF', 'progF', 'sort', 'pMin', 'pMax', 'ct'].filter(id => $(id).value.trim()).length + ($('stockF').value !== 'in' ? 1 : 0) + S.feat.size;
}
for (const id of ['q', 'pMin', 'pMax', 'ct']) $(id).addEventListener('input', () => { S.limit = 80; $('qClear').hidden = !$('q').value; render(); });
for (const id of ['invF', 'stockF', 'progF', 'sort']) $(id).addEventListener('change', () => { S.limit = 80; render(); });
$('group').addEventListener('change', () => { S.feat.clear(); S.limit = 80; render(); });
$('qClear').onclick = () => { $('q').value = ''; $('qClear').hidden = true; $('q').focus(); render(); };
$('resetF').onclick = () => { for (const id of ['q', 'pMin', 'pMax', 'ct']) $(id).value = ''; for (const id of ['group', 'invF', 'progF', 'sort']) $(id).value = ''; $('stockF').value = 'in'; S.brand = ''; S.feat.clear(); buildFilters(); render(); };
$('reload').onclick = load;
$('fToggle').onclick = () => document.querySelector('.tools').classList.toggle('showf');
$('more').firstChild.onclick = () => { S.limit += 120; render(); };

// ---------- Danh sách ----------
const cleanName = t => t.replace(/[`'’]+$/, '').replace(/\s*\([^)]*\)\s*$/, '').trim();
const defaultProg = it => it.programs.find(p => p.le) || it.programs[0];
function stockBadge(it) {
  if (it.tonSo == null) {
    if (/^c[oó]$/i.test(it.ton.trim())) return el('span', { class: 'stock' }, 'Có nhiều hàng');
    return el('span', { class: 'stock unk', title: it.ton ? 'Trạng thái tồn trong Sheets' : 'Không có trong bảng tồn' }, it.ton || 'Tồn chưa rõ');
  }
  return el('span', { class: 'stock' + (it.tonSo > 0 ? '' : ' zero') }, it.tonSo > 0 ? 'Tồn ' + it.tonSo.toLocaleString('vi-VN') : 'Hết hàng');
}
function progRow(it, p) {
  const badges = [p.moi && el('span', { class: 'b new' }, 'CT mới'), p.giamSau && el('span', { class: 'b down' }, 'Giảm sâu'), p.reNhat && el('span', { class: 'b best' }, 'Rẻ nhất'), p.baoMom && el('span', { class: 'b verbal' }, 'Báo mồm'), p.cam && el('span', { class: 'b ban' }, 'Không gửi giá')];
  const k = it.ma + '|' + p.id;
  const cb = el('input', { type: 'checkbox', checked: S.sel.has(k), disabled: p.cam, title: 'Chọn để gửi khách', 'aria-label': 'Chọn ' + cleanName(it.ten) });
  cb.onchange = () => { cb.checked ? S.sel.set(k, selEntry(it, p)) : S.sel.delete(k); renderCart(); cb.closest('.prog').classList.toggle('on', cb.checked); };
  return el('label', { class: 'prog' + (p.cam ? ' banned' : '') + (S.sel.has(k) ? ' on' : '') }, cb,
    el('span', { class: 'gia' }, vnd(p.gia)),
    el('span', { class: 'pinfo' },
      el('span', { class: 'ctline' }, [p.maCT && 'CT ' + p.maCT, p.ngay && 'từ ' + dmy(p.ngay), p.ck && 'CK ' + vnd(p.ck)].filter(Boolean).join(' · '), ...badges),
      p.ghiChu ? el('span', { class: 'gnote' }, p.ghiChu) : null),
    el('button', { type: 'button', class: 'mini', title: 'Copy tên hàng, giá, chương trình', onclick: e => e.preventDefault() || copy(`${cleanName(it.ten)} - Giá: ${vnd(p.gia)}${p.maCT ? ' - CT ' + p.maCT : ''}${p.khach ? ' - ' + p.khach : ''}`, 'Đã copy: ' + cleanName(it.ten)) }, 'Copy'));
}
function card(it) {
  const open = S.open.has(it.ma), def = defaultProg(it);
  const shown = open ? it.programs : [def];
  const rest = it.programs.length - shown.length;
  return el('article', { class: 'item' },
    el('div', { class: 'head' },
      el('div', { class: 'title' }, el('b', {}, it.ten), el('span', { class: 'sub' }, [it.model && it.model !== it.ten ? it.model : it.ma, it.brand, it.group].filter(Boolean).join(' · '))),
      el('div', { class: 'right' }, stockBadge(it), el('span', { class: 'from' }, (it.programs.length > 1 ? 'từ ' : '') + vnd(it.giaTu)))),
    it.tags.length ? el('div', { class: 'tags' }, it.tags.map(t => el('span', {}, t))) : null,
    it.thongSo ? el('div', { class: 'spec' + (S.specOpen.has(it.ma) ? ' open' : ''), title: 'Bấm để xem đủ thông số', onclick: () => { S.specOpen.has(it.ma) ? S.specOpen.delete(it.ma) : S.specOpen.add(it.ma); render(); } }, it.thongSo) : null,
    el('div', { class: 'progs' }, shown.map(p => progRow(it, p))),
    rest > 0 || open ? el('button', { class: 'link', onclick: () => { open ? S.open.delete(it.ma) : S.open.add(it.ma); render(); } }, open ? 'Thu gọn' : `+ ${rest} mức giá / chương trình khác`) : null);
}
function render() {
  const list = filtered();
  renderFeat();
  $('count').textContent = `${list.length} / ${S.items.length} mã`;
  const nf = activeFilters(); $('fToggle').textContent = nf ? `Bộ lọc (${nf} đang bật)` : 'Bộ lọc: còn hàng';
  const box = $('list'); box.replaceChildren(...list.slice(0, S.limit).map(card));
  if (!list.length) box.append(el('p', { class: 'empty' }, S.items.length ? 'Không có mã nào khớp bộ lọc.' : 'Chưa có dữ liệu.'));
  $('more').hidden = list.length <= S.limit;
}

// ---------- Link xem giá cho khách ----------
// Dòng đã chọn: n, p gửi lên link khách; ct, kh, bm dùng cho tin Zalo dạng chữ.
const selEntry = (it, p) => ({ n: cleanName(it.ten), p: p.gia, ct: p.maCT, kh: p.khach, bm: p.baoMom });
const pickDefault = it => it.programs.find(x => x.le && !x.cam) || it.programs.find(x => !x.cam);
$('copyZalo').onclick = () => {
  const rows = [...S.sel.values()]; if (!rows.length) return;
  const bm = rows.filter(r => r.bm);
  if (bm.length && !confirm(`Có ${bm.length} dòng ghi chú "Báo mồm":\n${bm.slice(0, 6).map(r => '• ' + r.n).join('\n')}\n\nVẫn copy giá bằng chữ?`)) return;
  const by = new Map(); for (const r of rows) (by.get(r.n) || by.set(r.n, []).get(r.n)).push(r);
  let t = '', i = 0;
  for (const [n, ps] of by) {
    t += `${++i}. ${n}\n`;
    for (const r of ps) t += `   • ${vnd(r.p)}${r.ct ? ' – CT ' + r.ct : ''}${r.kh ? ' – ' + r.kh : ''}\n`;
  }
  copy(t.trim(), `Đã copy tin nhắn ${rows.length} dòng giá — dán vào Zalo để gửi`);
};
function renderCart() { $('selCount').textContent = S.sel.size; $('cart').hidden = S.sel.size === 0; document.body.classList.toggle('has-cart', S.sel.size > 0); }
$('selClear').onclick = () => { S.sel.clear(); renderCart(); render(); };
$('selNone').onclick = () => { S.sel.clear(); renderCart(); render(); };
// Chọn tất cả: mỗi mã đang lọc chọn mức giá mặc định (giá lẻ, hoặc giá mới nhất); bỏ qua dòng "Không gửi giá".
$('selAll').onclick = () => {
  let n = 0;
  for (const it of filtered()) {
    if (it.programs.some(p => S.sel.has(it.ma + '|' + p.id))) continue;
    const p = it.programs.find(x => x.le && !x.cam) || it.programs.find(x => !x.cam);
    if (p) { S.sel.set(it.ma + '|' + p.id, selEntry(it, p)); n++; }
  }
  renderCart(); render();
  toast(`Đã chọn thêm ${n} mã` + (S.sel.size > 40 ? ' — mỗi link khách tối đa 40 dòng, lọc bớt trước khi tạo link' : ''));
};
$('makeLink').onclick = () => {
  $('lkList').replaceChildren(...[...S.sel.values()].map(x => el('div', { class: 'pv' }, el('span', {}, x.n), el('b', {}, vnd(x.p)))));
  $('lkResult').replaceChildren(); $('lkErr').textContent = ''; $('lkForm').hidden = false; $('lkCreate').hidden = false;
  let has = false; try { has = !!localStorage.getItem(LKEY); } catch {}
  $('lkPassWrap').hidden = has;
  $('dlgLink').showModal();
};
$('lkCreate').onclick = async () => {
  $('lkErr').textContent = '';
  if (!LINK_API) { $('lkErr').textContent = 'Chưa cài phần tạo link (Apps Script). Báo anh Dũng.'; return; }
  let key = null; try { key = localStorage.getItem(LKEY); } catch {}
  if (!key) {
    const pw = $('lkPass').value; if (!pw) { $('lkErr').textContent = 'Nhập mật khẩu.'; return; }
    key = linkKeyOf(pw);
  }
  if (S.sel.size > 40) { $('lkErr').textContent = `Đang chọn ${S.sel.size} dòng; mỗi link tối đa 40. Bỏ bớt rồi tạo lại.`; return; }
  const count = Math.max(1, Math.min(50, parseInt($('lkCount').value, 10) || 1));
  $('lkCreate').disabled = true; $('lkCreate').textContent = 'Đang tạo…';
  try {
    const r = await fetch(LINK_API, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key, count, items: [...S.sel.values()] }) });
    const j = await r.json();
    if (!j.ok) throw Error(j.error || 'Không tạo được link');
    try { localStorage.setItem(LKEY, key); } catch {}
    $('lkForm').hidden = true; $('lkCreate').hidden = true;
    const rows = j.links.map((u, i) => el('div', { class: 'lkrow' }, el('span', { class: 'sub' }, j.links.length > 1 ? `Khách ${i + 1}` : 'Link'), el('input', { readonly: true, value: u }), el('button', { type: 'button', class: 'ghost small', onclick: ev => { copy(u, 'Đã copy link ' + (i + 1)); ev.target.textContent = 'Đã copy'; } }, 'Copy')));
    $('lkResult').replaceChildren(el('p', { class: 'muted' }, `Mỗi link xem được 20 phút kể từ lúc khách mở. Chưa mở thì tự đóng lúc ${hm(j.closesUnopenedAt)}.`), ...rows,
      j.links.length > 1 ? el('button', { type: 'button', class: 'ghost wide', onclick: () => copy(j.links.join('\n'), 'Đã copy tất cả link') }, 'Copy tất cả') : null);
    if (j.links.length === 1) copy(j.links[0], 'Đã tạo và copy link');
  } catch (e) {
    if (/mật khẩu/i.test(e.message)) { try { localStorage.removeItem(LKEY); } catch {} $('lkPassWrap').hidden = false; }
    $('lkErr').textContent = e.message === 'Failed to fetch' ? 'Không kết nối được Google. Thử lại.' : e.message;
  } finally { $('lkCreate').disabled = false; $('lkCreate').textContent = 'Tạo link'; }
};

// ---------- Mật khẩu ----------
function start() { document.body.classList.remove('locked'); $('gate').hidden = true; load(); }
$('gateForm').onsubmit = e => {
  e.preventDefault();
  const btn = $('gateGo'); btn.disabled = true; $('gateMsg').textContent = '';
  setTimeout(() => {
    const base = unlockBox(BOX, $('gatePass').value);
    btn.disabled = false;
    if (!base) { $('gateMsg').textContent = 'Sai mật khẩu.'; $('gatePass').select(); return; }
    try { localStorage.setItem(KEY, base); localStorage.setItem(LKEY, linkKeyOf($('gatePass').value)); } catch {}
    setSources(base); start();
  }, 30);
};
$('lockBtn').onclick = () => {
  try { localStorage.removeItem(KEY); localStorage.removeItem(LKEY); localStorage.removeItem(CACHE); } catch {}
  location.reload();
};
let savedBase = null; try { savedBase = localStorage.getItem(KEY); } catch {}
if (savedBase && /^https:\/\/docs\.google\.com\//.test(savedBase)) { setSources(savedBase); start(); }
else { $('gate').hidden = false; $('gatePass').focus(); }
document.addEventListener('visibilitychange', () => { if (SRC && !document.hidden && Date.now() - (load.at || 0) > 5 * 60e3) { load.at = Date.now(); load(); } });
load.at = Date.now();
