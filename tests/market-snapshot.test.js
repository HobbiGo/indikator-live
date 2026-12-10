"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { buildMarketSnapshot } = require("../lib/market-snapshot");

function candles(count = 200) {
  return Array.from({ length: count }, (_, i) => ({
    time: 1_700_000_000 + i * 60,
    open: 100 + i, high: 102 + i, low: 99 + i, close: 101 + i, volume: 10
  }));
}

test("builds a single canonical snapshot with candle close as current price", () => {
  const rows = candles();
  const snapshot = buildMarketSnapshot({
    market: "METAL", symbol: "XAU/USD", interval: "1m",
    provider: "Twelve Data", providerType: "REST time_series",
    fetchedAt: new Date((rows.at(-1).time + 60) * 1000).toISOString(),
    candles: rows, quality: { invalidRows: 0, duplicateTimestamps: 0, gapCount: 0 }
  });
  assert.equal(snapshot.currentPrice, rows.at(-1).close);
  assert.equal(snapshot.analysisReady, true);
  assert.equal(snapshot.liveVerified, false);
  assert.equal(snapshot.status, "SNAPSHOT");
});

test("rejects unordered and malformed candles", () => {
  const rows = candles();
  rows[10].time = rows[9].time;
  assert.throws(() => buildMarketSnapshot({
    market: "METAL", symbol: "XAU/USD", interval: "1m",
    fetchedAt: new Date().toISOString(), candles: rows
  }), /timestamp/);
});

test("does not mark incomplete history as analysis ready", () => {
  const rows = candles(100);
  const snapshot = buildMarketSnapshot({
    market: "US", symbol: "AAPL", interval: "1m",
    fetchedAt: new Date((rows.at(-1).time + 60) * 1000).toISOString(),
    candles: rows, quality: { invalidRows: 0, duplicateTimestamps: 0 }
  });
  assert.equal(snapshot.analysisReady, false);
});

test("degrades integrity when normalization reported rejected rows", () => {
  const rows = candles();
  const snapshot = buildMarketSnapshot({
    market: "US", symbol: "AAPL", interval: "1m",
    fetchedAt: new Date((rows.at(-1).time + 60) * 1000).toISOString(),
    candles: rows, quality: { invalidRows: 1, duplicateTimestamps: 0 }
  });
  assert.equal(snapshot.status, "INVALID");
  assert.equal(snapshot.analysisReady, false);
});
