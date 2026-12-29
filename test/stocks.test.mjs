import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, benchLookup, entryPlan, fairValue, shortScore } from '../lib/stocks.js';
import { buildStocks } from '../lib/stock-data.js';
import { loadSetSeed } from '../lib/build.js';
import * as mock from '../mock.js';

const peer = { pe: 13.5, pb: 1.50479 };
const ea = { sector: 'Utilities', pe: null, pb: 0.6131451, roe: -0.15385, margin: -0.3419, target: 1, analysts: 1 };
const good = { sector: 'Utilities', pe: 10, pb: 1, roe: 0.12, margin: 0.1, target: 13, analysts: 8 };
const t = { price: 10, sma20: 9.9, sma50: 9.8, sma200: 9.95, sma50Slope: 0.01, atr: 0.2, rsi: 60, macd: 1, ret1m: 0.05, volRatio: 1, rel3m: null };
const lv = { support: [{ price: 9.95, kind: 'เส้นค่าเฉลี่ย 200 วัน' }], resistance: [] };

test('หุ้นขาดทุนแบบ EA: ไม่มีมูลค่าและไม่มีโซนระยะยาว แม้ราคาอยู่ใกล้แนวรับ', () => {
  const fv = fairValue(ea, peer, 10);
  assert.equal(fv.mid, null); assert.equal(fv.reason, 'loss');
  assert.equal(entryPlan(t, lv, fv, ea).long, null);
});
test('มีวิธีเดียว: ไม่มีมูลค่า แต่ใช้แนวรับได้', () => {
  const p = { ...good, analysts: 1 }, fv = fairValue(p, peer, 10);
  assert.equal(fv.mid, null); assert.equal(fv.reason, 'insufficient');
  assert.equal(entryPlan(t, lv, fv, p).long.basis, 'support');
});
test('หุ้นกำไรที่มี 2 วิธี: ได้ค่ากลางเหมือนเดิม', () => {
  const fv = fairValue(good, peer, 10);
  assert.equal(fv.used, 2); assert.equal(fv.mid, 13.25);
  assert.equal(entryPlan(t, lv, fv, good).long.basis, 'value');
});
test('roe/margin เป็น null ไม่นับว่าขาดทุน', () => {
  assert.equal(fairValue({ ...good, roe: null, margin: null }, peer, 10).mid, 13.25);
});
test('ไม่มีผลเทียบตลาด: ปรับฐานเป็น 100 และแจ้งว่าขาด', () => {
  const s = shortScore(t); // (40 + 25 + 8) / 80
  assert.equal(s.score, 91); assert.deepEqual(s.missing, ['relative']); assert.equal(s.coverage, 80);
  const f = shortScore({ ...t, rel3m: 0 });
  assert.equal(f.score, 83); assert.deepEqual(f.missing, []);
});
test('ดัชนีอ้างอิงที่ขาดช่วงนานถือว่าไม่มีข้อมูล', () => {
  const b = benchLookup({ d: ['2026-01-05'], c: [1300] });
  assert.equal(b('2026-01-09'), 1300); assert.equal(b('2026-03-01'), null); assert.equal(b('2026-01-01'), null);
});
test('Yahoo ให้ประวัติ SET มาแค่ไม่กี่วัน: เติมจากประวัติที่เก็บเอง และล้าง backtest เวอร์ชันเก่า', async () => {
  const seed = loadSetSeed(), dates = seed.map((x) => x.date);
  const old = Array.from({ length: 400 }, (_, i) => new Date(Date.parse(dates[0]) - (400 - i) * 864e5).toISOString().slice(0, 10));
  const d = [...old, ...dates], c = d.map((_, i) => 10 + i * 0.01 + Math.sin(i / 9));
  const H = { d, c, h: c, l: c, v: c.map(() => 1e6), divs: [], currency: 'THB' };
  const S = { ...mock, fetchQuotes: async () => ({}), fetchStockHistory: async (s) => (s === '^SET.BK' ? { ...H, d: d.slice(-1), c: [seed.at(-1).value], h: [1], l: [1], v: [0] } : H) };
  const run = (setHistory, cache = {}) => buildStocks({ S, cache, mock: true, setHistory });
  const cache = { backtest: { at: Date.now(), data: { entry: {} } } };
  const without = await run([]), withSet = await run(seed, cache);
  const rel = (r) => r.details['PTT.BK'].analysis.t.rel3m;
  assert.equal(rel(without), null);
  assert.ok(Number.isFinite(rel(withSet)));
  assert.equal(cache.backtest.data.version, 2);
});
