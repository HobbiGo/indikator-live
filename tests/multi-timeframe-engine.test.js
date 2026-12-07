const test = require("node:test");
const assert = require("node:assert/strict");
const { TIMEFRAMES, bucketTime, create } = require("../lib/multi-timeframe-engine");

const at = (h, m, s = 0, ms = 0) => Date.UTC(2026, 11, 8, h, m, s, ms);

test("defines all seven required timeframes with UTC-aligned buckets", () => {
  assert.deepEqual(Object.keys(TIMEFRAMES), ["1m", "5m", "10m", "15m", "30m", "1h", "1d"]);
  assert.equal(bucketTime(at(10, 9, 59, 999), 600), Date.UTC(2026, 11, 8, 10, 0) / 1000);
  assert.equal(bucketTime(at(10, 10), 600), Date.UTC(2026, 11, 8, 10, 10) / 1000);
  assert.equal(bucketTime(at(23, 59), 86400), Date.UTC(2026, 11, 8, 0, 0) / 1000);
});

test("builds all timeframes from the same ordered tick stream", () => {
  const engine = create();
  const ticks = [
    { timestampMs: at(10, 0, 1), price: 4200 },
    { timestampMs: at(10, 1, 2), price: 4203 },
    { timestampMs: at(10, 6, 3), price: 4198 },
    { timestampMs: at(10, 11, 4), price: 4205 }
  ];
  for (const tick of ticks) assert.equal(engine.ingest(tick).accepted, true);

  const m1 = engine.get("1m");
  const m5 = engine.get("5m");
  const m10 = engine.get("10m");
  const m15 = engine.get("15m");
  assert.equal(m1.length, 4);
  assert.equal(m5.length, 3);
  assert.equal(m10.length, 2);
  assert.equal(m15.length, 1);
  assert.deepEqual(m15[0], { time: Date.UTC(2026, 11, 8, 10, 0) / 1000, open: 4200, high: 4205, low: 4198, close: 4205, volume: 0 });
});

test("updates OHLC without fabricating empty intervals", () => {
  const engine = create();
  engine.ingest({ timestampMs: at(10, 0, 1), price: 4200 });
  engine.ingest({ timestampMs: at(10, 0, 5), price: 4204 });
  engine.ingest({ timestampMs: at(10, 3, 1), price: 4197 });
  const candles = engine.get("1m");
  assert.equal(candles.length, 2);
  assert.deepEqual(candles[0], { time: Date.UTC(2026, 11, 8, 10, 0) / 1000, open: 4200, high: 4204, low: 4200, close: 4204, volume: 0 });
  assert.equal(candles[1].open, 4197);
});

test("rejects invalid, duplicate, and out-of-order ticks", () => {
  const engine = create();
  assert.equal(engine.ingest({ timestampMs: 0, price: 4200 }).reason, "invalid");
  const tick = { timestampMs: at(10, 0, 1), price: 4200 };
  assert.equal(engine.ingest(tick).accepted, true);
  assert.equal(engine.ingest(tick).reason, "duplicate");
  assert.equal(engine.ingest({ timestampMs: at(10, 0), price: 4190 }).reason, "out_of_order");
});

test("seeds provider history and updates only the forming candle", () => {
  const engine = create();
  const history = [
    { time: Date.UTC(2026, 11, 8, 9, 58) / 1000, open: 4190, high: 4195, low: 4188, close: 4192 },
    { time: Date.UTC(2026, 11, 8, 9, 59) / 1000, open: 4192, high: 4200, low: 4191, close: 4198 }
  ];
  assert.equal(engine.seed("1m", history), true);
  engine.ingest({ timestampMs: at(10, 0, 1), price: 4201 });
  const candles = engine.get("1m");
  assert.equal(candles.length, 3);
  assert.equal(candles[1].close, 4198);
  assert.equal(candles[2].open, 4201);
});
