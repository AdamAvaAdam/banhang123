'use strict';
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
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e[k] = v; else if (k === 'text') e.textContent = v; else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
}
async function api(path, data) {
  const r = await fetch(path, data === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
  if (r.status === 401 && !path.includes('/me')) { location.replace('/dang-nhap'); throw Error('Hết phiên'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(j.error || 'Lỗi ' + r.status);
  return j;
}
function toast(t) { const n = $('toast'); n.textContent = t; n.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => n.hidden = true, 2600); }
async function copy(t, msg = 'Đã copy') {
  try { await navigator.clipboard.writeText(t); }
  catch { const a = el('textarea', { style: 'position:fixed;opacity:0' }); a.value = t; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); }
  toast(msg);
}

const S = { me: null, items: [], company: '', defaultHours: 24, sel: new Map(), open: new Set(), specOpen: new Set(), brand: '', limit: 80, links: [] };
const key = (ma, id) => ma + '|' + id;

// ---------- Khởi động ----------
(async () => {
  const st = await api('/api/state');
  if (!st.user) return location.replace('/dang-nhap');
  S.me = st.user;
  $('meBtn').textContent = S.me.name || S.me.u;
  if (S.me.role === 'admin') { $('tabAdmin').hidden = false; $('allLinksWrap').hidden = false; }
  try { const saved = JSON.parse(sessionStorage.getItem('bh-sel') || '[]'); for (const k of saved) S.sel.set(k, true); } catch {}
  await loadData(false);
})();

async function loadData(refresh) {
  $('reload').disabled = true; $('dataTime').textContent = 'Đang đọc dữ liệu…';
  try {
    const d = await api('/api/data' + (refresh ? '?refresh=1' : ''));
    S.items = d.items; S.company = d.company; S.defaultHours = d.defaultHours || 24;
    for (const it of S.items) it._s = fold([it.ten, it.ma, it.model, it.thongSo, it.brand, it.group, it.tags.join(' '), ...it.programs.map(p => p.maCT + ' ' + p.ghiChu)].join(' '));
    // Bỏ các dòng đã chọn không còn trong bảng giá mới.
    const valid = new Set(S.items.flatMap(it => it.programs.map(p => key(it.ma, p.id))));
    for (const k of [...S.sel.keys()]) if (!valid.has(k)) S.sel.delete(k);
    $('dataTime').textContent = d.fetchedAt ? 'Dữ liệu lúc ' + hm(d.fetchedAt) : 'Chưa có dữ liệu';
    const w = [d.warning, d.errors.length ? `Bỏ qua ${d.errors.length} dòng giá lỗi: ${d.errors.slice(0, 3).join('; ')}${d.errors.length > 3 ? '…' : ''}` : ''].filter(Boolean).join('\n');
    $('warn').hidden = !w; $('warn').textContent = w;
    buildFilters(); render();
  } catch (e) { $('dataTime').textContent = ''; $('warn').hidden = false; $('warn').textContent = e.message; }
  finally { $('reload').disabled = false; }
}

// ---------- Bộ lọc ----------
function buildFilters() {
  const count = (arr) => arr.reduce((m, x) => (m[x] = (m[x] || 0) + 1, m), {});
  const brands = count(S.items.map(i => i.brand));
  const bc = $('brandChips'); bc.replaceChildren();
  const chip = (label, val) => el('button', { class: 'chip' + (S.brand === val ? ' on' : ''), onclick: () => { S.brand = S.brand === val ? '' : val; S.limit = 80; buildFilters(); render(); } }, label);
  bc.append(chip('Tất cả', ''), ...Object.keys(brands).sort((a, b) => (a === 'Khác') - (b === 'Khác') || brands[b] - brands[a]).map(b => chip(`${b} ${brands[b]}`, b)));
  if (S.brand === '') bc.firstChild.classList.add('on');
  const scope = S.items.filter(i => !S.brand || i.brand === S.brand);
  fill($('group'), 'Mọi ngành hàng', count(scope.map(i => i.group)));
  fill($('tag'), 'Mọi dòng / tính năng', count(scope.flatMap(i => i.tags)));
}
function fill(sel, first, counts) {
  const cur = sel.value; sel.replaceChildren(el('option', { value: '' }, first));
  for (const k of Object.keys(counts).sort((a, b) => a.localeCompare(b, 'vi'))) sel.append(el('option', { value: k }, `${k} (${counts[k]})`));
  sel.value = counts[cur] ? cur : '';
}
function filtered() {
  const words = fold($('q').value).split(/\s+/).filter(Boolean);
  const g = $('group').value, t = $('tag').value, st = $('stockF').value, pf = $('progF').value, ct = fold($('ct').value.trim());
  const tr = v => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n * 1e6 : null; };
  const min = tr($('pMin').value), max = tr($('pMax').value);
  let list = S.items.filter(i =>
    (!S.brand || i.brand === S.brand) && (!g || i.group === g) && (!t || i.tags.includes(t)) &&
    words.every(w => i._s.includes(w)) &&
    (!st || (st === 'in' ? (i.tonSo == null ? i.ton !== '' && i.ton !== '0' : i.tonSo > 0) : (i.tonSo != null && i.tonSo <= 0))) &&
    (!pf || (pf === 'moi' ? i.moi : pf === 'giamsau' ? i.giamSau : i.programs.length > 1)) &&
    (!ct || i.programs.some(p => fold(p.maCT + ' ' + p.ghiChu).includes(ct))) &&
    (min == null || i.programs.some(p => p.gia >= min)) && (max == null || i.programs.some(p => p.gia <= max)));
  const s = $('sort').value;
  if (s === 'price') list.sort((a, b) => a.giaTu - b.giaTu);
  else if (s === 'priceDesc') list.sort((a, b) => b.giaTu - a.giaTu);
  else if (s === 'stock') list.sort((a, b) => (b.tonSo ?? -1) - (a.tonSo ?? -1));
  else if (s === 'new') list.sort((a, b) => (b.moi - a.moi) || (b.giamSau - a.giamSau));
  return list;
}
for (const id of ['q', 'pMin', 'pMax', 'ct']) $(id).addEventListener('input', () => { S.limit = 80; $('qClear').hidden = !$('q').value; render(); });
for (const id of ['group', 'tag', 'stockF', 'progF', 'sort']) $(id).addEventListener('change', () => { S.limit = 80; render(); });
$('qClear').onclick = () => { $('q').value = ''; $('qClear').hidden = true; $('q').focus(); render(); };
$('resetF').onclick = () => { for (const id of ['q', 'pMin', 'pMax', 'ct']) $(id).value = ''; for (const id of ['group', 'tag', 'progF', 'sort']) $(id).value = ''; $('stockF').value = 'in'; S.brand = ''; buildFilters(); render(); };
$('reload').onclick = () => loadData(true);
$('fToggle').onclick = () => $('tra').querySelector('.tools').classList.toggle('showf');
function activeFilters() {
  return ['group', 'tag', 'progF', 'sort', 'pMin', 'pMax', 'ct'].filter(id => $(id).value.trim()).length + ($('stockF').value !== 'in' ? 1 : 0);
}
$('more').firstChild.onclick = () => { S.limit += 120; render(); };

