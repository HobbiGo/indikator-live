function ema(values, period) {
  if (!Array.isArray(values) || values.length < period) return null;
  const k = 2 / (period + 1);
  let value = values.slice(0, period).reduce((sum, n) => sum + n, 0) / period;
  for (let i = period; i < values.length; i++) value = values[i] * k + value * (1 - k);
  return value;
}

function analyzeCandles(candles) {
  const rows = Array.isArray(candles) ? candles.filter(c =>
    c && [c.time, c.open, c.high, c.low, c.close].every(Number.isFinite) &&
    c.open > 0 && c.high >= Math.max(c.open, c.close, c.low) &&
    c.low <= Math.min(c.open, c.close, c.high)
  ) : [];
  if (rows.length < 20) return { ready: false, message: "Perlu minimal 20 candle valid untuk observasi." };

  const closes = rows.map(c => c.close);
  const e20 = ema(closes, 20);
  const e50 = ema(closes, 50);
  const last = rows[rows.length - 1];
  const prev = rows[rows.length - 2];
  const spreadPct = e50 ? ((e20 - e50) / e50) * 100 : null;
  let trend = "Data EMA 50 belum cukup";
  if (e50 !== null) {
    trend = Math.abs(spreadPct) < 0.05 ? "EMA berdekatan" : spreadPct > 0 ? "EMA 20 di atas EMA 50" : "EMA 20 di bawah EMA 50";
  }

  const lookback = rows[Math.max(0, rows.length - 6)];
  const momentumPct = lookback.close ? ((last.close - lookback.close) / lookback.close) * 100 : 0;
  const momentum = Math.abs(momentumPct) < 0.03 ? "Perubahan kecil pada 5 interval terakhir" :
    momentumPct > 0 ? "Perubahan historis positif pada 5 interval terakhir" :
      "Perubahan historis negatif pada 5 interval terakhir";

  const ranges = [];
  for (let i = 1; i < rows.length; i++) {
    const p = rows[i - 1].close, c = rows[i];
    ranges.push(Math.max(c.high - c.low, Math.abs(c.high - p), Math.abs(c.low - p)));
  }
  const recentAtr = ranges.slice(-14).length === 14
    ? ranges.slice(-14).reduce((a, b) => a + b, 0) / 14 : null;
  const atrPct = recentAtr === null ? null : recentAtr / last.close * 100;
  const volatility = atrPct === null ? "Data ATR belum cukup" :
    atrPct < 0.15 ? "Rentang relatif rendah pada sampel ini" :
      atrPct < 0.6 ? "Rentang relatif sedang pada sampel ini" :
        "Rentang relatif tinggi pada sampel ini";

  const body = Math.abs(last.close - last.open);
  const fullRange = last.high - last.low;
  let pattern = "Tidak ada pola sederhana yang menonjol";
  if (fullRange > 0 && body / fullRange <= 0.1) pattern = "Doji-like: badan candle kecil dibanding rentangnya";
  else if (last.high <= prev.high && last.low >= prev.low) pattern = "Inside bar: rentang candle berada di dalam candle sebelumnya";
  else if (last.close > last.open && prev.close < prev.open && last.open <= prev.close && last.close >= prev.open) pattern = "Bullish engulfing-like: badan candle terakhir menutupi badan sebelumnya";
  else if (last.close < last.open && prev.close > prev.open && last.open >= prev.close && last.close <= prev.open) pattern = "Bearish engulfing-like: badan candle terakhir menutupi badan sebelumnya";

  // Count historical candle-pattern examples across the sample; these are not live triggers.
  const sample = rows.slice(-50);
  let bullishPatternSamples = 0;
  let bearishPatternSamples = 0;
  for (let i = 1; i < sample.length; i++) {
    const current = sample[i], previous = sample[i - 1];
    const bullishEngulfing = current.close > current.open && previous.close < previous.open &&
      current.open <= previous.close && current.close >= previous.open;
    const bearishEngulfing = current.close < current.open && previous.close > previous.open &&
      current.open >= previous.close && current.close <= previous.open;
    if (bullishEngulfing) bullishPatternSamples++;
    if (bearishEngulfing) bearishPatternSamples++;
  }
  const up = sample.filter(c => c.close > c.open).length;
  const down = sample.filter(c => c.close < c.open).length;
  const flat = sample.length - up - down;
  const high = Math.max(...sample.map(c => c.high));
  const low = Math.min(...sample.map(c => c.low));
  let condition = "Pergerakan relatif mendatar pada sampel";
  if (e50 !== null && Math.abs(spreadPct) >= 0.15) condition = "Struktur rata-rata bergerak lebih terpisah";
  else if (atrPct !== null && atrPct >= 0.6) condition = "Rentang pergerakan relatif lebar pada sampel";

  const observations = [
    trend,
    momentum,
    volatility,
    pattern,
    `Dalam ${sample.length} candle terakhir: ${up} candle naik, ${down} candle turun, dan ${flat} candle relatif datar.`
  ];

  return {
    ready: true, trend, momentum, momentumPct, volatility, atrPct, pattern, condition,
    historicalPatternSamples: {
      bullish: bullishPatternSamples,
      bearish: bearishPatternSamples,
      sampleCount: sample.length
    },
    observations,
    stats: { count: sample.length, up, down, flat, high, low }
  };
}

if (typeof module !== "undefined" && module.exports) module.exports = { analyzeCandles };
if (typeof window !== "undefined") window.MarketEducation = { analyzeCandles };
