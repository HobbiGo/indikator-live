/**
 * Trading Analyzer PRO engine foundation.
 * Isolated module: not wired into the existing dashboard until separately reviewed.
 * CommonJS / Node.js. No demo data, synthetic candles, provider credentials, or trade execution.
 */
const crypto = require("node:crypto");

const STATUS = Object.freeze({
  LIVE: "LIVE", STALE: "STALE", PARTIAL: "PARTIAL",
  MISSING: "MISSING", DEGRADED: "DEGRADED", UNVERIFIED: "UNVERIFIED"
});

const TIMEFRAMES = Object.freeze({
  "1m": 60, "5m": 300, "15m": 900, "1h": 3600,
  "4h": 14400, "1d": 86400
});

function asDecimalString(value, field) {
  const text = String(value);
  if (!/^-?\d+(\.\d+)?$/.test(text)) throw new Error("Invalid decimal: " + field);
  return text;
}

function parseProviderTime(value) {
  const n = Number(value);
  if (Number.isFinite(n) && n > 0) return n > 1e12 ? Math.floor(n / 1000) : Math.floor(n);
  const parsed = Date.parse(String(value));
  if (!Number.isFinite(parsed)) throw new Error("Invalid provider timestamp");
  return Math.floor(parsed / 1000);
}

function normalizeCandle(raw, meta) {
  if (!raw || typeof raw !== "object") throw new Error("Candle must be an object");
  const time = parseProviderTime(raw.time ?? raw.datetime ?? raw.timestamp ?? raw.t);
  return {
    time,
    open: asDecimalString(raw.open ?? raw.o, "open"),
    high: asDecimalString(raw.high ?? raw.h, "high"),
    low: asDecimalString(raw.low ?? raw.l, "low"),
    close: asDecimalString(raw.close ?? raw.c, "close"),
    volume: asDecimalString(raw.volume ?? raw.v ?? "0", "volume"),
    isClosed: raw.isClosed === true || raw.is_closed === true || raw.x === true,
    isForming: !(raw.isClosed === true || raw.is_closed === true || raw.x === true),
    provider: String(meta.provider || raw.provider || "unknown"),
    providerTimestamp: (raw.providerTimestamp ?? raw.provider_timestamp ?? meta.providerTimestamp) != null ? parseProviderTime(raw.providerTimestamp ?? raw.provider_timestamp ?? meta.providerTimestamp) : null,
    ingestedAt: Number(meta.ingestedAt || Date.now())
  };
}

function validateCandle(c, timeframeSeconds) {
  const errors = [];
  const o = Number(c.open), h = Number(c.high), l = Number(c.low), close = Number(c.close), v = Number(c.volume);
  if (![o, h, l, close, v].every(Number.isFinite)) errors.push("NON_NUMERIC_OHLCV");
  if (o <= 0 || h <= 0 || l <= 0 || close <= 0) errors.push("NON_POSITIVE_PRICE");
  if (v < 0) errors.push("NEGATIVE_VOLUME");
  if (h < Math.max(o, close)) errors.push("HIGH_BELOW_OPEN_OR_CLOSE");
  if (l > Math.min(o, close)) errors.push("LOW_ABOVE_OPEN_OR_CLOSE");
  if (h < l) errors.push("HIGH_BELOW_LOW");
  if (!Number.isInteger(c.time) || c.time % timeframeSeconds !== 0) errors.push("MISALIGNED_TIMESTAMP");
  return { valid: errors.length === 0, errors };
}

function detectGaps(candles, timeframeSeconds) {
  const gaps = [];
  for (let i = 1; i < candles.length; i++) {
    const diff = candles[i].time - candles[i - 1].time;
    if (diff > timeframeSeconds) {
      gaps.push({
        from: candles[i - 1].time, to: candles[i].time,
        missingCount: Math.max(1, Math.round(diff / timeframeSeconds) - 1)
      });
    }
  }
  return gaps;
}