// ---------- Danh sách ----------
const defaultProg = it => it.programs.find(p => p.le && !p.cam) || it.programs.find(p => !p.cam) || it.programs[0];
function stockBadge(it) {
  if (it.tonSo == null) return el('span', { class: 'stock unk', title: 'Không có trong bảng tồn' }, it.ton || 'Tồn ?');
  return el('span', { class: 'stock' + (it.tonSo > 0 ? '' : ' zero') }, it.tonSo > 0 ? 'Tồn ' + it.tonSo.toLocaleString('vi-VN') : 'Hết hàng');
}
function progRow(it, p) {
  const k = key(it.ma, p.id), on = S.sel.has(k);
  const cb = el('input', { type: 'checkbox', checked: on, disabled: p.cam, 'aria-label': `Chọn ${it.ten} giá ${vnd(p.gia)}` });
  cb.onchange = () => { cb.checked ? S.sel.set(k, true) : S.sel.delete(k); saveSel(); render(); };
  const badges = [p.moi && el('span', { class: 'b new' }, 'CT mới'), p.giamSau && el('span', { class: 'b down' }, 'Giảm sâu'), p.reNhat && el('span', { class: 'b best' }, 'Rẻ nhất'), p.baoMom && el('span', { class: 'b verbal' }, 'Báo mồm'), p.cam && el('span', { class: 'b ban' }, 'Không gửi giá')];
  return el('label', { class: 'prog' + (on ? ' on' : '') + (p.cam ? ' banned' : '') }, cb,
    el('span', { class: 'gia' }, vnd(p.gia)),
    el('span', { class: 'pinfo' },
      el('span', { class: 'ctline' }, [p.maCT && 'CT ' + p.maCT, p.ngay && 'từ ' + dmy(p.ngay), p.ck && 'CK ' + vnd(p.ck)].filter(Boolean).join(' · '), ...badges),
      p.ghiChu ? el('span', { class: 'gnote' }, p.ghiChu) : null),
    el('button', { type: 'button', class: 'mini', title: 'Copy giá này', onclick: e => { e.preventDefault(); copy(zaloLine(it, p), 'Đã copy: ' + it.ten); } }, 'Copy'));
}
function card(it) {
  const anySel = it.programs.some(p => S.sel.has(key(it.ma, p.id)));
  const def = defaultProg(it), open = S.open.has(it.ma);
  const shown = open ? it.programs : [...new Set([def, ...it.programs.filter(p => S.sel.has(key(it.ma, p.id)))])];
  const rest = it.programs.length - shown.length;
  const head = el('div', { class: 'head', onclick: () => { // chạm vào tên = chọn / bỏ chọn nhanh
    if (anySel) it.programs.forEach(p => S.sel.delete(key(it.ma, p.id))); else if (!def.cam) S.sel.set(key(it.ma, def.id), true);
    saveSel(); render();
  } },
    el('div', { class: 'title' }, el('b', {}, it.ten), el('span', { class: 'sub' }, [it.model && it.model !== it.ten ? it.model : it.ma, it.brand, it.group].filter(Boolean).join(' · '))),
    el('div', { class: 'right' }, stockBadge(it), el('span', { class: 'from' }, (it.programs.length > 1 ? 'từ ' : '') + vnd(it.giaTu))));
  const spec = it.thongSo ? el('div', { class: 'spec' + (S.specOpen.has(it.ma) ? ' open' : ''), onclick: () => { S.specOpen.has(it.ma) ? S.specOpen.delete(it.ma) : S.specOpen.add(it.ma); render(); } }, it.thongSo) : null;
  return el('article', { class: 'item' + (anySel ? ' sel' : '') }, head,
    it.tags.length ? el('div', { class: 'tags' }, it.tags.map(t => el('span', {}, t))) : null, spec,
    el('div', { class: 'progs' }, shown.map(p => progRow(it, p))),
    rest > 0 || open ? el('button', { class: 'link', onclick: () => { open ? S.open.delete(it.ma) : S.open.add(it.ma); render(); } }, open ? 'Thu gọn' : `+ ${rest} mức giá / chương trình khác`) : null);
}
function render() {
  const list = filtered();
  $('count').textContent = `${list.length} / ${S.items.length} mã`;
  const nf = activeFilters(); $('fToggle').textContent = nf ? `Bộ lọc (${nf} đang bật)` : 'Bộ lọc: còn hàng';
  const box = $('list'); box.replaceChildren(...list.slice(0, S.limit).map(card));
  if (!list.length) box.append(el('p', { class: 'empty' }, S.items.length ? 'Không có mã nào khớp bộ lọc.' : 'Chưa có dữ liệu.'));
  $('more').hidden = list.length <= S.limit;
  $('selCount').textContent = S.sel.size; $('cart').hidden = S.sel.size === 0 || $('tra').hidden;
  document.body.classList.toggle('has-cart', S.sel.size > 0);
}
function saveSel() { try { sessionStorage.setItem('bh-sel', JSON.stringify([...S.sel.keys()])); } catch {} }
$('selClear').onclick = () => { S.sel.clear(); saveSel(); render(); };

