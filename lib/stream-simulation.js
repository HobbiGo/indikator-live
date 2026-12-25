// Deterministic helpers for testing stream reliability without a live provider.
class ReconnectBackoff {
  constructor({ initialMs = 1000, maxMs = 30000, random = () => 0.5 } = {}) {
    this.initialMs = Math.max(1, Number(initialMs) || 1000);
    this.maxMs = Math.max(this.initialMs, Number(maxMs) || 30000);
    this.random = random;
    this.attempt = 0;
  }

  nextDelay() {
    const base = Math.min(this.maxMs, this.initialMs * (2 ** this.attempt));
    this.attempt += 1;
    // Bounded +/- 10% jitter; random is injectable for deterministic tests.
    const sample = Math.min(1, Math.max(0, Number(this.random()) || 0));
    const jitter = 0.9 + sample * 0.2;
    return Math.min(this.maxMs, Math.round(base * jitter));
  }

  reset() {
    this.attempt = 0;
  }
}

function inspectSyntheticTick(tick, receivedAtMs, seen = new Set()) {
  const timestampMs = Number(tick && tick.timestampMs);
  const price = Number(tick && tick.price);
  const eventId = tick && tick.eventId != null ? String(tick.eventId) : "";
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return { accepted: false, reason: "INVALID_TIMESTAMP" };
  if (!Number.isFinite(price) || price <= 0) return { accepted: false, reason: "INVALID_PRICE" };
  if (!eventId) return { accepted: false, reason: "MISSING_EVENT_ID" };
  if (seen.has(eventId)) return { accepted: false, reason: "DUPLICATE_EVENT" };
  seen.add(eventId);
  const arrival = Number(receivedAtMs);
  return {
    accepted: true,
    reason: "ACCEPTED",
    eventId,
    latencyMs: Number.isFinite(arrival) ? arrival - timestampMs : null
  };
}

module.exports = { ReconnectBackoff, inspectSyntheticTick };