function mergeCandles(existing, incoming, timeframeSeconds) {
  const byTime = new Map(existing.map(c => [c.time, c]));
  const update = incoming.slice().sort((a, b) => a.time - b.time);
  for (const candle of update) {
    const check = validateCandle(candle, timeframeSeconds);
    if (!check.valid) throw new Error("Rejected candle " + candle.time + ": " + check.errors.join(","));
    const previous = byTime.get(candle.time);
    if (previous && previous.isClosed && !candle.isClosed) continue;
    byTime.set(candle.time, candle);
  }
  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

function calculateEma(values, period) {
  if (values.length < period) return null;
  const k = 2 / (period + 1);
  let ema = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < values.length; i++) ema = values[i] * k + ema * (1 - k);
  return ema;
}

function calculateRsi(values, period = 14) {
  if (values.length <= period) return null;
  let gains = 0, losses = 0;
  for (let i = 1; i <= period; i++) {
    const d = values[i] - values[i - 1];
    if (d > 0) gains += d; else losses -= d;
  }
  let avgGain = gains / period, avgLoss = losses / period;
  for (let i = period + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(0, d)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(0, -d)) / period;
  }
  if (avgLoss === 0) return 100;
  return 100 - 100 / (1 + avgGain / avgLoss);
}

function buildMarketIntelligence(candles) {
  const closed = candles.filter(c => c.isClosed);
  const closes = closed.map(c => Number(c.close));
  if (closes.length < 50) {
    return { status: "INSUFFICIENT_DATA", closedCandleCount: closes.length, usable: false };
  }
  const last = closes[closes.length - 1];
  const ema20 = calculateEma(closes, 20), ema50 = calculateEma(closes, 50);
  const rsi14 = calculateRsi(closes, 14);
  const recent = closed.slice(-20);
  const high20 = Math.max(...recent.map(c => Number(c.high)));
  const low20 = Math.min(...recent.map(c => Number(c.low)));
  const mean = closes.slice(-20).reduce((a, b) => a + b, 0) / 20;
  const variance = closes.slice(-20).reduce((a, b) => a + (b - mean) ** 2, 0) / 20;
  const volatilityPct = mean ? Math.sqrt(variance) / mean * 100 : null;
  const trend = last > ema20 && ema20 > ema50 ? "UPTREND"
    : last < ema20 && ema20 < ema50 ? "DOWNTREND" : "MIXED";
  const momentum = rsi14 >= 60 ? "POSITIVE" : rsi14 <= 40 ? "NEGATIVE" : "NEUTRAL";
  const structure = last > high20 ? "BREAKOUT_ABOVE_20" : last < low20 ? "BREAKDOWN_BELOW_20" : "WITHIN_20_CANDLE_RANGE";
  return {
    status: "READY", usable: true, closedCandleCount: closes.length,
    lastClosedPrice: String(last), ema20, ema50, rsi14,
    trend, momentum, volatilityPct, structure,
    supportReference: low20, resistanceReference: high20,
    formingCandleExcluded: true,
    interpretation: "Descriptive market context only; not a trade instruction."
  };
}