function selectedRows() {
  const out = [];
  for (const it of S.items) for (const p of it.programs) if (S.sel.has(key(it.ma, p.id))) out.push({ it, p });
  return out;
}
const cleanName = t => t.replace(/[`'’]+$/, '').replace(/\s*\([^)]*\)\s*$/, '').trim();
function zaloLine(it, p) { return `${cleanName(it.ten)} - Giá: ${vnd(p.gia)}${p.maCT ? ' - CT ' + p.maCT : ''}${p.khach ? ' - ' + p.khach : ''}`; }
function verbalOk(rows) {
  const v = rows.filter(r => r.p.baoMom);
  return !v.length || confirm(`Có ${v.length} dòng ghi chú "Báo mồm":\n${v.slice(0, 6).map(r => '• ' + cleanName(r.it.ten)).join('\n')}\n\nVẫn gửi giá bằng chữ cho khách?`);
}
$('copyZalo').onclick = () => {
  const rows = selectedRows(); if (!rows.length || !verbalOk(rows)) return;
  const d = new Date(); let t = `BÁO GIÁ ${S.company.toUpperCase()} – ${p2(d.getDate())}/${p2(d.getMonth() + 1)}\n`;
  const by = new Map(); for (const r of rows) (by.get(r.it) || by.set(r.it, []).get(r.it)).push(r.p);
  let i = 0; for (const [it, ps] of by) {
    t += `\n${++i}. ${cleanName(it.ten)}\n`;
    for (const p of ps) t += `   • ${vnd(p.gia)}${p.maCT ? ' – CT ' + p.maCT : ''}${p.khach ? ' – ' + p.khach : ''}\n`;
  }
  copy(t.trim(), `Đã copy ${rows.length} dòng giá, dán vào Zalo`);
};

// ---------- Tạo link riêng ----------
let expChoice = null;
function expiresFrom(c) {
  const now = Date.now();
  if (c === 'eod') { const d = new Date(); d.setHours(23, 59, 0, 0); return d.getTime(); }
  if (c === 'custom') { const v = $('lkCustom').value; return v ? new Date(v).getTime() : NaN; }
  return now + Number(c) * 3600e3;
}
function setExp(c) {
  expChoice = c;
  for (const b of $('lkExp').children) b.classList.toggle('on', b.dataset.h === String(c));
  $('lkCustom').hidden = c !== 'custom';
  const e = expiresFrom(c);
  $('lkExpText').textContent = Number.isFinite(e) ? 'Khách xem được đến ' + hm(e) + '. Hết hạn trang tự ẩn giá.' : 'Chọn ngày giờ hết hạn.';
}
for (const b of $('lkExp').children) b.onclick = () => setExp(b.dataset.h);
$('lkCustom').oninput = () => setExp('custom');
$('makeLink').onclick = () => {
  const rows = selectedRows(); if (!rows.length) return;
  $('linkForm').hidden = false; $('linkDone').hidden = true; $('lkCreate').hidden = false; $('lkErr').textContent = '';
  const h = String(S.defaultHours);
  if (![...$('lkExp').children].some(b => b.dataset.h === h)) { const d = new Date(Date.now() + S.defaultHours * 3600e3); $('lkCustom').value = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`; setExp('custom'); } else setExp(h);
  $('lkPreview').replaceChildren(...rows.map(r => el('div', { class: 'pv' }, el('span', {}, cleanName(r.it.ten)), el('b', {}, vnd(r.p.gia)), (r.p.maCT || r.p.khach) ? el('small', {}, [r.p.maCT && 'CT ' + r.p.maCT, r.p.khach].filter(Boolean).join(' · ')) : null)));
  const v = rows.filter(r => r.p.baoMom).length;
  $('lkWarn').hidden = !v; $('lkWarn').textContent = v ? `${v} dòng có ghi chú "Báo mồm" — kiểm tra trước khi gửi giá bằng chữ.` : '';
  $('dlgLink').showModal(); $('lkCustomer').focus();
};
$('lkCreate').onclick = async () => {
  const rows = selectedRows(); $('lkErr').textContent = '';
  if (!$('lkCustomer').value.trim()) { $('lkErr').textContent = 'Nhập tên khách / đại lý.'; return; }
  const expiresAt = expiresFrom(expChoice);
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now() + 5 * 60e3) { $('lkErr').textContent = 'Thời hạn phải sau ít nhất 5 phút.'; return; }
  if (rows.some(r => r.p.baoMom) && !confirm('Có dòng "Báo mồm". Vẫn tạo link có giá?')) return;
  $('lkCreate').disabled = true;
  try {
    const r = await api('/api/links', { customer: $('lkCustomer').value, expiresAt, showSpecs: $('lkSpecs').checked, note: $('lkNote').value, items: rows.map(x => ({ ma: x.it.ma, id: x.p.id })) });
    const url = location.origin + r.path;
    $('ldUrl').value = url; $('ldOpen').href = url; $('ldExp').textContent = hm(r.link.expiresAt);
    $('ldCopyMsg').onclick = () => copy(`${S.company} gửi Quý Đối Tác ${r.link.customer} báo giá riêng (áp dụng đến ${hm(r.link.expiresAt)}):\n${url}`, 'Đã copy, dán vào Zalo');
    $('linkForm').hidden = true; $('linkDone').hidden = false; $('lkCreate').hidden = true;
    copy(url, 'Đã tạo và copy link');
  } catch (e) { $('lkErr').textContent = e.message; }
  finally { $('lkCreate').disabled = false; }
};
$('ldCopy').onclick = () => copy($('ldUrl').value, 'Đã copy link');

