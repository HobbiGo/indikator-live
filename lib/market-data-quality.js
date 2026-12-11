function parseTwelveDataTime(rawDatetime) {
  const s = String(rawDatetime || "").trim();
  if (!s) return NaN;

  // Timestamp dengan zona waktu eksplisit dipertahankan apa adanya.
  if (/[Zz]$/.test(s) || /[+-]\d{2}:?\d{2}$/.test(s)) {
    const parsed = Date.parse(s);
    return Number.isFinite(parsed) ? Math.floor(parsed / 1000) : NaN;
  }

  // Endpoint history meminta timezone=UTC. Timestamp tanpa offset dianggap UTC.
  const normalized = s.replace(" ", "T");
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(normalized)) {
    const parsed = Date.parse(normalized + "Z");
    return Number.isFinite(parsed) ? Math.floor(parsed / 1000) : NaN;
  }

  const parsed = Date.parse(s);
  return Number.isFinite(parsed) ? Math.floor(parsed / 1000) : NaN;
}

function normalizeTwelveDataCandles(values, options = {}) {
  const rows = Array.isArray(values) ? values : [];
  const configuredNow = Number(options.nowSeconds);
  const nowSeconds = Number.isFinite(configuredNow) && configuredNow > 0
    ? configuredNow
    : Math.floor(Date.now() / 1000);
  const configuredFuture = Number(options.maxFutureSeconds);
  const maxFutureSeconds = Number.isFinite(configuredFuture) && configuredFuture >= 0
    ? configuredFuture
    : 120;
  const configuredKeep = Number(options.maxKeep);
  const maxKeep = Number.isFinite(configuredKeep) && configuredKeep > 0
    ? Math.floor(configuredKeep)
    : 600;

  const byTime = new Map();
  let invalidRows = 0;
  let duplicateTimestamps = 0;
  let futureRows = 0;

  for (const row of rows) {
    const time = parseTwelveDataTime(row && row.datetime);
    const open = Number(row && row.open);
    const high = Number(row && row.high);
    const low = Number(row && row.low);
    const close = Number(row && row.close);
    const volume = Number(row && row.volume);

    if (
      !Number.isFinite(time) || time <= 0 ||
      ![open, high, low, close].every(Number.isFinite) ||
      open <= 0 || high <= 0 || low <= 0 || close <= 0 ||
      high < Math.max(open, close, low) ||
      low > Math.min(open, close, high)
    ) {
      invalidRows++;
      continue;
    }

    // Toleransi kecil untuk perbedaan clock provider; nilai 0 tetap valid.
    if (time > nowSeconds + maxFutureSeconds) {
      futureRows++;
      continue;
    }

    // Data terakhir untuk timestamp yang sama dianggap versi paling baru.
    if (byTime.has(time)) duplicateTimestamps++;
    byTime.set(time, {
      time, open, high, low, close,
      volume: Number.isFinite(volume) && volume > 0 ? volume : 0
    });
  }

  const candles = [...byTime.values()].sort((a, b) => a.time - b.time);

  return {
    candles: candles.slice(-maxKeep),
    invalidRows,
    duplicateTimestamps,
    futureRows,
    droppedFutureRows: futureRows
  };
}

function inspectCandleSeries(candles, intervalSeconds, nowSeconds) {
  const list = Array.isArray(candles) ? candles : [];
  const interval = Number(intervalSeconds);
  const checkedAtSeconds = Number.isFinite(Number(nowSeconds))
    ? Number(nowSeconds)
    : Math.floor(Date.now() / 1000);
  const safeInterval = Number.isFinite(interval) && interval > 0 ? interval : 60;
  const gaps = [];

  for (let i = 1; i < list.length; i++) {
    const delta = list[i].time - list[i - 1].time;
    if (delta > safeInterval * 1.5) {
      gaps.push({
        from: list[i - 1].time,
        to: list[i].time,
        missingIntervals: Math.max(1, Math.floor(delta / safeInterval) - 1)
      });
    }
  }

  const latest = list[list.length - 1] || null;
  const latestCandleEnd = latest ? latest.time + safeInterval : null;
  const closedLag = latest && checkedAtSeconds >= latestCandleEnd
    ? Math.max(0, checkedAtSeconds - latestCandleEnd)
    : 0;

  return {
    checkedAt: new Date(checkedAtSeconds * 1000).toISOString(),
    timestampSemantics: "Candle timestamp is the candle start time in UTC.",
    intervalSeconds: safeInterval,
    latestCandleTimestamp: latest ? latest.time : null,
    latestCandleTimestampISO: latest ? new Date(latest.time * 1000).toISOString() : null,
    latestCandleAgeSeconds: latest ? Math.max(0, checkedAtSeconds - latest.time) : null,
    latestCandleIsForming: latest ? checkedAtSeconds < latestCandleEnd : false,
    estimatedClosedCandleLagSeconds: latest ? Math.max(0, checkedAtSeconds - latestCandleEnd) : null,
    closedCandleLagSeconds: closedLag,
    isStale: Boolean(latest && closedLag > safeInterval * 1.5),
    candleCount: list.length,
    gapCount: gaps.length,
    gaps: gaps.slice(-20)
  };
}

module.exports = {
  parseTwelveDataTime,
  normalizeTwelveDataCandles,
  inspectCandleSeries
};
