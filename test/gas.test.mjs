import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGas } from './gas-mock.mjs';

test('Apps Script: tạo link, chưa mở 5 tiếng, đã mở 20 phút, sai khóa', () => {
  let t = 1e6; const g = makeGas('K', () => t);
  const post = b => JSON.parse(g.ctx.doPost({ postData: { contents: JSON.stringify(b) } }).body);
  const get = k => g.ctx.doGet({ parameter: { k } }).body;
  assert.match(post({ key: 'x', items: [{ n: 'A', p: 1 }] }).error, /Sai/);
  const r = post({ key: 'K', count: 3, items: [{ n: 'Tủ <b>RF677</b>', p: 12010000 }] });
  const [k1, k2, k3] = r.links.map(u => u.split('k=')[1]);
  assert.match(get(k1), /12010000/); assert.doesNotMatch(get(k1), /<b>RF677/);
  t += 19 * 60e3; assert.match(get(k1), /12010000/);
  t += 2 * 60e3; assert.match(get(k1), /var d = null/);
  t += 3 * 3600e3; assert.match(get(k2), /12010000/);
  t += 2 * 3600e3; assert.match(get(k3), /var d = null/);
});
