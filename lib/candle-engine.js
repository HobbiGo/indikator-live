// lib/candle-engine.js - FIXED: O(1) per tick, no full sort/snapshot per tick
// Prinsip: 1 tick -> update 1 bucket M1 -> fan-out ke M5/M15/H1/D1/W1
// Exchange pakai arrival order untuk open, bukan timestamp terkecil.

class MarketCandleEngine {
  constructor(options = {}) {
    this.intervalSeconds = Number(options.intervalSeconds) || 60;
    this.maxCandles = Math.max(20, Number(options.maxCandles) || 600);
    this.candles = new Map(); // bucket -> candle
    this.sortedBuckets = [];  // bucket terurut naik, di-maintain incremental
    this.seenEventIds = new Set();
    this.seenEventQueue = [];
    this.latestEventTimeMs = 0;
  }

  ingestTick(tick, receivedAtMs = Date.now()) {
    const price = Number(tick && tick.price);
    const timestampMs = Number(tick && tick.timestampMs);
    const volume = Number(tick && tick.volume);
    const eventId = tick && tick.eventId != null ? String(tick.eventId) : null;

    if (!Number.isFinite(price) || price <= 0) return { accepted: false, reason: 'INVALID_PRICE' };
    if (!Number.isFinite(timestampMs) || timestampMs <= 0) return { accepted: false, reason: 'INVALID_TIMESTAMP' };
    if (eventId && this.seenEventIds.has(eventId)) return { accepted: false, reason: 'DUPLICATE_EVENT' };

    const intervalMs = this.intervalSeconds * 1000;
    const bucketMs = Math.floor(timestampMs / intervalMs) * intervalMs;
    const bucket = Math.floor(bucketMs / 1000);

    let candle = this.candles.get(bucket);
    const isNewBucket = !candle;
    if (isNewBucket) {
      // Bucket baru selalu di ujung kanan (tick real-time jalan maju).
      // Kalau tick telat bikin bucket lama, insert pakai binary search, bukan sort ulang.
      candle = { time: bucket, open: price, high: price, low: price, close: price, volume: 0, tickCount: 0 };
      this.candles.set(bucket, candle);
      this._insertBucketSorted(bucket);
      // Buang candle paling lama, O(1)
      while (this.sortedBuckets.length > this.maxCandles) {
        this.candles.delete(this.sortedBuckets.shift());
      }
    }

    // OPEN = harga tick pertama yang DITERIMA di bucket ini (seperti exchange).
    // Jangan diubah lagi oleh tick telat.
    candle.high = Math.max(candle.high, price);
    candle.low = Math.min(candle.low, price);
    candle.close = price; // close = tick terakhir yang diterima
    candle.volume += Number.isFinite(volume) && volume > 0 ? volume : 0;
    candle.tickCount += 1;

    if (eventId) {
      this.seenEventIds.add(eventId);
      this.seenEventQueue.push(eventId);
      if (this.seenEventQueue.length > 5000) this.seenEventIds.delete(this.seenEventQueue.shift());
    }

    const isLate = timestampMs < this.latestEventTimeMs;
    this.latestEventTimeMs = Math.max(this.latestEventTimeMs, timestampMs);

    return {
      accepted: true,
      reason: isLate ? 'OUT_OF_ORDER_ACCEPTED' : 'ACCEPTED',
      candle: { ...candle },
      isNewBucket,
      isLatestBucket: this.sortedBuckets.length > 0 && this.sortedBuckets[this.sortedBuckets.length - 1] === bucket,
      latencyMs: Number.isFinite(receivedAtMs) ? Math.max(0, receivedAtMs - timestampMs) : null,
      // TIDAK return semua candles lagi. Panggil snapshot() hanya saat butuh render / kirim ke UI.
    };
  }

  // Binary search insert, O(log n) dan hanya untuk bucket baru / tick telat.
  _insertBucketSorted(bucket) {
    const arr = this.sortedBuckets;
    if (arr.length === 0 || bucket > arr[arr.length - 1]) { arr.push(bucket); return; }
    let lo = 0, hi = arr.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid] < bucket) lo = mid + 1; else hi = mid; }
    if (arr[lo] !== bucket) arr.splice(lo, 0, bucket);
  }

  snapshot() {
    // Dipanggil hanya saat render / kirim ke client, bukan tiap tick.
    return this.sortedBuckets.map((b) => ({ ...this.candles.get(b) }));
  }

  getLatest() {
    if (!this.sortedBuckets.length) return null;
    return { ...this.candles.get(this.sortedBuckets[this.sortedBuckets.length - 1]) };
  }

  reset() {
    this.candles.clear(); this.sortedBuckets = [];
    this.seenEventIds.clear(); this.seenEventQueue = [];
    this.latestEventTimeMs = 0;
  }
}

// Agregasi INCREMENTAL: jangan panggil ini tiap tick dari nol.
// Pakai: M1 -> update M5/M15/H1/D1/W1 hanya untuk bucket target yang berubah.
class MultiTimeframeEngine {
  constructor(intervals = [60, 300, 900, 3600, 86400, 604800]) {
    this.engines = new Map(intervals.map((s) => [s, new MarketCandleEngine({ intervalSeconds: s })]));
  }
  // 1 tick masuk -> semua timeframe update candle terakhirnya sendiri, barengan.
  ingestTick(tick, receivedAtMs = Date.now()) {
    const out = {};
    for (const [interval, engine] of this.engines) out[interval] = engine.ingestTick(tick, receivedAtMs);
    return out; // tiap timeframe hanya return candle-nya yang berubah
  }
  snapshot(interval) { return this.engines.get(interval)?.snapshot() || []; }
  getLatest(interval) { return this.engines.get(interval)?.getLatest() || null; }
}

// Dipakai hanya untuk backfill / load history pertama kali, BUKAN tiap tick.
function aggregateCandles(sourceCandles, targetIntervalSeconds) {
  const interval = Number(targetIntervalSeconds);
  if (!Array.isArray(sourceCandles) || !Number.isFinite(interval) || interval <= 0) return [];
  const buckets = new Map();
  // Asumsi source sudah terurut (dari snapshot()). Jangan sort ulang tiap tick.
  for (const source of sourceCandles) {
    const time = Number(source && source.time);
    const open = Number(source && source.open);
    const high = Number(source && source.high);
    const low = Number(source && source.low);
    const close = Number(source && source.close);
    const volume = Number(source && source.volume);
    if (!Number.isFinite(time) || ![open, high, low, close].every((v) => Number.isFinite(v) && v > 0)) continue;
    const bucket = Math.floor(time / interval) * interval;
    const candle = buckets.get(bucket);
    if (!candle) buckets.set(bucket, { time: bucket, open, high, low, close, volume: Number.isFinite(volume) && volume > 0 ? volume : 0 });
    else { candle.high = Math.max(candle.high, high); candle.low = Math.min(candle.low, low); candle.close = close; candle.volume += Number.isFinite(volume) && volume > 0 ? volume : 0; }
  }
  return Array.from(buckets.values()); // sudah terurut karena source terurut
}

module.exports = { MarketCandleEngine, MultiTimeframeEngine, aggregateCandles };
