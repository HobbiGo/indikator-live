class MarketCandleEngine {
  constructor(options = {}) {
    this.intervalSeconds = Number(options.intervalSeconds) || 60;
    this.maxCandles = Math.max(20, Number(options.maxCandles) || 600);
    this.candles = new Map();
    this.seenEventIds = new Set();
    this.seenEventQueue = [];
    this.latestEventTimeMs = 0;
  }

  ingestTick(tick, receivedAtMs = Date.now()) {
    const price = Number(tick && tick.price);
    const timestampMs = Number(tick && tick.timestampMs);
    const volume = Number(tick && tick.volume);
    const eventId = tick && tick.eventId != null ? String(tick.eventId) : null;

    if (!Number.isFinite(price) || price <= 0) return { accepted: false, reason: "INVALID_PRICE" };
    if (!Number.isFinite(timestampMs) || timestampMs <= 0) return { accepted: false, reason: "INVALID_TIMESTAMP" };
    if (eventId && this.seenEventIds.has(eventId)) return { accepted: false, reason: "DUPLICATE_EVENT" };

    const bucketMs = Math.floor(timestampMs / (this.intervalSeconds * 1000)) * this.intervalSeconds * 1000;
    const bucket = Math.floor(bucketMs / 1000);
    const candle = this.candles.get(bucket) || {
      time: bucket, open: price, high: price, low: price, close: price,
      volume: 0, firstTickTimeMs: timestampMs, lastTickTimeMs: timestampMs,
      tickCount: 0
    };

    candle.high = Math.max(candle.high, price);
    candle.low = Math.min(candle.low, price);
    if (timestampMs < candle.firstTickTimeMs) {
      candle.firstTickTimeMs = timestampMs;
      candle.open = price;
    }
    if (timestampMs >= candle.lastTickTimeMs) {
      candle.lastTickTimeMs = timestampMs;
      candle.close = price;
    }
    candle.volume += Number.isFinite(volume) && volume > 0 ? volume : 0;
    candle.tickCount += 1;
    this.candles.set(bucket, candle);

    if (eventId) {
      this.seenEventIds.add(eventId);
      this.seenEventQueue.push(eventId);
      if (this.seenEventQueue.length > 5000) {
        const expired = this.seenEventQueue.shift();
        this.seenEventIds.delete(expired);
      }
    }

    this.latestEventTimeMs = Math.max(this.latestEventTimeMs, timestampMs);
    const sorted = Array.from(this.candles.values()).sort((a, b) => a.time - b.time);
    while (sorted.length > this.maxCandles) {
      const removed = sorted.shift();
      this.candles.delete(removed.time);
    }

    const normalized = this.snapshot();
    const current = this.candles.get(bucket);
    return {
      accepted: true,
      reason: timestampMs < this.latestEventTimeMs ? "OUT_OF_ORDER_ACCEPTED" : "ACCEPTED",
      candle: { ...current },
      isLatestBucket: normalized.length > 0 && normalized[normalized.length - 1].time === bucket,
      latencyMs: Number.isFinite(receivedAtMs) ? Math.max(0, receivedAtMs - timestampMs) : null,
      candles: normalized
    };
  }

  snapshot() {
    return Array.from(this.candles.values())
      .sort((a, b) => a.time - b.time)
      .map(({ firstTickTimeMs, lastTickTimeMs, ...candle }) => ({ ...candle }));
  }

  reset() {
    this.candles.clear();
    this.seenEventIds.clear();
    this.seenEventQueue = [];
    this.latestEventTimeMs = 0;
  }
}

function aggregateCandles(sourceCandles, targetIntervalSeconds) {
  const interval = Number(targetIntervalSeconds);
  if (!Array.isArray(sourceCandles) || !Number.isFinite(interval) || interval <= 0) return [];
  const buckets = new Map();

  const chronological = sourceCandles.slice().sort((a, b) => Number(a && a.time) - Number(b && b.time));\n  for (const source of chronological) {
    const time = Number(source && source.time);
    const open = Number(source && source.open);
    const high = Number(source && source.high);
    const low = Number(source && source.low);
    const close = Number(source && source.close);
    const volume = Number(source && source.volume);
    if (!Number.isFinite(time) || ![open, high, low, close].every(v => Number.isFinite(v) && v > 0)) continue;
    const bucket = Math.floor(time / interval) * interval;
    const candle = buckets.get(bucket);
    if (!candle) {
      buckets.set(bucket, { time: bucket, open, high, low, close, volume: Number.isFinite(volume) && volume > 0 ? volume : 0 });
    } else {
      candle.high = Math.max(candle.high, high);
      candle.low = Math.min(candle.low, low);
      candle.close = close;
      candle.volume += Number.isFinite(volume) && volume > 0 ? volume : 0;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

module.exports = { MarketCandleEngine, aggregateCandles };
