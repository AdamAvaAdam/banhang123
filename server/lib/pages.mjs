// Trang khách mở bằng link báo giá riêng (máy chủ dựng sẵn HTML, không cần JS để xem).
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const vnd = n => Number(n || 0).toLocaleString('vi-VN') + 'đ';
export function fmtTime(ms) {
  const d = new Date(Number(ms) + 7 * 3600e3);
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())} ${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}
const fmtDate = iso => iso ? iso.split('-').reverse().join('/') : '';

const BASE_CSS = `
:root{--ink:#15202b;--muted:#5d6b7a;--line:#e3e8ee;--bg:#f5f7f9;--card:#fff;--brand:#0f5c4c;--accent:#c2410c}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 "Be Vietnam Pro",system-ui,-apple-system,"Segoe UI",Arial,sans-serif}
main{max-width:760px;margin:0 auto;padding:18px 16px 40px;position:relative}
.top{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;margin-bottom:14px}
.co{font-weight:700;color:var(--brand);letter-spacing:.2px}
h1{font-size:20px;margin:2px 0 0}
.meta{color:var(--muted);font-size:13px}
.exp{background:#fff7ed;color:#9a3412;border:1px solid #fed7aa;border-radius:8px;padding:8px 11px;font-size:13px;margin:10px 0 16px}
.item{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin:0 0 10px}
.row{display:flex;justify-content:space-between;gap:12px;align-items:baseline}
.name{font-weight:600}
.model{color:var(--muted);font-size:12px}
.price{font-weight:700;font-size:17px;white-space:nowrap;color:var(--ink)}
.ct{font-size:13px;color:var(--brand);margin-top:3px}
.spec{font-size:12.5px;color:var(--muted);margin-top:6px;white-space:pre-line}
.note{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 14px;margin:0 0 12px;white-space:pre-line}
.contact{display:flex;gap:8px;flex-wrap:wrap;margin-top:18px}
.contact a{flex:1 1 140px;text-align:center;text-decoration:none;font-weight:600;border-radius:8px;padding:11px;background:var(--brand);color:#fff}
.contact a.alt{background:#e7f0ee;color:var(--brand)}
.foot{color:var(--muted);font-size:12px;margin-top:18px}
.wm{position:fixed;inset:0;pointer-events:none;z-index:5;opacity:.09}
@media print{.contact{display:none}.wm{position:absolute}}
`;

function watermark(text) {
  const t = esc(text);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="340" height="200"><text x="20" y="120" transform="rotate(-24 170 100)" font-family="Arial" font-size="17" font-weight="700" fill="#000">${t}</text></svg>`;
  return `<div class="wm" aria-hidden="true" style="background-image:url('data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg).replace(/'/g, '%27')}')"></div>`;
}

function shell(title, body, extraHead = '') {
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>${esc(title)}</title>${extraHead}
<style>${BASE_CSS}</style></head><body>${body}</body></html>`;
}

function contactLinks(link) {
  const ph = String(link.createdByPhone || '').replace(/[^\d+]/g, '');
  if (!ph) return '';
  const zalo = ph.replace(/^\+?84/, '0');
  return `<div class="contact"><a href="tel:${esc(ph)}">Gọi ${esc(link.createdByName || '')}</a><a class="alt" href="https://zalo.me/${esc(zalo)}" rel="noopener">Nhắn Zalo</a></div>`;
}

export function quotePage(link, company) {
  const items = link.items.map(it => `<div class="item"><div class="row"><div><div class="name">${esc(it.ten)}</div>${it.model && !it.ten.includes(it.model) ? `<div class="model">${esc(it.model)}</div>` : ''}</div><div class="price">${vnd(it.gia)}</div></div>
${(it.maCT || it.khach) ? `<div class="ct">${it.maCT ? 'CT ' + esc(it.maCT) : ''}${it.maCT && it.khach ? ' · ' : ''}${esc(it.khach || '')}${it.ngay ? ` <span class="meta">(từ ${fmtDate(it.ngay)})</span>` : ''}</div>` : ''}
${link.showSpecs && it.thongSo ? `<div class="spec">${esc(it.thongSo)}</div>` : ''}</div>`).join('');
  const body = `${link.watermark !== false ? watermark('Gửi riêng: ' + link.customer) : ''}<main>
<div class="top"><div><div class="co">${esc(company)}</div><h1>Báo giá riêng cho ${esc(link.customer)}</h1>
<div class="meta">Lập lúc ${fmtTime(link.createdAt)}${link.createdByName ? ' · ' + esc(link.createdByName) : ''}</div></div></div>
<div class="exp">Giá chỉ áp dụng đến <b>${fmtTime(link.expiresAt)}</b>. Báo giá này dành riêng cho quý khách, vui lòng không chuyển tiếp.</div>
${link.note ? `<div class="note">${esc(link.note)}</div>` : ''}
${items}
${contactLinks(link)}
<div class="foot">Số lượng hàng có hạn, vui lòng liên hệ để chốt đơn.</div></main>
<script>setTimeout(function(){location.reload()},Math.max(1000,${Number(link.expiresAt)}-Date.now()+1500))</script>`;
  return shell('Báo giá riêng', body);
}

export function expiredPage(link, company, reason = 'expired') {
  const why = reason === 'revoked' ? 'Báo giá này đã được thu hồi.' : `Báo giá này đã hết hạn lúc ${fmtTime(link.expiresAt)}.`;
  return shell('Báo giá đã hết hạn', `<main><div class="co">${esc(company)}</div><h1>${why}</h1>
<p class="meta">Giá thay đổi theo chương trình từng ngày. Vui lòng liên hệ${link.createdByName ? ' ' + esc(link.createdByName) : ''} để nhận báo giá mới.</p>${contactLinks(link)}</main>`);
}

export function notFoundPage(company) {
  return shell('Không tìm thấy', `<main><div class="co">${esc(company)}</div><h1>Không tìm thấy báo giá</h1><p class="meta">Đường link không đúng hoặc đã bị xóa.</p></main>`);
}
