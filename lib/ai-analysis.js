"use strict";

const MARKETS = new Set(["METAL", "CRYPTO", "US", "IDX"]);
const INTERVALS = new Set(["1m", "5m", "15m", "1h", "4h", "1d"]);

function finite(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function safeText(value, max = 80) {
  return String(value == null ? "" : value).replace(/[<>\u0000-\u001f]/g, "").slice(0, max);
}

function buildAnalysisSnapshot(input) {
  if (!input || typeof input !== "object") throw new Error("Snapshot input tidak valid.");
  const ctx = input.context || {};
  const marketType = safeText(ctx.marketType, 12).toUpperCase();
  const interval = safeText(ctx.interval, 8).toLowerCase();
  const symbol = safeText(ctx.symbol, 24).toUpperCase();

  if (!MARKETS.has(marketType)) throw new Error("Jenis market tidak didukung.");
  if (!INTERVALS.has(interval)) throw new Error("Timeframe tidak didukung.");
  if (!symbol) throw new Error("Simbol tidak tersedia.");

  const rawCandles = Array.isArray(input.candles) ? input.candles.slice(-80) : [];
  const candles = rawCandles.map((c) => ({
    time: finite(c && c.time),
    open: finite(c && c.open),
    high: finite(c && c.high),
    low: finite(c && c.low),
    close: finite(c && c.close),
    volume: finite(c && c.volume)
  })).filter((c) =>
    c.time !== null && c.open !== null && c.high !== null &&
    c.low !== null && c.close !== null &&
    c.high >= Math.max(c.open, c.close, c.low) &&
    c.low <= Math.min(c.open, c.close, c.high)
  );

  const macd = ctx.macd || {};
  const lastCandle = ctx.lastCandle || candles[candles.length - 1] || {};
  const indicators = {
    ema20: finite(ctx.ema20),
    ema50: finite(ctx.ema50),
    ema200: finite(ctx.ema200),
    rsi14: finite(ctx.rsi),
    macd: finite(macd.macd),
    macdSignal: finite(macd.signal),
    macdHistogram: finite(macd.histogram),
    atr14: finite(ctx.atr),
    adx14: finite(ctx.adx),
    plusDI: finite(ctx.plusDI),
    minusDI: finite(ctx.minusDI),
    volumeRatio: finite(ctx.volRatio),
    support: finite(ctx.support),
    resistance: finite(ctx.resistance)
  };

  const warnings = [];
  if (candles.length < 30) warnings.push("Histori candle yang dikirim kurang dari 30 bar.");
  if (candles.length && candles[candles.length - 1].time !== finite(lastCandle.time)) {
    warnings.push("Timestamp candle konteks berbeda dari candle terakhir dalam seri.");
  }
  if (Object.values(indicators).some((v) => v === null)) {
    warnings.push("Sebagian indikator belum tersedia atau belum valid.");
  }

  const quality = input.dataQuality && typeof input.dataQuality === "object"
    ? {
        integrityStatus: safeText(input.dataQuality.integrityStatus, 24) || "UNVERIFIED",
        freshnessStatus: safeText(input.dataQuality.freshnessStatus, 32) || "UNVERIFIED",
        latestCandleAgeSeconds: finite(input.dataQuality.latestCandleAgeSeconds),
        estimatedClosedCandleLagSeconds: finite(input.dataQuality.estimatedClosedCandleLagSeconds),
        gapCount: finite(input.dataQuality.gapCount),
        invalidRows: finite(input.dataQuality.invalidRows),
        duplicateTimestamps: finite(input.dataQuality.duplicateTimestamps),
        latestCandleIsForming: Boolean(input.dataQuality.latestCandleIsForming),
        streamActive: Boolean(input.dataQuality.streamActive)
      }
    : { integrityStatus: "UNVERIFIED", freshnessStatus: "UNVERIFIED" };

  if (quality.integrityStatus === "DEGRADED") warnings.push("Metadata kualitas data menyatakan DEGRADED.");
  if (quality.freshnessStatus.includes("UNVERIFIED")) warnings.push("Kesegaran snapshot belum diverifikasi provider.");

  return {
    schemaVersion: "1.0",
    snapshotId: safeText(input.snapshotId, 80) || [marketType, symbol, interval, Date.now()].join(":"),
    capturedAt: new Date().toISOString(),
    market: { type: marketType, symbol, timeframe: interval },
    source: {
      label: safeText(input.sourceLabel, 100) || "Market data snapshot",
      candleProvider: "Twelve Data",
      quoteStreamProvider: marketType === "US" ? "Finnhub (jika tick aktif)" : "Not confirmed for this market"
    },
    currentPrice: finite(ctx.currentPrice),
    lastCandle: {
      time: finite(lastCandle.time),
      open: finite(lastCandle.open),
      high: finite(lastCandle.high),
      low: finite(lastCandle.low),
      close: finite(lastCandle.close),
      volume: finite(lastCandle.volume)
    },
    indicators,
    dataQuality: quality,
    candleCount: candles.length,
    candles,
    warnings
  };
}

function aggregateProviderResults(providerResults) {
  const results = Array.isArray(providerResults) ? providerResults : [];
  const completed = results.filter((item) => item && item.status === "completed" && item.analysis);
  const configuredCount = results.filter((item) => item && !["not_configured", "awaiting_provider"].includes(item.status)).length;
  let agreement = "NOT_ENOUGH_PROVIDERS";
  if (completed.length >= 2) {
    const labels = completed.map((item) => item.analysis.marketCondition || "unclear");
    agreement = labels.every((label) => label === labels[0]) ? "ALIGNED" : "DIVERGENT";
  }
  return {
    status: completed.length === 3 ? "COMPLETE" : completed.length ? "PARTIAL" : "UNAVAILABLE",
    completedCount: completed.length,
    expectedCount: 3,
    configuredCount,
    agreement,
    note: completed.length < 2
      ? "Belum ada perbandingan lintas-AI; jangan menyebut hasil ini sebagai konsensus."
      : agreement === "ALIGNED"
        ? "Provider yang berhasil memberi klasifikasi kondisi yang selaras; ini bukan kepastian."
        : "Hasil provider berbeda dan perlu ditampilkan sebagai perbedaan, bukan dipaksa sepakat."
  };
}

module.exports = { buildAnalysisSnapshot, aggregateProviderResults };