// ---------- Tab ----------
for (const b of $('tabs').children) b.onclick = () => {
  for (const x of $('tabs').children) x.classList.toggle('on', x === b);
  for (const id of ['tra', 'links', 'admin']) $(id).hidden = id !== b.dataset.tab;
  $('cart').hidden = b.dataset.tab !== 'tra' || S.sel.size === 0;
  if (b.dataset.tab === 'links') loadLinks();
  if (b.dataset.tab === 'admin') loadAdmin();
};

// ---------- Link đã gửi ----------
const STATUS = { active: 'Đang mở', expired: 'Hết hạn', revoked: 'Đã thu hồi' };
async function loadLinks() {
  const box = $('linkList'); box.replaceChildren(el('p', { class: 'muted' }, 'Đang tải…'));
  try {
    const { list } = await api('/api/links' + ($('allLinks').checked ? '?all=1' : ''));
    box.replaceChildren();
    if (!list.length) return box.append(el('p', { class: 'empty' }, 'Chưa tạo link nào.'));
    for (const l of list) {
      const url = location.origin + '/b/' + l.id;
      box.append(el('article', { class: 'item link-item ' + l.status },
        el('div', { class: 'head' }, el('div', { class: 'title' }, el('b', {}, l.customer),
          el('span', { class: 'sub' }, `${l.itemCount} dòng giá · tạo ${hm(l.createdAt)}${l.createdBy !== S.me.u ? ' · ' + (l.createdByName || l.createdBy) : ''}`)),
          el('div', { class: 'right' }, el('span', { class: 'stat ' + l.status }, STATUS[l.status]), el('span', { class: 'sub' }, (l.status === 'active' ? 'đến ' : 'hạn ') + hm(l.expiresAt)))),
        el('div', { class: 'sub' }, l.items.slice(0, 4).map(i => `${cleanName(i.ten)} ${vnd(i.gia)}`).join(' · ') + (l.itemCount > 4 ? ' …' : '')),
        el('div', { class: 'sub views' }, l.views ? `Khách đã mở ${l.views} lần · lần cuối ${hm(l.lastView)}` : 'Khách chưa mở'),
        el('div', { class: 'actions' },
          l.status === 'active' ? el('button', { class: 'ghost small', onclick: () => copy(url, 'Đã copy link') }, 'Copy link') : null,
          el('button', { class: 'ghost small', onclick: () => extend(l) }, l.status === 'active' ? 'Gia hạn +24 giờ' : 'Mở lại 24 giờ'),
          l.status === 'active' ? el('button', { class: 'ghost small danger', onclick: () => revoke(l) }, 'Thu hồi') : null,
          l.views ? el('button', { class: 'ghost small', onclick: () => showViews(l) }, 'Xem lượt mở') : null,
          el('a', { class: 'ghost small btnlink', href: url, target: '_blank', rel: 'noopener' }, 'Xem trang'))));
    }
  } catch (e) { box.replaceChildren(el('p', { class: 'error' }, e.message)); }
}
$('allLinks').onchange = loadLinks;
async function revoke(l) { if (!confirm(`Thu hồi link gửi ${l.customer}? Khách mở lại sẽ thấy "đã thu hồi".`)) return; try { await api(`/api/links/${l.id}/revoke`, {}); toast('Đã thu hồi'); loadLinks(); } catch (e) { alert(e.message); } }
async function extend(l) {
  if (l.status !== 'active' && !confirm(`Mở lại link cho ${l.customer} thêm 24 giờ? Giá trong link là giá lúc tạo (${hm(l.createdAt)}), không tự cập nhật.`)) return;
  try { await api(`/api/links/${l.id}/extend`, { expiresAt: Math.max(Date.now(), l.status === 'active' ? l.expiresAt : 0) + 24 * 3600e3 }); toast('Đã gia hạn'); loadLinks(); } catch (e) { alert(e.message); }
}
async function showViews(l) {
  const { views } = await api(`/api/links/${l.id}/views`);
  $('viewsList').replaceChildren(...views.map(v => el('div', { class: 'vrow' }, el('b', {}, hm(v.at)), el('span', { class: 'sub' }, `${v.ip} · ${/iphone|android|mobile/i.test(v.ua) ? 'điện thoại' : 'máy tính'}${/zalo/i.test(v.ua) ? ' · trong Zalo' : ''}`))));
  $('dlgViews').showModal();
}

