const test = require("node:test");
const assert = require("node:assert/strict");
const engine = require("../signal-engine.js");
function sample(n = 180) {
  return Array.from({ length: n }, (_, i) => {
    const close = 100 + i * 0.22 + Math.sin(i / 4) * 0.7;
    return { time: 1700000000 + i * 60, open: close - 0.08, high: close + 0.4, low: close - 0.4, close, volume: 100 + i };
  });
}
test("indicator series preserve length and warm-up nulls", () => {
  const rows = sample(), closes = rows.map(x => x.close);
  assert.equal(engine.emaSeries(closes, 20).length, rows.length);
  assert.equal(engine.rsiSeries(closes, 14).length, rows.length);
  assert.equal(engine.atrSeries(rows, 14).length, rows.length);
  assert.equal(engine.emaSeries(closes, 20)[18], null);
});
test("classification is deterministic and labels every candle", () => {
  const rows = sample(), a = engine.classify(rows), b = engine.classify(rows);
  assert.equal(a.length, rows.length);
  assert.deepEqual(a, b);
  assert.ok(a.every(x => ["BUY", "SELL", "NEUTRAL"].includes(x.classification)));
  assert.ok(a.every(x => Number.isFinite(x.alignmentScore)));
});
test("backtest uses next candle open and bounded metrics", () => {
  const rows = sample(), result = engine.backtest(rows, { horizon: 3 });
  assert.ok(result.tradeCount > 0);
  assert.ok(result.winRate >= 0 && result.winRate <= 1);
  assert.equal(result.trades[0].entryTime, rows[rows.findIndex(x => x.time === result.trades[0].signalTime) + 1].time);
  assert.ok(Number.isFinite(result.cumulativeReturn));
});
test("insufficient history remains neutral", () => {
  const labels = engine.classify(sample(30));
  assert.equal(labels[0].classification, "NEUTRAL");
  assert.equal(labels[29].classification, "NEUTRAL");
});
