"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { buildAnalysisSnapshot, aggregateProviderResults } = require("../lib/ai-analysis");

const context = {
  marketType: "US", symbol: "AAPL", interval: "5m", currentPrice: 100,
  lastCandle: { time: 1800000000, open: 99, high: 101, low: 98, close: 100, volume: 10 },
  ema20: 99, ema50: 98, ema200: 95, rsi: 55,
  macd: { macd: 1, signal: 0.8, histogram: 0.2 },
  atr: 2, adx: 22, plusDI: 25, minusDI: 15, volRatio: 1.1,
  support: 90, resistance: 110
};
const candles = Array.from({ length: 40 }, (_, i) => ({
  time: 1800000000 + i * 300, open: 99, high: 101, low: 98, close: 100, volume: 10
}));

test("builds a normalized, bounded analysis snapshot without modifying input candles", () => {
  const input = { context, candles, sourceLabel: "Twelve Data REST", dataQuality: { integrityStatus: "CHECKED" } };
  const before = JSON.stringify(input);
  const snapshot = buildAnalysisSnapshot(input);
  assert.equal(snapshot.market.symbol, "AAPL");
  assert.equal(snapshot.market.timeframe, "5m");
  assert.equal(snapshot.candleCount, 40);
  assert.equal(snapshot.indicators.rsi14, 55);
  assert.equal(JSON.stringify(input), before);
});

test("rejects unsupported market and timeframe values", () => {
  assert.throws(() => buildAnalysisSnapshot({ context: { ...context, marketType: "UNKNOWN" }, candles }));
  assert.throws(() => buildAnalysisSnapshot({ context: { ...context, interval: "10m" }, candles }));
});

test("does not report consensus when fewer than two AI providers complete", () => {
  const result = aggregateProviderResults([
    { id: "ai-1", status: "completed", analysis: { marketCondition: "mixed" } },
    { id: "ai-2", status: "awaiting_provider" },
    { id: "ai-3", status: "awaiting_provider" }
  ]);
  assert.equal(result.status, "PARTIAL");
  assert.equal(result.agreement, "NOT_ENOUGH_PROVIDERS");
  assert.equal(result.completedCount, 1);
});
