'use strict';
(async () => {
  const f = document.getElementById('f'), msg = document.getElementById('msg');
  let setup = false;
  try {
    const s = await (await fetch('/api/state')).json();
    if (s.user) return location.replace('/');
    if (s.needSetup) {
      setup = true;
      document.getElementById('setupFields').hidden = false;
      document.getElementById('title').textContent = 'Cài đặt lần đầu';
      document.getElementById('sub').textContent = 'Tạo tài khoản quản trị. Mã cài đặt nằm trong thông báo của bộ cài trên máy chủ.';
      document.getElementById('go').textContent = 'Tạo tài khoản quản trị';
      f.pass.autocomplete = 'new-password';
    }
  } catch {}
  f.onsubmit = async e => {
    e.preventDefault(); msg.textContent = '';
    const d = Object.fromEntries(new FormData(f));
    const btn = document.getElementById('go'); btn.disabled = true;
    try {
      if (setup) {
        const r = await fetch('/api/setup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d) });
        const j = await r.json(); if (!r.ok) throw Error(j.error);
      }
      const r = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: d.user, pass: d.pass }) });
      const j = await r.json(); if (!r.ok) throw Error(j.error);
      location.replace('/');
    } catch (err) { msg.textContent = err.message || 'Không kết nối được máy chủ.'; }
    finally { btn.disabled = false; }
  };
})();
