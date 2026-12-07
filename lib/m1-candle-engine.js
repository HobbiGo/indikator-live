(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.HanzM1Engine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function bucketTime(timestampMs, intervalSeconds = 60) {
    const ts = Number(timestampMs);
    const step = Number(intervalSeconds);
    if (!Number.isFinite(ts) || ts <= 0 || !Number.isFinite(step) || step < 1) return null;
    return Math.floor(Math.floor(ts / 1000) / step) * step;
  }

  function finalizeExpired(candles, providerNowMs, intervalSeconds = 60, finalizedThrough = null) {
    const source = Array.isArray(candles) ? candles : [];
    const currentBucket = bucketTime(providerNowMs, intervalSeconds);
    const last = source.length ? source[source.length - 1] : null;
    if (!last || currentBucket === null || currentBucket <= Number(last.time)) {
      return { finalizedThrough, newlyFinalized: false };
    }
    const nextFinalized = finalizedThrough === null
      ? Number(last.time)
      : Math.max(Number(finalizedThrough), Number(last.time));
    return { finalizedThrough: nextFinalized, newlyFinalized: nextFinalized !== finalizedThrough };
  }

  function applyTick(candles, tick, intervalSeconds = 60, maxCandles = 600, finalizedThrough = null) {
    const source = Array.isArray(candles) ? candles : [];
    const price = Number(tick && tick.price);
    const timestampMs = Number(tick && tick.timestampMs);
    const volume = Number(tick && tick.volume);
    const bucket = bucketTime(timestampMs, intervalSeconds);

    if (!Number.isFinite(price) || price <= 0 || bucket === null) {
      return { accepted: false, reason: "invalid", action: "none", candles: source, candle: null };
    }

    const last = source.length ? source[source.length - 1] : null;
    if (finalizedThrough !== null && bucket <= Number(finalizedThrough)) {
      return { accepted: false, reason: "closed", action: "none", candles: source, candle: null };
    }
    if (last && bucket < Number(last.time)) {
      return { accepted: false, reason: "stale", action: "none", candles: source, candle: null };
    }

    const next = source.slice();
    let candle;
    let action;

    if (!last) {
      candle = { time: bucket, open: price, high: price, low: price, close: price, volume: Number.isFinite(volume) && volume > 0 ? volume : 0 };
      next.push(candle);
      action = "first";
    } else if (bucket > Number(last.time)) {
      candle = { time: bucket, open: price, high: price, low: price, close: price, volume: Number.isFinite(volume) && volume > 0 ? volume : 0 };
      next.push(candle);
      action = "new";
    } else {
      candle = {
        time: last.time,
        open: last.open,
        high: Math.max(Number(last.high), price),
        low: Math.min(Number(last.low), price),
        close: price,
        volume: Number.isFinite(volume) && volume > 0
          ? (Number(last.volume) || 0) + volume
          : (Number(last.volume) || 0)
      };
      next[next.length - 1] = candle;
      action = "update";
    }

    while (next.length > maxCandles) next.shift();
    return { accepted: true, reason: null, action, candles: next, candle };
  }

  return { bucketTime, applyTick, finalizeExpired };
});
