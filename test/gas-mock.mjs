// Giả lập Apps Script đủ để chạy Code.gs + Xem.html, phục vụ qua HTTP.
import fs from 'node:fs'; import vm from 'node:vm'; import http from 'node:http'; import crypto from 'node:crypto';
const DIR = new URL('../apps-script/', import.meta.url).pathname;
export function makeGas(key, clock) {
  const props = new Map();
  const out = (body, type) => ({ body, type, setMimeType() { return this; }, setTitle() { return this; }, addMetaTag() { return this; } });
  const ctx = {
    JSON, Math, String, Number, Object, Date: { now: clock },
    ContentService: { createTextOutput: t => out(t, 'json'), MimeType: { JSON: 'json' } },
    PropertiesService: { getScriptProperties: () => ({ getProperties: () => Object.fromEntries(props), getProperty: k => props.get(k) ?? null, setProperty: (k, v) => { if (v.length > 9000) throw Error('too big'); props.set(k, v); }, deleteProperty: k => props.delete(k) }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { getUuid: () => crypto.randomUUID() },
    ScriptApp: { getService: () => ({ getUrl: () => 'http://127.0.0.1:8795/exec' }) },
    HtmlService: { createTemplateFromFile: name => { const tpl = fs.readFileSync(DIR + name + '.html', 'utf8'); const t = { evaluate: () => out(tpl.replace('<?!= data ?>', t.data), 'html') }; return t; } },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(DIR + 'Code.gs', 'utf8').replace("'DAN_MA_O_DAY'", JSON.stringify(key)), ctx);
  return { ctx, props };
}
export function serve(gas, port) {
  return http.createServer(async (q, r) => {
    const u = new URL(q.url, 'http://x');
    const cors = { 'access-control-allow-origin': '*' };
    if (q.method === 'POST') { let b = ''; for await (const c of q) b += c; const o = gas.ctx.doPost({ postData: { contents: b } }); r.writeHead(200, { ...cors, 'content-type': 'application/json' }); return r.end(o.body); }
    const o = gas.ctx.doGet({ parameter: Object.fromEntries(u.searchParams) });
    r.writeHead(200, { ...cors, 'content-type': o.type === 'json' ? 'application/json' : 'text/html; charset=utf-8' }); r.end(o.body);
  }).listen(port);
}
