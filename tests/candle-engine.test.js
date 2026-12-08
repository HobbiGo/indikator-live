const test = require("node:test");
const assert = require("node:assert/strict");
const { MarketCandleEngine, aggregateCandles } = require("../lib/candle-engine");

test("builds OHLC candle using provider timestamps", () => {
  const engine = new MarketCandleEngine({ intervalSeconds: 60 });
  engine.ingestTick({ price: 100, timestampMs: 1800000001000, volume: 2, eventId: "a" }, 1800000001100);
  engine.ingestTick({ price: 104, timestampMs: 1800000005000, volume: 3, eventId: "b" }, 1800000005100);
  engine.ingestTick({ price: 98, timestampMs: 1800000020000, volume: 1, eventId: "c" }, 1800000020100);
  const candle = engine.snapshot()[0];
  assert.deepEqual(
    { open:candle.open, high:candle.high, low:candle.low, close:candle.close, volume:candle.volume, tickCount:candle.tickCount },
    { open:100, high:104, low:98, close:98, volume:6, tickCount:3 }
  );
});

test("accepts late ticks into their original bucket without moving the close forward", () => {
  const engine = new MarketCandleEngine({ intervalSeconds: 60 });
  engine.ingestTick({ price: 105, timestampMs: 1800000045000, eventId: "later" });
  const result = engine.ingestTick({ price: 101, timestampMs: 1800000030000, eventId: "earlier" });
  assert.equal(result.reason, "OUT_OF_ORDER_ACCEPTED");
  assert.equal(result.candle.open, 101);
  assert.equal(result.candle.close, 105);
});

test("rejects duplicate provider event ids", () => {
  const engine = new MarketCandleEngine();
  const tick = { price: 100, timestampMs: 1800000000000, eventId: "same" };
  assert.equal(engine.ingestTick(tick).accepted, true);
  assert.equal(engine.ingestTick(tick).reason, "DUPLICATE_EVENT");
});

test("aggregates lower timeframe candles into higher timeframe OHLC", () => {
  const result = aggregateCandles([
    {time:1800000120,open:12,high:14,low:11,close:13,volume:6},
    {time:1800000060,open:11,high:13,low:10,close:12,volume:5},
    {time:1800000000,open:10,high:12,low:9,close:11,volume:4}
  ], 300);
  assert.equal(result.length, 1);
  assert.deepEqual(
    {open:result[0].open,high:result[0].high,low:result[0].low,close:result[0].close,volume:result[0].volume},
    {open:10,high:14,low:9,close:13,volume:15}
  );
});
