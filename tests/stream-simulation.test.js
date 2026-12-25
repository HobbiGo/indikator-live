const test = require("node:test");
const assert = require("node:assert/strict");
const { ReconnectBackoff, inspectSyntheticTick } = require("../lib/stream-simulation");

test("reconnect backoff grows exponentially, caps, and resets", () => {
  const backoff = new ReconnectBackoff({ initialMs: 1000, maxMs: 5000, random: () => 0.5 });
  assert.deepEqual(
    [backoff.nextDelay(), backoff.nextDelay(), backoff.nextDelay(), backoff.nextDelay(), backoff.nextDelay()],
    [1000, 2000, 4000, 5000, 5000]
  );
  backoff.reset();
  assert.equal(backoff.nextDelay(), 1000);
});

test("reconnect jitter stays within the documented ten-percent band", () => {
  const low = new ReconnectBackoff({ initialMs: 1000, random: () => 0 });
  const high = new ReconnectBackoff({ initialMs: 1000, random: () => 1 });
  assert.equal(low.nextDelay(), 900);
  assert.equal(high.nextDelay(), 1100);
});

test("synthetic tick quality rejects invalid, missing-id, and duplicate events", () => {
  const seen = new Set();
  assert.equal(inspectSyntheticTick({ price: 0, timestampMs: 1000, eventId: "a" }, 1100, seen).reason, "INVALID_PRICE");
  assert.equal(inspectSyntheticTick({ price: 10, timestampMs: 1000 }, 1100, seen).reason, "MISSING_EVENT_ID");
  assert.equal(inspectSyntheticTick({ price: 10, timestampMs: 1000, eventId: "a" }, 1100, seen).accepted, true);
  assert.equal(inspectSyntheticTick({ price: 11, timestampMs: 1050, eventId: "a" }, 1120, seen).reason, "DUPLICATE_EVENT");
});

test("synthetic arrival latency is measured from event and receive timestamps", () => {
  const result = inspectSyntheticTick({ price: 10, timestampMs: 1000, eventId: "latency-1" }, 1240);
  assert.equal(result.accepted, true);
  assert.equal(result.latencyMs, 240);
});
