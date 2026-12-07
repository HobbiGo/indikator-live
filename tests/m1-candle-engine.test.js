const test = require("node:test");
const assert = require("node:assert/strict");
const { bucketTime, applyTick, finalizeExpired } = require("../lib/m1-candle-engine");

test("buckets ticks by provider timestamp at UTC minute boundaries", () => {
  assert.equal(bucketTime(Date.UTC(2026, 11, 8, 10, 0, 59, 999)), Date.UTC(2026, 11, 8, 10, 0, 0) / 1000);
  assert.equal(bucketTime(Date.UTC(2026, 11, 8, 10, 1, 0, 0)), Date.UTC(2026, 11, 8, 10, 1, 0) / 1000);
});

test("builds OHLC from real ticks without inventing missing minutes", () => {
  const t0 = Date.UTC(2026, 11, 8, 10, 0, 2);
  let state = applyTick([], { timestampMs: t0, price: 4200.1 }, 60);
  state = applyTick(state.candles, { timestampMs: t0 + 10000, price: 4201.4 }, 60);
  state = applyTick(state.candles, { timestampMs: t0 + 20000, price: 4199.8 }, 60);
  state = applyTick(state.candles, { timestampMs: t0 + 60000, price: 4202.2 }, 60);

  assert.equal(state.candles.length, 2);
  assert.deepEqual(state.candles[0], {
    time: Math.floor(t0 / 60000) * 60,
    open: 4200.1,
    high: 4201.4,
    low: 4199.8,
    close: 4199.8,
    volume: 0
  });
  assert.equal(state.candles[1].open, 4202.2);
});

test("ignores late ticks from a candle that is already closed", () => {
  const t0 = Date.UTC(2026, 11, 8, 10, 0, 2);
  const first = applyTick([], { timestampMs: t0, price: 4200 }, 60);
  const next = applyTick(first.candles, { timestampMs: t0 + 60000, price: 4201 }, 60);
  const late = applyTick(next.candles, { timestampMs: t0 + 30000, price: 4190 }, 60);

  assert.equal(late.accepted, false);
  assert.equal(late.reason, "stale");
  assert.equal(late.candles.length, 2);
  assert.equal(late.candles[0].close, 4200);
});

test("rejects missing provider timestamps and invalid prices", () => {
  assert.equal(applyTick([], { timestampMs: 0, price: 4200 }).reason, "invalid");
  assert.equal(applyTick([], { timestampMs: Date.now(), price: 0 }).reason, "invalid");
});

test("locks the last candle at the provider minute boundary even before the next tick", () => {
  const t0 = Date.UTC(2026, 11, 8, 10, 0, 2);
  const first = applyTick([], { timestampMs: t0, price: 4200 }, 60);
  const boundary = finalizeExpired(first.candles, Date.UTC(2026, 11, 8, 10, 1, 0), 60, null);
  assert.equal(boundary.finalizedThrough, Math.floor(t0 / 60000) * 60);

  const late = applyTick(first.candles, { timestampMs: t0 + 30000, price: 4190 }, 60, 600, boundary.finalizedThrough);
  assert.equal(late.accepted, false);
  assert.equal(late.reason, "closed");
  assert.equal(late.candles[0].close, 4200);
});
