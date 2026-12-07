(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.HanzMultiTimeframeEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const TIMEFRAMES = Object.freeze({
    "1m": 60,
    "5m": 300,
    "10m": 600,
    "15m": 900,
    "30m": 1800,
    "1h": 3600,
    "1d": 86400
  });

  function bucketTime(timestampMs, intervalSeconds) {
    const ts = Number(timestampMs);
    const step = Number(intervalSeconds);
    if (!Number.isFinite(ts) || ts <= 0 || !Number.isFinite(step) || step < 1) return null;
    return Math.floor(Math.floor(ts / 1000) / step) * step;
  }

  function validCandle(c) {
    if (!c || !Number.isFinite(Number(c.time)) || Number(c.time) <= 0) return false;
    const o = Number(c.open), h = Number(c.high), l = Number(c.low), close = Number(c.close);
    return [o, h, l, close].every(Number.isFinite) && o > 0 && h > 0 && l > 0 && close > 0 &&
      h >= Math.max(o, close, l) && l <= Math.min(o, close, h);
  }

  function normalizeCandle(c) {
    return {
      time: Math.floor(Number(c.time)),
      open: Number(c.open),
      high: Number(c.high),
      low: Number(c.low),
      close: Number(c.close),
      volume: Number.isFinite(Number(c.volume)) && Number(c.volume) > 0 ? Number(c.volume) : 0
    };
  }

  function create(options = {}) {
    const maxCandles = Number.isInteger(options.maxCandles) && options.maxCandles > 1 ? options.maxCandles : 1200;
    const states = Object.create(null);
    for (const name of Object.keys(TIMEFRAMES)) {
      states[name] = { seconds: TIMEFRAMES[name], candles: [], finalizedThrough: null };
    }
    let lastTimestampMs = 0;
    let lastSignature = "";

    function seed(timeframe, candles) {
      const state = states[timeframe];
      if (!state || !Array.isArray(candles)) return false;
      const normalized = candles.filter(validCandle).map(normalizeCandle)
        .sort((a, b) => a.time - b.time);
      const unique = [];
      for (const candle of normalized) {
        if (unique.length && unique[unique.length - 1].time === candle.time) unique[unique.length - 1] = candle;
        else unique.push(candle);
      }
      state.candles = unique.slice(-maxCandles);
      state.finalizedThrough = state.candles.length > 1
        ? state.candles[state.candles.length - 2].time
        : null;
      return true;
    }

    function ingest(tick) {
      const price = Number(tick && tick.price);
      const timestampMs = Number(tick && tick.timestampMs);
      const volume = Number(tick && tick.volume);
      if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(timestampMs) || timestampMs <= 0) {
        return { accepted: false, reason: "invalid", updates: {} };
      }
      if (timestampMs < lastTimestampMs) {
        return { accepted: false, reason: "out_of_order", updates: {} };
      }
      const signature = [timestampMs, price, Number(tick && tick.bid) || "", Number(tick && tick.ask) || ""].join("|");
      if (signature === lastSignature) return { accepted: false, reason: "duplicate", updates: {} };

      const updates = {};
      for (const [name, state] of Object.entries(states)) {
        const bucket = bucketTime(timestampMs, state.seconds);
        if (bucket === null) continue;
        const last = state.candles[state.candles.length - 1] || null;
        if (state.finalizedThrough !== null && bucket <= state.finalizedThrough) continue;
        if (last && bucket < last.time) continue;

        let candle;
        let action;
        if (!last || bucket > last.time) {
          if (last) state.finalizedThrough = last.time;
          candle = { time: bucket, open: price, high: price, low: price, close: price, volume: Number.isFinite(volume) && volume > 0 ? volume : 0 };
          state.candles.push(candle);
          action = last ? "new" : "first";
        } else {
          candle = {
            time: last.time,
            open: last.open,
            high: Math.max(last.high, price),
            low: Math.min(last.low, price),
            close: price,
            volume: Number.isFinite(volume) && volume > 0 ? last.volume + volume : last.volume
          };
          state.candles[state.candles.length - 1] = candle;
          action = "update";
        }
        while (state.candles.length > maxCandles) state.candles.shift();
        updates[name] = { action, candle: { ...candle } };
      }

      lastTimestampMs = Math.max(lastTimestampMs, timestampMs);
      lastSignature = signature;
      return { accepted: true, reason: null, timestampMs, updates };
    }

    function get(timeframe) {
      const state = states[timeframe];
      return state ? state.candles.map(c => ({ ...c })) : [];
    }

    function snapshot() {
      const result = {};
      for (const name of Object.keys(states)) result[name] = get(name);
      return { lastTimestampMs, timeframes: result };
    }

    return { seed, ingest, get, snapshot, timeframes: Object.keys(TIMEFRAMES) };
  }

  return { TIMEFRAMES, bucketTime, create };
});