// ---------- Tài khoản của tôi ----------
$('meBtn').onclick = () => { $('meName').value = S.me.name || ''; $('mePhone').value = S.me.phone || ''; $('meOld').value = $('meNew').value = ''; $('meErr').textContent = ''; $('dlgMe').showModal(); };
$('meSave').onclick = async () => {
  const d = { name: $('meName').value, phone: $('mePhone').value };
  if ($('meNew').value) { d.oldPass = $('meOld').value; d.newPass = $('meNew').value; }
  try { await api('/api/me', d); S.me.name = d.name; S.me.phone = d.phone; $('meBtn').textContent = d.name || S.me.u; $('dlgMe').close(); toast('Đã lưu'); } catch (e) { $('meErr').textContent = e.message; }
};
$('logout').onclick = async () => { await api('/api/logout', {}).catch(() => {}); location.replace('/dang-nhap'); };

// ---------- Quản trị ----------
async function loadAdmin() {
  try {
    const { config: c, warning, fetchedAt, counts } = await api('/api/admin/config');
    for (const k of ['urlPrice', 'urlStock', 'urlSpecs', 'company', 'defaultHours', 'refreshMinutes']) $(k).value = c[k] ?? '';
    $('cfgMsg').textContent = warning || (fetchedAt ? `Đọc lần cuối ${hm(fetchedAt)}: ${counts.priceRows} dòng giá, ${counts.stock} mã tồn, ${counts.specs} mã thông số.` : '');
  } catch (e) { $('cfgMsg').textContent = e.message; }
  loadUsers();
}
$('saveCfg').onclick = async () => {
  const d = {}; for (const k of ['urlPrice', 'urlStock', 'urlSpecs', 'company', 'defaultHours', 'refreshMinutes']) d[k] = $(k).value.trim();
  $('cfgMsg').textContent = 'Đang lưu và đọc thử…';
  try { const r = await api('/api/admin/config', d); $('cfgMsg').textContent = r.warning || `Đã lưu. Đọc được ${r.items} mã hàng.`; loadData(false); loadAdmin(); } catch (e) { $('cfgMsg').textContent = e.message; }
};
async function loadUsers() {
  const { list } = await api('/api/admin/users');
  $('users').replaceChildren(...list.map(u => el('tr', {}, el('td', {}, u.u), el('td', {}, u.name), el('td', {}, u.phone), el('td', {}, u.roleName), el('td', {}, u.disabled ? 'Đã khóa' : 'Hoạt động'),
    el('td', { class: 'nowrap' },
      el('button', { class: 'ghost small', onclick: () => { $('nuUser').value = u.u; $('nuName').value = u.name; $('nuPhone').value = u.phone; $('nuRole').value = u.role; $('nuUser').scrollIntoView({ block: 'center' }); } }, 'Sửa'),
      u.u !== S.me.u ? el('button', { class: 'ghost small', onclick: () => saveUser({ ...u, user: u.u, disabled: !u.disabled }) }, u.disabled ? 'Mở khóa' : 'Khóa') : null,
      el('button', { class: 'ghost small', onclick: () => confirm(`Đặt lại mật khẩu cho ${u.u}?`) && saveUser({ ...u, user: u.u, resetPass: true }) }, 'Đặt lại mật khẩu')))));
}
async function saveUser(d) {
  try {
    const r = await api('/api/admin/users', d);
    $('nuMsg').textContent = r.password ? `Mật khẩu tạm của ${d.user}: ${r.password} (chỉ hiện một lần)` : 'Đã lưu.';
    if (r.password) copy(`Trang bán hàng: ${location.origin}\nĐăng nhập: ${d.user}\nMật khẩu tạm: ${r.password}`, 'Đã copy thông tin đăng nhập');
    loadUsers();
  } catch (e) { $('nuMsg').textContent = e.message; }
}
$('nuSave').onclick = () => saveUser({ user: $('nuUser').value.trim().toLowerCase(), name: $('nuName').value, phone: $('nuPhone').value, role: $('nuRole').value });
