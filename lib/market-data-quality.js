function normalizeTwelveDataCandles(values) {
  const rows = Array.isArray(values) ? values : [];
  const seen = new Set();
  let invalidRows = 0;
  let duplicateTimestamps = 0;
  const candles = [];

  for (const row of rows) {
    const rawDatetime = String(row && row.datetime || "").trim();
    const utcDatetime = /^\\d{4}-\\d{2}-\\d{2}[ T]\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?$/.test(rawDatetime)
      ? rawDatetime.replace(" ", "T") + "Z"
      : rawDatetime;
    const time = Math.floor(Date.parse(utcDatetime) / 1000);
    const open = Number(row && row.open);
    const high = Number(row && row.high);
    const low = Number(row && row.low);
    const close = Number(row && row.close);
    const volume = Number(row && row.volume);

    if (!Number.isFinite(time) || time <= 0 ||
        ![open, high, low, close].every(Number.isFinite) ||
        open <= 0 || high <= 0 || low <= 0 || close <= 0 ||
        high < Math.max(open, close, low) ||
        low > Math.min(open, close, high)) {
      invalidRows++;
      continue;
    }

    if (seen.has(time)) {
      duplicateTimestamps++;
      continue;
    }
    seen.add(time);
    candles.push({
      time, open, high, low, close,
      volume: Number.isFinite(volume) && volume > 0 ? volume : 0
    });
  }

  candles.sort((a, b) => a.time - b.time);
  return {
    candles: candles.slice(-600),
    invalidRows,
    duplicateTimestamps
  };
}

function inspectCandleSeries(candles, intervalSeconds, nowSeconds) {
  const list = Array.isArray(candles) ? candles : [];
  const gaps = [];
  for (let i = 1; i < list.length; i++) {
    const delta = list[i].time - list[i - 1].time;
    if (delta > intervalSeconds * 1.5) {
      gaps.push({
        from: list[i - 1].time,
        to: list[i].time,
        missingIntervals: Math.max(1, Math.floor(delta / intervalSeconds) - 1)
      });
    }
  }

  const latest = list[list.length - 1] || null;
  const latestCandleAgeSeconds = latest
    ? Math.max(0, nowSeconds - latest.time)
    : null;
  const latestCandleEnd = latest ? latest.time + intervalSeconds : null;

  return {
    checkedAt: new Date(nowSeconds * 1000).toISOString(),
    timestampSemantics: "Candle timestamp is the candle start time in UTC.",
    intervalSeconds,
    latestCandleTimestamp: latest ? latest.time : null,
    latestCandleTimestampISO: latest ? new Date(latest.time * 1000).toISOString() : null,
    latestCandleAgeSeconds,
    latestCandleIsForming: latest ? nowSeconds < latestCandleEnd : false,
    estimatedClosedCandleLagSeconds: latest ? Math.max(0, nowSeconds - latestCandleEnd) : null,
    candleCount: list.length,
    gapCount: gaps.length,
    gaps: gaps.slice(-20)
  };
}

module.exports = { normalizeTwelveDataCandles, inspectCandleSeries };
