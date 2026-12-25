const test = require("node:test");
const assert = require("node:assert/strict");

const { MarketCandleEngine, aggregateCandles } = require("../lib/candle-engine");
const { normalizeTwelveDataCandles, inspectCandleSeries } = require("../lib/market-data-quality");

test("candle engine builds OHLCV from ticks", () => {
  const engine = new MarketCandleEngine({ intervalSeconds: 60 });
  const base = 1_700_000_040_000;
  const first = engine.ingestTick({ price: 100, timestampMs: base, volume: 2 }, base + 5);
  const second = engine.ingestTick({ price: 104, timestampMs: base + 10_000, volume: 3 }, base + 10_005);
  const third = engine.ingestTick({ price: 98, timestampMs: base + 20_000, volume: 1 }, base + 20_005);

  assert.equal(first.accepted, true);
  assert.equal(second.accepted, true);
  assert.equal(third.accepted, true);
  assert.deepEqual(engine.snapshot(), [{
    time: Math.floor(base / 60_000) * 60,
    open: 100,
    high: 104,
    low: 98,
    close: 98,
    volume: 6,
    tickCount: 3
  }]);
});

test("candle engine rejects invalid ticks and duplicate event IDs", () => {
  const engine = new MarketCandleEngine({ intervalSeconds: 60 });
  assert.equal(engine.ingestTick({ price: 0, timestampMs: 1_700_000_000_000 }).reason, "INVALID_PRICE");
  assert.equal(engine.ingestTick({ price: 10, timestampMs: 0 }).reason, "INVALID_TIMESTAMP");
  const tick = { price: 10, timestampMs: 1_700_000_000_000, eventId: "evt-1" };
  assert.equal(engine.ingestTick(tick).accepted, true);
  assert.equal(engine.ingestTick(tick).reason, "DUPLICATE_EVENT");
});

test("aggregateCandles combines ordered OHLCV buckets", () => {
  const rows = aggregateCandles([
    { time: 120, open: 12, high: 14, low: 11, close: 13, volume: 4 },
    { time: 60, open: 10, high: 12, low: 9, close: 11, volume: 2 },
    { time: 130, open: 13, high: 16, low: 12, close: 15, volume: 5 }
  ], 300);

  assert.deepEqual(rows, [{
    time: 0, open: 10, high: 16, low: 9, close: 15, volume: 11
  }]);
});

test("market data normalization sorts candles and removes invalid or duplicate rows", () => {
  const result = normalizeTwelveDataCandles([
    { datetime: "2025-01-01 00:01:00", open: "11", high: "13", low: "10", close: "12", volume: "5" },
    { datetime: "2025-01-01 00:00:00", open: "10", high: "12", low: "9", close: "11", volume: "3" },
    { datetime: "2025-01-01 00:00:00", open: "10", high: "12", low: "9", close: "11", volume: "3" },
    { datetime: "not-a-date", open: "10", high: "12", low: "9", close: "11" },
    { datetime: "2025-01-01 00:02:00", open: "10", high: "8", low: "9", close: "11" }
  ]);

  assert.equal(result.candles.length, 2);
  assert.equal(result.invalidRows, 2);
  assert.equal(result.duplicateTimestamps, 1);
  assert.ok(result.candles[0].time < result.candles[1].time);
});

test("quality inspection reports candle gaps and snapshot freshness metadata", () => {
  const candles = [
    { time: 1_700_000_000, open: 10, high: 11, low: 9, close: 10, volume: 1 },
    { time: 1_700_000_180, open: 10, high: 12, low: 9, close: 11, volume: 1 }
  ];
  const quality = inspectCandleSeries(candles, 60, 1_700_000_250);

  assert.equal(quality.gapCount, 1);
  assert.equal(quality.candleCount, 2);
  assert.equal(quality.latestCandleTimestamp, 1_700_000_180);
  assert.equal(quality.latestCandleIsForming, false);
});
