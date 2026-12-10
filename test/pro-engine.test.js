const test = require("node:test");
const assert = require("node:assert/strict");
const engine = require("../lib/pro-engine");

function candle(time, close, extra = {}) {
  return {
    time, open: String(close - 1), high: String(close + 1),
    low: String(close - 2), close: String(close), volume: "10",
    isClosed: true, ...extra
  };
}

test("rejects invalid OHLC and misaligned timestamps", () => {
  const result = engine.validateCandle(candle(61, 100, { high: "99" }), 60);
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes("MISALIGNED_TIMESTAMP"));
  assert.ok(result.errors.includes("HIGH_BELOW_OPEN_OR_CLOSE"));
});

test("merges updates by candle timestamp without duplicate rows", () => {
  const first = candle(60, 100);
  const forming = candle(60, 101, { isClosed: false, isForming: true });
  const merged = engine.mergeCandles([first], [forming], 60);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].close, "100"); // closed candle cannot be reopened
});

test("detects missing candle intervals", () => {
  const gaps = engine.detectGaps([candle(60, 100), candle(240, 101)], 60);
  assert.equal(gaps.length, 1);
  assert.equal(gaps[0].missingCount, 2);
});

test("snapshot remains UNVERIFIED unless a verified stream heartbeat is supplied", () => {
  const now = Date.now();
  const candles = Array.from({ length: 60 }, (_, i) => candle(60 * (i + 1), 100 + i));
  const snapshot = engine.buildSnapshot({
    symbol: "TEST/USD", timeframe: "1m", provider: "test-provider",
    candles, ingestedAt: now
  });
  assert.equal(snapshot.status, engine.STATUS.UNVERIFIED);
  assert.equal(snapshot.intelligence.usable, true);
  assert.match(snapshot.snapshotHash, /^[a-f0-9]{64}$/);
});

test("acceptance report requires exact last-closed OHLCV match and LIVE status", () => {
  const now = Date.now();
  const candles = Array.from({ length: 60 }, (_, i) => candle(60 * (i + 1), 100 + i));
  const snapshot = engine.buildSnapshot({
    symbol: "TEST/USD", timeframe: "1m", provider: "test-provider",
    candles, ingestedAt: now, sourceUpdatedAt: now, streamVerified: true
  });
  const last = snapshot.candles[snapshot.candles.length - 1];
  const report = engine.buildAcceptanceReport(snapshot, last);
  assert.equal(report.passed, true);
  assert.equal(report.lastClosedCandleMatchesExchange, true);
});
