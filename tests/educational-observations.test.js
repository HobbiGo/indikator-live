const test = require("node:test");
const assert = require("node:assert/strict");
const { analyzeCandles } = require("../public/educational-observations");

function sampleCandles(count = 60) {
  return Array.from({ length: count }, (_, i) => {
    const close = 100 + i * 0.2 + Math.sin(i / 3);
    const open = close - (i % 2 ? 0.15 : -0.12);
    return {
      time: 1_700_000_000 + i * 60,
      open,
      high: Math.max(open, close) + 0.3,
      low: Math.min(open, close) - 0.3,
      close,
      volume: 10 + i
    };
  });
}

test("educational observations require a minimum valid candle sample", () => {
  const result = analyzeCandles(sampleCandles(10));
  assert.equal(result.ready, false);
  assert.match(result.message, /minimal 20 candle/);
});

test("educational observations summarize structure, momentum, volatility and candle counts", () => {
  const result = analyzeCandles(sampleCandles());
  assert.equal(result.ready, true);
  assert.equal(result.stats.count, 50);
  assert.equal(result.stats.up + result.stats.down + result.stats.flat, 50);
  assert.equal(typeof result.trend, "string");
  assert.equal(typeof result.momentum, "string");
  assert.equal(typeof result.volatility, "string");
  assert.equal(typeof result.pattern, "string");
  assert.equal(typeof result.condition, "string");\n  assert.equal(typeof result.observations[0], "string");\n  assert.equal(result.historicalPatternSamples.sampleCount, 50);\n  assert.equal(result.historicalPatternSamples.bullish >= 0, true);\n  assert.equal(result.historicalPatternSamples.bearish >= 0, true);
  assert.equal("signal" in result, false);
  assert.equal("recommendation" in result, false);\n  assert.equal("buy" in result, false);\n  assert.equal("sell" in result, false);
});

test("educational observations safely reject malformed rows", () => {
  const result = analyzeCandles([...sampleCandles(19), { time: 0, open: 1, high: 0, low: 2, close: 1 }]);
  assert.equal(result.ready, false);
});
