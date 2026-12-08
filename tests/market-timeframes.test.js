const test = require("node:test");
const assert = require("node:assert/strict");
const { INTERVALS } = require("../api/market-history");

test("supports all seven requested market timeframes", () => {
  assert.deepEqual(INTERVALS, {
    "1m": "1min",
    "5m": "5min",
    "15m": "15min",
    "30m": "30min",
    "1h": "1h",
    "4h": "4h",
    "1d": "1day"
  });
});

test("M30 maps to the provider's 30-minute interval internally", () => {
  assert.equal(INTERVALS["30m"], "30min");
});
