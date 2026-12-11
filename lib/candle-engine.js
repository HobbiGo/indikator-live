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

  const chronological = sourceCandles.slice().sort((a, b) => Number(a && a.time) - Number(b && b.time));
  for (const source of chronological) {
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


// Multi-timeframe live engine added without removing the legacy API.
// lib/candle-engine.js — Multi-timeframe live candle engine
// Input ticks must pass market-data-quality.js before ingesting.
// All timestamps are Unix milliseconds at the engine boundary; stored candle times are Unix seconds.

const TIMEFRAMES = Object.freeze({
  M1: 60 * 1000,
  M5: 5 * 60 * 1000,
  M15: 15 * 60 * 1000,
  H1: 60 * 60 * 1000,
  D1: 24 * 60 * 60 * 1000,
  W1: 7 * 24 * 60 * 60 * 1000
});

function normalizeSymbol(symbol = "") {
  return String(symbol).toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function bucketStart(timeMs, timeframeMs) {
  if (timeframeMs === TIMEFRAMES.D1) {
    const date = new Date(timeMs);
    date.setUTCHours(0, 0, 0, 0);
    return date.getTime();
  }
  if (timeframeMs === TIMEFRAMES.W1) {
    const date = new Date(timeMs);
    const daysSinceMonday = (date.getUTCDay() + 6) % 7;
    date.setUTCDate(date.getUTCDate() - daysSinceMonday);
    date.setUTCHours(0, 0, 0, 0);
    return date.getTime();
  }
  return Math.floor(timeMs / timeframeMs) * timeframeMs;
}

function makeCandle(symbol, timeframe, bucketMs, price, volume, nowMs) {
  return {
    symbol, timeframe, time: Math.floor(bucketMs / 1000),
    open: price, high: price, low: price, close: price,
    volume, tickCount: 1, isClosed: false, updatedAt: nowMs
  };
}

function validOHLC(candle) {
  const values = [candle.open, candle.high, candle.low, candle.close].map(Number);
  return values.every((value) => Number.isFinite(value) && value > 0) &&
    values[1] >= Math.max(values[0], values[3], values[2]) &&
    values[2] <= Math.min(values[0], values[3], values[1]);
}

class CandleEngine {
  constructor(options = {}) {
    this.maxCandles = Math.max(20, Number(options.maxCandles) || 500);
    this.onCandle = typeof options.onCandle === "function" ? options.onCandle : null;
    this.onClose = typeof options.onClose === "function" ? options.onClose : null;
    this.store = new Map(); // symbol:timeframe -> sorted candle array
    this.listeners = new Set();
  }

  subscribe(fn) {
    if (typeof fn !== "function") return () => {};
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit(candle, isNew) {
    const snapshot = { ...candle };
    for (const listener of this.listeners) {
      try { listener(snapshot, isNew); } catch (_) {}
    }
    if (this.onCandle) {
      try { this.onCandle(snapshot, isNew); } catch (_) {}
    }
  }

  _list(symbol, timeframe) {
    const key = symbol + ":" + timeframe;
    if (!this.store.has(key)) this.store.set(key, []);
    return this.store.get(key);
  }

  addTick(rawTick = {}) {
    const symbol = normalizeSymbol(rawTick.symbol || rawTick.pair || "");
    const price = Number(rawTick.price ?? rawTick.close ?? rawTick.last);
    const timeMsRaw = Number(rawTick.time ?? rawTick.timestampMs ?? rawTick.timestamp ?? Date.now());
    const timeMs = timeMsRaw > 0 && timeMsRaw < 1e12 ? timeMsRaw * 1000 : timeMsRaw;
    const volumeRaw = Number(rawTick.volume);
    const volume = Number.isFinite(volumeRaw) && volumeRaw > 0 ? volumeRaw : 0;
    if (!symbol || !Number.isFinite(price) || price <= 0 || !Number.isFinite(timeMs) || timeMs <= 0) return null;

    const updated = {};
    for (const [timeframe, timeframeMs] of Object.entries(TIMEFRAMES)) {
      const bucketMs = bucketStart(timeMs, timeframeMs);
      const bucketSeconds = Math.floor(bucketMs / 1000);
      const list = this._list(symbol, timeframe);
      let index = list.findIndex((candle) => candle.time === bucketSeconds);
      let isNew = index < 0;
      let candle;

      if (isNew) {
        candle = makeCandle(symbol, timeframe, bucketMs, price, volume, Date.now());
        index = list.findIndex((item) => item.time > bucketSeconds);
        if (index < 0) list.push(candle);
        else list.splice(index, 0, candle);
        if (list.length > this.maxCandles) list.splice(0, list.length - this.maxCandles);
      } else {
        candle = list[index];
        candle.high = Math.max(candle.high, price);
        candle.low = Math.min(candle.low, price);
        // Close follows event time, not arrival order, so delayed ticks cannot roll it backward.
        if (timeMs >= Number(candle.lastEventTimeMs || 0)) {
          candle.close = price;
          candle.lastEventTimeMs = timeMs;
        }
        candle.volume += volume;
        candle.tickCount += 1;
        candle.updatedAt = Date.now();
      }

      // Only close older buckets when a later bucket is observed. Late ticks never
      // close the current candle or move the latest bucket backward.
      const newestIndex = list.length - 1;
      if (index === newestIndex && index > 0) {
        const previous = list[index - 1];
        if (!previous.isClosed) {
          previous.isClosed = true;
          if (this.onClose) {
            try { this.onClose({ ...previous }); } catch (_) {}
          }
        }
      }
      updated[timeframe] = { ...candle };
      this._emit(candle, isNew);
    }
    return updated;
  }

  seed(symbol, timeframe, candles = []) {
    const normalized = normalizeSymbol(symbol);
    const timeframeMs = TIMEFRAMES[timeframe];
    if (!normalized || !timeframeMs || !Array.isArray(candles)) return [];
    const byBucket = new Map();

    for (const source of candles) {
      const rawTime = Number(source && (source.time ?? source.timestamp));
      const timeMs = rawTime > 0 && rawTime < 1e12 ? rawTime * 1000 : rawTime;
      const candidate = {
        open: Number(source && source.open),
        high: Number(source && source.high),
        low: Number(source && source.low),
        close: Number(source && source.close)
      };
      if (!Number.isFinite(timeMs) || timeMs <= 0 || !validOHLC(candidate)) continue;
      const bucketMs = bucketStart(timeMs, timeframeMs);
      const bucketSeconds = Math.floor(bucketMs / 1000);
      byBucket.set(bucketSeconds, {
        symbol: normalized, timeframe, time: bucketSeconds,
        ...candidate,
        volume: Number.isFinite(Number(source.volume)) && Number(source.volume) > 0 ? Number(source.volume) : 0,
        tickCount: Number.isFinite(Number(source.tickCount)) ? Math.max(0, Number(source.tickCount)) : 0,
        isClosed: source.isClosed !== false,
        updatedAt: Date.now(),
        lastEventTimeMs: Number(source.lastEventTimeMs) || 0
      });
    }

    const merged = [...byBucket.values()].sort((a, b) => a.time - b.time).slice(-this.maxCandles);
    this.store.set(normalized + ":" + timeframe, merged);
    return this.getCandles(normalized, timeframe);
  }

  getCandles(symbol, timeframe, limit = 0) {
    const list = this._list(normalizeSymbol(symbol), timeframe);
    return (limit > 0 ? list.slice(-limit) : list).map((candle) => ({ ...candle }));
  }

  getLast(symbol, timeframe) {
    const list = this._list(normalizeSymbol(symbol), timeframe);
    return list.length ? { ...list[list.length - 1] } : null;
  }

  getAllLast(symbol) {
    const result = {};
    for (const timeframe of Object.keys(TIMEFRAMES)) result[timeframe] = this.getLast(symbol, timeframe);
    return result;
  }

  reset(symbol = "") {
    if (!symbol) {
      this.store.clear();
      return;
    }
    const normalized = normalizeSymbol(symbol);
    for (const timeframe of Object.keys(TIMEFRAMES)) this.store.delete(normalized + ":" + timeframe);
  }
}

class MultiTimeframeEngine extends CandleEngine {
  constructor(options = {}) {
    super(options);
  }

  seedAll(symbol, candlesByTimeframe = {}) {
    const result = {};
    for (const timeframe of Object.keys(TIMEFRAMES)) {
      if (Array.isArray(candlesByTimeframe[timeframe])) {
        result[timeframe] = this.seed(symbol, timeframe, candlesByTimeframe[timeframe]);
      }
    }
    return result;
  }

  snapshot(symbol, timeframe) {
    return this.getCandles(symbol, timeframe);
  }
}

const engine = new MultiTimeframeEngine();

if (typeof module !== "undefined" && module.exports) {
  module.exports = { MarketCandleEngine, aggregateCandles, CandleEngine, MultiTimeframeEngine, engine, TIMEFRAMES, bucketStart, normalizeSymbol };
}
