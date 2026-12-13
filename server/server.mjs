// Trang bán hàng Việt Tuấn: tra tồn–giá (ghép 3 tab Google Sheets) + link báo giá riêng có hạn.
// Node 18+, không dùng thư viện ngoài. Chạy sau Caddy (reverse proxy) ở 127.0.0.1.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store, hashPassword, checkPassword, randomToken } from './lib/store.mjs';
import { buildCatalog, findProgram } from './lib/sheets.mjs';
import { quotePage, expiredPage, notFoundPage, esc } from './lib/pages.mjs';

export const VERSION = '1.0.0';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(HERE, 'public');
const DAY = 86400e3, HOUR = 3600e3;
const ROLES = { admin: 'Quản trị', banhang: 'Nhân viên bán hàng' };

export function createApp(opts = {}) {
  const store = new Store(opts.dataDir || process.env.BANHANG_DATA || path.join(HERE, 'data'));
  const now = opts.now || (() => Date.now());
  const fetchText = opts.fetchText || (async url => {
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 25000);
    try {
      const r = await fetch(url, { signal: ac.signal, redirect: 'follow', headers: { 'user-agent': 'vt-banhang/' + VERSION } });
      if (!r.ok) throw Error('HTTP ' + r.status);
      return await r.text();
    } finally { clearTimeout(t); }
  });
  const log = opts.log || ((...a) => console.log(new Date().toISOString(), ...a));

  // ---------- Cấu hình ----------
  const defaults = { company: 'NPP Hương Anh', urlStock: '', urlPrice: '', urlSpecs: '', refreshMinutes: 5, defaultHours: 24 };
  const config = () => ({ ...defaults, ...store.get('config', {}) });

  // Mã cài đặt lần đầu (tạo tài khoản quản trị đầu tiên).
  function setupCode() {
    if (process.env.BANHANG_SETUP_CODE) return process.env.BANHANG_SETUP_CODE;
    const f = path.join(store.dir, 'setup-code.txt');
    try { return fs.readFileSync(f, 'utf8').trim(); } catch {}
    const c = randomToken(9); fs.writeFileSync(f, c + '\n', { mode: 0o600 }); return c;
  }
  const users = () => store.get('users', { list: [] }).list;
  const hasUsers = () => users().some(u => u.role === 'admin' && !u.disabled);
  if (!hasUsers()) log('Chưa có tài khoản quản trị. Mã cài đặt lần đầu:', setupCode());

  // ---------- Dữ liệu tồn–giá ----------
  let catalog = store.get('catalog', null), loading = null, lastError = '';
  async function loadCatalog(force = false) {
    const cfg = config();
    const age = catalog ? now() - catalog.fetchedAt : Infinity;
    if (!force && age < cfg.refreshMinutes * 60e3) return catalog;
    if (loading) return loading;
    if (!cfg.urlPrice) { lastError = 'Chưa cài đường link Google Sheets (Quản trị → Nguồn dữ liệu).'; return catalog; }
    loading = (async () => {
      try {
        const [stockCsv, priceCsv, specsCsv] = await Promise.all([
          cfg.urlStock ? fetchText(cfg.urlStock) : '', fetchText(cfg.urlPrice), cfg.urlSpecs ? fetchText(cfg.urlSpecs) : '',
        ]);
        if (/<html/i.test(priceCsv.slice(0, 300))) throw Error('Link bảng giá trả về trang web, không phải CSV. Kiểm tra link "Xuất bản lên web → CSV".');
        const built = buildCatalog({ stockCsv, priceCsv, specsCsv }, new Date(now()));
        if (!built.items.length) throw Error('Bảng giá đọc được 0 mã hàng.');
        catalog = { ...built, fetchedAt: now() };
        store.set('catalog', catalog); lastError = '';
        log('Đã đọc Sheets:', catalog.items.length, 'mã,', built.counts.stock, 'dòng tồn');
      } catch (e) {
        lastError = 'Không đọc được Google Sheets: ' + e.message + (catalog ? ' — đang dùng dữ liệu lần trước.' : '');
        log(lastError);
      } finally { loading = null; }
      return catalog;
    })();
    return loading;
  }

  // ---------- Phiên đăng nhập ----------
  const sessions = () => store.get('sessions', {});
  function getUser(req) {
    const m = /(?:^|;\s*)bh_s=([\w-]+)/.exec(req.headers.cookie || '');
    if (!m) return null;
    const s = sessions()[m[1]];
    if (!s || s.exp < now()) return null;
    const u = users().find(x => x.u === s.u);
    if (!u || u.disabled) return null;
    return { ...u, sid: m[1] };
  }
  const fails = new Map();
  function tooMany(key) { const f = fails.get(key); return f && f.n >= 5 && now() - f.at < 5 * 60e3; }
  function fail(key) { const f = fails.get(key); fails.set(key, f && now() - f.at < 5 * 60e3 ? { n: f.n + 1, at: now() } : { n: 1, at: now() }); }

  // ---------- HTTP helpers ----------
  const secure = opts.secureCookie ?? (process.env.BANHANG_INSECURE_COOKIE !== '1');
  function send(res, code, body, type = 'application/json; charset=utf-8', extra = {}) {
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    res.writeHead(code, {
      'content-type': type, 'content-length': buf.length, 'cache-control': 'no-store',
      'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', ...extra,
    });
    res.end(buf);
  }
  const json = (res, code, obj, extra) => send(res, code, obj, 'application/json; charset=utf-8', extra);
  const err = (res, code, message) => json(res, code, { error: message });
  function ipOf(req) {
    const ra = req.socket.remoteAddress || '';
    const xf = (req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    return (/^(::ffff:)?127\.|^::1$/.test(ra) && xf) ? xf : ra.replace(/^::ffff:/, '');
  }
  async function body(req) {
    let n = 0; const chunks = [];
    for await (const c of req) { n += c.length; if (n > 1e6) throw Object.assign(Error('Dữ liệu quá lớn'), { code: 413 }); chunks.push(c); }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw Object.assign(Error('Dữ liệu không hợp lệ'), { code: 400 }); }
  }
  // Chặn gửi lệnh từ trang khác (CSRF): bắt buộc JSON và cùng nguồn.
  function sameOrigin(req) {
    if (!/application\/json/.test(req.headers['content-type'] || '')) return false;
    const o = req.headers.origin; if (!o) return true;
    try { return new URL(o).host === req.headers.host; } catch { return false; }
  }
  const publicUser = u => ({ u: u.u, name: u.name, phone: u.phone || '', role: u.role, roleName: ROLES[u.role] || u.role, disabled: !!u.disabled });
  const cleanName = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 80);

  function linkView(l) {
    const st = l.revokedAt ? 'revoked' : (l.expiresAt <= now() ? 'expired' : 'active');
    return {
      id: l.id, customer: l.customer, note: l.note, createdBy: l.createdBy, createdByName: l.createdByName,
      createdAt: l.createdAt, expiresAt: l.expiresAt, revokedAt: l.revokedAt || null, status: st,
      itemCount: l.items.length, items: l.items.map(i => ({ ten: i.ten, gia: i.gia, maCT: i.maCT })),
      views: (l.views || []).length, lastView: (l.views || []).slice(-1)[0]?.at || null,
      firstView: (l.views || [])[0]?.at || null, showSpecs: !!l.showSpecs,
    };
  }

  async function serveStatic(res, file) {
    const f = path.join(PUBLIC, file);
    if (!f.startsWith(PUBLIC + path.sep)) return send(res, 404, 'Không có', 'text/plain; charset=utf-8');
    try {
      const data = await fs.promises.readFile(f);
      const type = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' }[path.extname(f)] || 'application/octet-stream';
      send(res, 200, data, type, { 'cache-control': 'no-cache', 'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'none'" });
    } catch { send(res, 404, 'Không có', 'text/plain; charset=utf-8'); }
  }

  // ---------- Định tuyến ----------
  async function handle(req, res) {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname, m = req.method;

    // Trang khách: /b/<mã link>
    const bm = /^\/b\/([\w-]{16,40})$/.exec(p);
    if (bm && m === 'GET') {
      const cfg = config();
      const l = store.get('links', { list: [] }).list.find(x => x.id === bm[1]);
      const head = { 'x-robots-tag': 'noindex, nofollow', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'unsafe-inline'; frame-ancestors 'none'" };
      if (!l) return send(res, 404, notFoundPage(cfg.company), 'text/html; charset=utf-8', head);
      if (l.revokedAt) return send(res, 410, expiredPage(l, cfg.company, 'revoked'), 'text/html; charset=utf-8', head);
      if (l.expiresAt <= now()) return send(res, 410, expiredPage(l, cfg.company), 'text/html; charset=utf-8', head);
      store.update('links', { list: [] }, d => {
        const x = d.list.find(y => y.id === l.id); x.views = x.views || [];
        x.views.push({ at: now(), ip: ipOf(req), ua: String(req.headers['user-agent'] || '').slice(0, 160) });
        if (x.views.length > 100) x.views.splice(0, x.views.length - 100);
      });
      return send(res, 200, quotePage(l, cfg.company), 'text/html; charset=utf-8', head);
    }

    if (p === '/healthz') return json(res, 200, { ok: true, version: VERSION });
    if (p === '/dang-nhap' || p === '/cai-dat-lan-dau') return serveStatic(res, 'login.html');
    if (p.startsWith('/static/')) return serveStatic(res, p.slice(8));

    if (p === '/api/state' && m === 'GET') {
      const u = getUser(req);
      return json(res, 200, { needSetup: !hasUsers(), user: u ? publicUser(u) : null, version: VERSION });
    }

    if (p.startsWith('/api/') && m !== 'GET' && !sameOrigin(req)) return err(res, 403, 'Yêu cầu không hợp lệ.');

    if (p === '/api/setup' && m === 'POST') {
      if (hasUsers()) return err(res, 409, 'Đã có tài khoản quản trị.');
      const b = await body(req), ip = ipOf(req);
      if (tooMany('setup:' + ip)) return err(res, 429, 'Sai quá nhiều lần, thử lại sau 5 phút.');
      if (String(b.code || '').trim() !== setupCode()) { fail('setup:' + ip); return err(res, 403, 'Mã cài đặt không đúng.'); }
      const u = String(b.user || '').trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,32}$/.test(u)) return err(res, 400, 'Tên đăng nhập 3–32 ký tự, chữ thường không dấu, số, . _ -');
      if (String(b.pass || '').length < 8) return err(res, 400, 'Mật khẩu tối thiểu 8 ký tự.');
      store.update('users', { list: [] }, d => d.list.push({ u, name: cleanName(b.name) || u, phone: cleanName(b.phone), role: 'admin', ...hashPassword(b.pass), createdAt: now() }));
      try { fs.unlinkSync(path.join(store.dir, 'setup-code.txt')); } catch {}
      log('Đã tạo tài khoản quản trị đầu tiên:', u);
      return json(res, 200, { ok: true });
    }

    if (p === '/api/login' && m === 'POST') {
      const b = await body(req), u = String(b.user || '').trim().toLowerCase(), key = ipOf(req) + ':' + u;
      if (tooMany(key)) return err(res, 429, 'Sai mật khẩu quá 5 lần. Thử lại sau 5 phút.');
      const user = users().find(x => x.u === u && !x.disabled);
      if (!user || !checkPassword(b.pass, user)) { fail(key); return err(res, 401, 'Sai tên đăng nhập hoặc mật khẩu.'); }
      fails.delete(key);
      const sid = randomToken(24);
      store.update('sessions', {}, s => {
        for (const [k, v] of Object.entries(s)) if (v.exp < now()) delete s[k];
        s[sid] = { u, exp: now() + 30 * DAY, at: now(), ip: ipOf(req) };
      });
      return json(res, 200, { ok: true }, { 'set-cookie': `bh_s=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 86400}${secure ? '; Secure' : ''}` });
    }

    // Trang chính: cần đăng nhập
    if (p === '/' && m === 'GET') {
      if (!getUser(req)) { res.writeHead(302, { location: '/dang-nhap', 'cache-control': 'no-store' }); return res.end(); }
      return serveStatic(res, 'app.html');
    }

    if (!p.startsWith('/api/')) return send(res, 404, 'Không có trang này', 'text/plain; charset=utf-8');
    const me = getUser(req);
    if (!me) return err(res, 401, 'Phiên đăng nhập đã hết, vui lòng đăng nhập lại.');
    const isAdmin = me.role === 'admin';

    if (p === '/api/logout' && m === 'POST') {
      store.update('sessions', {}, s => { delete s[me.sid]; });
      return json(res, 200, { ok: true }, { 'set-cookie': `bh_s=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}` });
    }

    if (p === '/api/data' && m === 'GET') {
      const force = url.searchParams.get('refresh') === '1' && (!catalog || now() - catalog.fetchedAt > 20e3);
      const c = await loadCatalog(force);
      const cfg = config();
      return json(res, 200, { fetchedAt: c?.fetchedAt || null, items: c?.items || [], errors: (c?.errors || []).slice(0, 30), warning: lastError, defaultHours: cfg.defaultHours, company: cfg.company });
    }

    if (p === '/api/me' && m === 'POST') {
      const b = await body(req);
      const patch = {};
      if (b.name !== undefined) patch.name = cleanName(b.name) || me.u;
      if (b.phone !== undefined) patch.phone = cleanName(b.phone);
      if (b.newPass !== undefined) {
        if (!checkPassword(b.oldPass, me)) return err(res, 403, 'Mật khẩu hiện tại không đúng.');
        if (String(b.newPass).length < 8) return err(res, 400, 'Mật khẩu mới tối thiểu 8 ký tự.');
        Object.assign(patch, hashPassword(b.newPass));
      }
      store.update('users', { list: [] }, d => Object.assign(d.list.find(x => x.u === me.u), patch));
      return json(res, 200, { ok: true });
    }

    // ----- Link báo giá riêng -----
    if (p === '/api/links' && m === 'GET') {
      const all = url.searchParams.get('all') === '1' && isAdmin;
      const list = store.get('links', { list: [] }).list.filter(l => all || l.createdBy === me.u)
        .sort((a, b) => b.createdAt - a.createdAt).slice(0, 300).map(linkView);
      return json(res, 200, { list });
    }
    if (p === '/api/links' && m === 'POST') {
      const b = await body(req);
      const customer = cleanName(b.customer);
      if (!customer) return err(res, 400, 'Nhập tên khách / đại lý để in chìm trên báo giá.');
      const sel = Array.isArray(b.items) ? b.items : [];
      if (!sel.length) return err(res, 400, 'Chưa chọn dòng giá nào.');
      if (sel.length > 200) return err(res, 400, 'Tối đa 200 dòng giá mỗi link.');
      const expiresAt = Number(b.expiresAt);
      if (!Number.isFinite(expiresAt) || expiresAt < now() + 5 * 60e3 || expiresAt > now() + 14 * DAY)
        return err(res, 400, 'Thời hạn phải từ 5 phút đến 14 ngày.');
      const c = catalog || await loadCatalog();
      if (!c) return err(res, 503, 'Chưa có dữ liệu giá.');
      const items = [], bad = [];
      // Giá lấy từ dữ liệu trên máy chủ, không tin giá trình duyệt gửi lên.
      for (const s of sel) {
        const f = findProgram(c, String(s.ma || ''), String(s.id || ''));
        if (!f) { bad.push(s.ma); continue; }
        if (f.prog.cam) return err(res, 400, `${f.item.ten}: ghi chú "Không gửi giá cho khách", không tạo link được.`);
        items.push({ ma: f.item.ma, ten: f.item.ten, model: f.item.model, gia: f.prog.gia, maCT: f.prog.maCT, khach: f.prog.khach, ngay: f.prog.ngay, thongSo: f.item.thongSo });
      }
      if (bad.length) return err(res, 409, 'Bảng giá vừa đổi, các dòng sau không còn: ' + [...new Set(bad)].join(', ') + '. Tải lại rồi chọn lại.');
      const link = {
        id: randomToken(16), customer, note: String(b.note || '').trim().slice(0, 1000), showSpecs: !!b.showSpecs, watermark: true,
        createdBy: me.u, createdByName: me.name, createdByPhone: me.phone || '', createdAt: now(), expiresAt, items, views: [],
      };
      store.update('links', { list: [] }, d => {
        d.list = d.list.filter(l => Math.max(l.expiresAt, l.revokedAt || 0) > now() - 90 * DAY);
        d.list.push(link);
      });
      log('Tạo link', link.id.slice(0, 6) + '…', 'cho', customer, 'bởi', me.u, items.length, 'dòng');
      return json(res, 200, { ok: true, id: link.id, path: '/b/' + link.id, link: linkView(link) });
    }
    const lm = /^\/api\/links\/([\w-]+)\/(revoke|extend)$/.exec(p);
    if (lm && m === 'POST') {
      const b = await body(req);
      const r = store.update('links', { list: [] }, d => {
        const l = d.list.find(x => x.id === lm[1]);
        if (!l || (!isAdmin && l.createdBy !== me.u)) return 'notfound';
        if (lm[2] === 'revoke') { l.revokedAt = now(); return linkView(l); }
        const e = Number(b.expiresAt);
        if (!Number.isFinite(e) || e < now() + 5 * 60e3 || e > now() + 14 * DAY) return 'bad';
        l.expiresAt = e; delete l.revokedAt; return linkView(l);
      });
      if (r === 'notfound') return err(res, 404, 'Không tìm thấy link.');
      if (r === 'bad') return err(res, 400, 'Thời hạn phải từ 5 phút đến 14 ngày.');
      return json(res, 200, { ok: true, link: r });
    }
    const vm = /^\/api\/links\/([\w-]+)\/views$/.exec(p);
    if (vm && m === 'GET') {
      const l = store.get('links', { list: [] }).list.find(x => x.id === vm[1]);
      if (!l || (!isAdmin && l.createdBy !== me.u)) return err(res, 404, 'Không tìm thấy link.');
      return json(res, 200, { views: (l.views || []).slice().reverse() });
    }

    // ----- Quản trị -----
    if (p.startsWith('/api/admin/') && !isAdmin) return err(res, 403, 'Chỉ quản trị được làm việc này.');
    if (p === '/api/admin/config' && m === 'GET') return json(res, 200, { config: config(), warning: lastError, fetchedAt: catalog?.fetchedAt || null, counts: catalog?.counts || null });
    if (p === '/api/admin/config' && m === 'POST') {
      const b = await body(req), cur = config();
      const okUrl = v => v === '' || /^https:\/\/docs\.google\.com\/spreadsheets\//.test(v);
      const next = { ...store.get('config', {}) };
      for (const k of ['urlStock', 'urlPrice', 'urlSpecs']) if (b[k] !== undefined) {
        const v = String(b[k]).trim();
        if (!okUrl(v)) return err(res, 400, 'Link phải là Google Sheets đã xuất bản (https://docs.google.com/spreadsheets/...).');
        next[k] = v;
      }
      if (b.company !== undefined) next.company = cleanName(b.company) || defaults.company;
      if (b.defaultHours !== undefined) next.defaultHours = Math.min(336, Math.max(1, Number(b.defaultHours) || 24));
      if (b.refreshMinutes !== undefined) next.refreshMinutes = Math.min(60, Math.max(1, Number(b.refreshMinutes) || 5));
      store.set('config', next);
      const changedSrc = ['urlStock', 'urlPrice', 'urlSpecs'].some(k => next[k] !== cur[k]);
      if (changedSrc) await loadCatalog(true);
      return json(res, 200, { ok: true, warning: lastError, items: catalog?.items.length || 0 });
    }
    if (p === '/api/admin/users' && m === 'GET') return json(res, 200, { list: users().map(publicUser) });
    if (p === '/api/admin/users' && m === 'POST') {
      const b = await body(req), u = String(b.user || '').trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,32}$/.test(u)) return err(res, 400, 'Tên đăng nhập 3–32 ký tự, chữ thường không dấu, số, . _ -');
      const role = ROLES[b.role] ? b.role : 'banhang';
      let gen = null;
      const r = store.update('users', { list: [] }, d => {
        let x = d.list.find(y => y.u === u);
        if (!x) {
          if (b.pass !== undefined && String(b.pass).length < 8) return 'Mật khẩu tối thiểu 8 ký tự.';
          gen = b.pass ? null : randomToken(6);
          x = { u, createdAt: now(), ...hashPassword(b.pass || gen) }; d.list.push(x);
        } else if (b.resetPass) { gen = randomToken(6); Object.assign(x, hashPassword(gen)); }
        if (x.u === me.u && (role !== 'admin' || b.disabled)) return 'Không tự gỡ quyền hoặc khóa chính mình.';
        x.name = cleanName(b.name) || x.name || u; x.phone = b.phone !== undefined ? cleanName(b.phone) : (x.phone || '');
        x.role = role; x.disabled = !!b.disabled;
      });
      if (typeof r === 'string') return err(res, 400, r);
      if (b.disabled || b.resetPass) store.update('sessions', {}, s => { for (const [k, v] of Object.entries(s)) if (v.u === u) delete s[k]; });
      return json(res, 200, { ok: true, password: gen });
    }

    return err(res, 404, 'Không có chức năng này.');
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch(e => {
      if (!e.code || typeof e.code !== 'number') log('Lỗi', req.method, req.url, e.stack || e);
      if (!res.headersSent) err(res, typeof e.code === 'number' ? e.code : 500, typeof e.code === 'number' ? e.message : 'Lỗi máy chủ.');
    });
  });
  return { server, store, loadCatalog, setupCode };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8790), host = process.env.HOST || '127.0.0.1';
  const { server, loadCatalog } = createApp();
  server.listen(port, host, () => console.log(`Trang bán hàng ${VERSION} chạy tại http://${host}:${port}`));
  loadCatalog().catch(() => {});
}
