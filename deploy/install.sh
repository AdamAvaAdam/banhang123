#!/usr/bin/env bash
# Cài / cập nhật "Trang bán hàng" lên VPS (Ubuntu, đã có Node.js và Caddy của AIGate).
# Chạy bằng quyền root, ví dụ trong Terminal của aaPanel:
#   curl -fsSL https://raw.githubusercontent.com/AdamAvaAdam/banhang123/main/deploy/install.sh | bash
# Chạy lại lệnh này bất cứ lúc nào để cập nhật bản mới; dữ liệu (tài khoản, link, cấu hình) được giữ.
set -euo pipefail

DOMAIN="${DOMAIN:-banhang.workshub.cloud}"
PORT="${PORT:-8790}"
REPO="${REPO:-AdamAvaAdam/banhang123}"
BRANCH="${BRANCH:-main}"
APP_DIR=/opt/vt-banhang
DATA_DIR=/var/lib/vt-banhang
SVC=vt-banhang
CADDYFILE="${CADDYFILE:-/etc/caddy/Caddyfile}"

say() { printf '\n== %s\n' "$*"; }
die() { printf '\nLỖI: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || die "Cần chạy bằng root."
NODE="$(command -v node || true)"
[ -n "$NODE" ] || die "Máy chưa có Node.js (AIGate cần Node, kiểm tra lại)."
NODE_MAJOR="$("$NODE" -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 18 ] || die "Cần Node.js 18 trở lên (đang có $("$NODE" -v))."

say "Tải mã nguồn $REPO ($BRANCH)"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
curl -fsSL "https://codeload.github.com/$REPO/tar.gz/refs/heads/$BRANCH" -o "$TMP/src.tgz"
mkdir "$TMP/src"; tar -xzf "$TMP/src.tgz" -C "$TMP/src" --strip-components=1
[ -f "$TMP/src/server/server.mjs" ] || die "Không thấy server/server.mjs trong gói tải về."

say "Kiểm thử trước khi cài"
( cd "$TMP/src/server" && "$NODE" --test test/*.test.mjs >"$TMP/test.log" 2>&1 ) || { tail -40 "$TMP/test.log"; die "Kiểm thử không đạt, chưa cài."; }
grep -E '^# (pass|fail)' "$TMP/test.log" || true

say "Cài vào $APP_DIR"
id -u vt-banhang >/dev/null 2>&1 || useradd --system --home "$DATA_DIR" --shell /usr/sbin/nologin vt-banhang
mkdir -p "$DATA_DIR"; chown vt-banhang:vt-banhang "$DATA_DIR"; chmod 700 "$DATA_DIR"
if [ -d "$APP_DIR" ]; then rm -rf "$APP_DIR.old"; cp -a "$APP_DIR" "$APP_DIR.old"; fi
rm -rf "$APP_DIR.new"; cp -a "$TMP/src/server" "$APP_DIR.new"; rm -rf "$APP_DIR.new/test"
rm -rf "$APP_DIR"; mv "$APP_DIR.new" "$APP_DIR"; chown -R root:root "$APP_DIR"

cat >/etc/systemd/system/$SVC.service <<EOF
[Unit]
Description=Viet Tuan - Trang ban hang ($DOMAIN)
After=network-online.target
Wants=network-online.target

[Service]
User=vt-banhang
Group=vt-banhang
Environment=PORT=$PORT HOST=127.0.0.1 BANHANG_DATA=$DATA_DIR NODE_ENV=production
ExecStart=$NODE $APP_DIR/server.mjs
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=$DATA_DIR
MemoryMax=300M

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now $SVC >/dev/null
systemctl restart $SVC
for i in $(seq 1 20); do curl -fsS "http://127.0.0.1:$PORT/healthz" >/dev/null 2>&1 && break; sleep 0.5; done
curl -fsS "http://127.0.0.1:$PORT/healthz" || die "Dịch vụ không chạy. Xem: journalctl -u $SVC -n 50"

say "Cấu hình Caddy cho $DOMAIN"
BLOCK="# >>> vt-banhang (tự thêm bởi banhang123/deploy/install.sh)
$DOMAIN {
	encode gzip
	header -Server
	reverse_proxy 127.0.0.1:$PORT
}
# <<< vt-banhang"
if command -v caddy >/dev/null && [ -f "$CADDYFILE" ]; then
  if grep -q '>>> vt-banhang' "$CADDYFILE"; then
    "$NODE" -e 'const fs=require("fs"),[f,b]=process.argv.slice(1);let s=fs.readFileSync(f,"utf8");s=s.replace(/# >>> vt-banhang[\s\S]*?# <<< vt-banhang/,b);fs.writeFileSync(f,s)' "$CADDYFILE" "$BLOCK"
  else
    cp -a "$CADDYFILE" "$CADDYFILE.truoc-vt-banhang"
    printf '\n%s\n' "$BLOCK" >>"$CADDYFILE"
  fi
  if caddy validate --config "$CADDYFILE" --adapter caddyfile >/dev/null 2>&1; then
    systemctl reload caddy && echo "Đã nạp lại Caddy."
  else
    caddy validate --config "$CADDYFILE" --adapter caddyfile || true
    die "Caddyfile lỗi sau khi thêm $DOMAIN. Bản trước: $CADDYFILE.truoc-vt-banhang"
  fi
else
  echo "Không thấy Caddy hoặc $CADDYFILE. Thêm thủ công vào cấu hình web server:"; echo "$BLOCK"
fi

say "Xong"
echo "Trang bán hàng: https://$DOMAIN  (cần bản ghi DNS A: banhang -> IP máy chủ này)"
if [ -f "$DATA_DIR/setup-code.txt" ]; then
  echo "Lần đầu: mở https://$DOMAIN, nhập MÃ CÀI ĐẶT: $(cat "$DATA_DIR/setup-code.txt") để tạo tài khoản quản trị."
fi
echo "Nhật ký: journalctl -u $SVC -f"
