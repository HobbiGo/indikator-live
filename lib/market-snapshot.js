"use strict";

const INTERVAL_SECONDS = { "1m": 60, "5m": 300, "15m": 900, "1h": 3600, "4h": 14400, "1d": 86400 };

function buildMarketSnapshot(input = {}) {
  const market = String(input.market || "").toUpperCase();
  const symbol = String(input.symbol || "").trim().toUpperCase();
  const interval = String(input.interval || "").toLowerCase();
  const intervalSeconds = INTERVAL_SECONDS[interval];
  const candles = Array.isArray(input.candles) ? input.candles : [];
  const quality = input.quality && typeof input.quality === "object" ? input.quality : {};
  const fetchedAt = input.fetchedAt || new Date().toISOString();

  if (!market || !symbol || !intervalSeconds) {
    throw new Error("Snapshot membutuhkan market, symbol, dan interval yang valid.");
  }
  if (!candles.length) throw new Error("Snapshot tidak dapat dibuat tanpa candle OHLC.");

  let previousTime = 0;
  for (const candle of candles) {
    const values = [candle.time, candle.open, candle.high, candle.low, candle.close];
    if (!values.every(Number.isFinite) || candle.time <= previousTime ||
        candle.open <= 0 || candle.high <= 0 || candle.low <= 0 || candle.close <= 0 ||
        candle.high < Math.max(candle.open, candle.close, candle.low) ||
        candle.low > Math.min(candle.open, candle.close, candle.high)) {
      throw new Error("Snapshot ditolak: candle tidak valid atau urutan timestamp tidak meningkat.");
    }
    previousTime = candle.time;
  }

  const latest = candles[candles.length - 1];
  const checkedAtMs = Date.parse(fetchedAt);
  if (!Number.isFinite(checkedAtMs)) throw new Error("Timestamp fetchedAt tidak valid.");
  const nowSeconds = Math.floor(checkedAtMs / 1000);
  const latestEnd = latest.time + intervalSeconds;
  const candleAgeSeconds = Math.max(0, nowSeconds - latest.time);
  const closedCandleLagSeconds = Math.max(0, nowSeconds - latestEnd);
  const integrityOk = Number(quality.invalidRows || 0) === 0 &&
    Number(quality.duplicateTimestamps || 0) === 0;
  const freshSnapshot = candleAgeSeconds <= intervalSeconds * 3;
  const analysisReady = candles.length >= 200 && integrityOk;

  return {
    schemaVersion: 1,
    snapshotId: [market, symbol, interval, latest.time].join(":"),
    market,
    symbol,
    provider: String(input.provider || "unknown"),
    providerType: String(input.providerType || "unknown"),
    interval,
    intervalSeconds,
    fetchedAt: new Date(checkedAtMs).toISOString(),
    timestampSemantics: "Candle timestamps represent UTC candle start times.",
    currentPrice: latest.close,
    currentCandleTime: latest.time,
    candleCount: candles.length,
    candles,
    quality: {
      invalidRows: Number(quality.invalidRows || 0),
      duplicateTimestamps: Number(quality.duplicateTimestamps || 0),
      gapCount: Number(quality.gapCount || 0),
      latestCandleAgeSeconds: candleAgeSeconds,
      estimatedClosedCandleLagSeconds: closedCandleLagSeconds,
      integrityStatus: integrityOk ? "VERIFIED" : "DEGRADED",
      freshnessStatus: freshSnapshot ? "RECENT_REST_SNAPSHOT" : "DELAYED",
      streamActive: false
    },
    status: !integrityOk ? "INVALID" : freshSnapshot ? "SNAPSHOT" : "DELAYED",
    analysisReady,
    liveVerified: false
  };
}

module.exports = { buildMarketSnapshot, INTERVAL_SECONDS };
