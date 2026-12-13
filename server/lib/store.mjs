// Lưu dữ liệu dạng JSON trong thư mục dữ liệu, ghi nguyên tử (ghi file tạm rồi đổi tên).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export class Store {
  constructor(dir) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    this.cache = new Map();
  }
  file(name) { return path.join(this.dir, name + '.json'); }
  get(name, fallback) {
    if (this.cache.has(name)) return this.cache.get(name);
    let v = fallback;
    try { v = JSON.parse(fs.readFileSync(this.file(name), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    this.cache.set(name, v);
    return v;
  }
  set(name, value) {
    const f = this.file(name), tmp = f + '.' + process.pid + '.' + crypto.randomBytes(4).toString('hex');
    fs.writeFileSync(tmp, JSON.stringify(value, null, 1), { mode: 0o600 });
    fs.renameSync(tmp, f);
    this.cache.set(name, value);
  }
  update(name, fallback, fn) { const v = this.get(name, fallback); const r = fn(v); this.set(name, v); return r; }
}

// Mật khẩu: scrypt + muối riêng.
export function hashPassword(pass, salt = crypto.randomBytes(16).toString('base64url')) {
  const hash = crypto.scryptSync(String(pass), salt, 32, { N: 16384, r: 8, p: 1 }).toString('base64url');
  return { salt, hash };
}
export function checkPassword(pass, user) {
  if (!user || !user.salt) return false;
  const { hash } = hashPassword(pass, user.salt);
  const a = Buffer.from(hash), b = Buffer.from(user.hash || '');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export const randomToken = (bytes = 16) => crypto.randomBytes(bytes).toString('base64url');