function buildSnapshot(input) {
  const timeframeSeconds = TIMEFRAMES[input.timeframe];
  if (!timeframeSeconds) throw new Error("Unsupported timeframe");
  const receivedAt = Number(input.ingestedAt || Date.now());
  const normalized = input.candles.map(c => normalizeCandle(c, {
    provider: input.provider, ingestedAt: receivedAt
  })).sort((a, b) => a.time - b.time);

  const accepted = [], rejected = [];
  const seen = new Map();
  for (const candle of normalized) {
    const validation = validateCandle(candle, timeframeSeconds);
    if (!validation.valid) rejected.push({ time: candle.time, reasons: validation.errors });
    else if (seen.has(candle.time)) {
      const prior = seen.get(candle.time);
      if (["open", "high", "low", "close", "volume"].some(k => prior[k] !== candle[k])) {
        rejected.push({ time: candle.time, reasons: ["CONFLICTING_DUPLICATE"] });
      }
    } else {
      seen.set(candle.time, candle);
      accepted.push(candle);
    }
  }
  const gaps = detectGaps(accepted, timeframeSeconds);
  const closed = accepted.filter(c => c.isClosed);
  const latest = accepted[accepted.length - 1] || null;
  const sourceUpdatedAt = input.sourceUpdatedAt ? Number(input.sourceUpdatedAt) : null;
  const ageMs = sourceUpdatedAt ? Math.max(0, receivedAt - sourceUpdatedAt) : Infinity;
  const staleAfterMs = timeframeSeconds * 2000 + 5000;
  let status = !accepted.length ? STATUS.MISSING
    : rejected.length || gaps.length ? STATUS.PARTIAL
    : ageMs > staleAfterMs ? STATUS.STALE
    : input.streamVerified === true && sourceUpdatedAt && ageMs <= staleAfterMs ? STATUS.LIVE\n    : sourceUpdatedAt && ageMs > staleAfterMs ? STATUS.STALE : STATUS.UNVERIFIED;

  const hashInput = [
    input.symbol, input.timeframe,
    ...accepted.slice(-200).map(c => [c.time, c.open, c.high, c.low, c.close, c.volume, c.isClosed ? "CLOSED" : "FORMING"].join(","))
  ].join("|");
  const snapshotHash = crypto.createHash("sha256").update(hashInput).digest("hex");
  const intelligence = buildMarketIntelligence(accepted);
  const snapshot = {
    snapshotId: "snap_" + crypto.randomUUID(),
    symbol: String(input.symbol), timeframe: input.timeframe,
    provider: String(input.provider || "unknown"),
    providerTimestampUtc: latest && latest.providerTimestamp ? new Date(latest.providerTimestamp * 1000).toISOString() : null,
    snapshotTimeUtc: new Date(receivedAt).toISOString(),
    status, latencyMs: latest && latest.providerTimestamp ? Math.max(0, receivedAt - latest.providerTimestamp * 1000) : null,
    candleCount: accepted.length, closedCandleCount: closed.length,
    rejectedCount: rejected.length, gaps, rejected, candles: accepted,
    dataQualityScore: Math.max(0, Math.min(1, 1 - Math.min(0.3, gaps.reduce((n, g) => n + g.missingCount, 0) / Math.max(1, accepted.length + gaps.reduce((n, g) => n + g.missingCount, 0)) * 0.3) - Math.min(0.25, rejected.length / Math.max(1, normalized.length) * 0.25))),
    snapshotHash, intelligence,
    aiContext: {
      ready: intelligence.usable && status === STATUS.LIVE,
      sourceSnapshotId: null,
      instruction: "Interpret only this validated context; do not invent missing market data."
    }
  };
  snapshot.aiContext.sourceSnapshotId = snapshot.snapshotId;
  return snapshot;
}

function buildAcceptanceReport(snapshot, exchangeLastClosed) {
  const dashboard = snapshot.candles.filter(c => c.isClosed).slice(-1)[0] || null;
  const fields = ["time", "open", "high", "low", "close", "volume"];
  const comparisons = {};
  for (const field of fields) {
    comparisons[field] = Boolean(dashboard && exchangeLastClosed &&
      String(dashboard[field]) === String(exchangeLastClosed[field]));
  }
  return {
    snapshotHashPresent: /^[a-f0-9]{64}$/.test(snapshot.snapshotHash),
    noRejectedCandles: snapshot.rejectedCount === 0,
    noGaps: snapshot.gaps.length === 0,
    lastClosedCandleMatchesExchange: fields.every(k => comparisons[k]),
    comparisons,
    formingCandleExcludedFromIntelligence: snapshot.intelligence.formingCandleExcluded === true,
    status: snapshot.status,
    passed: snapshot.status === STATUS.LIVE &&
      snapshot.rejectedCount === 0 && snapshot.gaps.length === 0 &&
      fields.every(k => comparisons[k])
  };
}

module.exports = {
  STATUS, TIMEFRAMES, normalizeCandle, validateCandle, detectGaps,
  mergeCandles, buildSnapshot, buildMarketIntelligence, buildAcceptanceReport
};
