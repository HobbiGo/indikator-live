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
if (typeof window !== "undefined") window.MarketEducation = { analyzeCandles, analyzeIndicatorCodes };


function emaSeries(values, period) {
  if (values.length < period) return [];
  const k = 2 / (period + 1);
  let value = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  const out = Array(period - 1).fill(null);
  out.push(value);
  for (let i = period; i < values.length; i++) {
    value = values[i] * k + value * (1 - k);
    out.push(value);
  }
  return out;
}
function rsiValue(values, period = 14) {
  if (values.length <= period) return null;
  let gain = 0, loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = values[i] - values[i - 1];
    if (d > 0) gain += d; else loss -= d;
  }
  gain /= period; loss /= period;
  for (let i = period + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
  }
  if (loss === 0) return gain === 0 ? 50 : 100;
  return 100 - 100 / (1 + gain / loss);
}
function macdValues(values) {
  if (values.length < 35) return null;
  const fast = emaSeries(values, 12), slow = emaSeries(values, 26);
  const line = values.map((_, i) => fast[i] === null || slow[i] === null ? null : fast[i] - slow[i]);
  const valid = line.filter(Number.isFinite), signal = emaSeries(valid, 9);
  if (!signal.length) return null;
  return { macd: valid[valid.length - 1], signal: signal[signal.length - 1],
    histogram: valid[valid.length - 1] - signal[signal.length - 1] };
}
function adxValues(rows, period = 14) {
  if (rows.length < period * 2 + 1) return null;
  const tr = [], plus = [], minus = [];
  for (let i = 1; i < rows.length; i++) {
    const p = rows[i - 1], c = rows[i];
    tr.push(Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close)));
    const up = c.high - p.high, down = p.low - c.low;
    plus.push(up > down && up > 0 ? up : 0);
    minus.push(down > up && down > 0 ? down : 0);
  }
  const dx = [];
  for (let i = period - 1; i < tr.length; i++) {
    const start = i - period + 1;
    const trSum = tr.slice(start, i + 1).reduce((a, b) => a + b, 0);
    if (!trSum) continue;
    const pdi = 100 * plus.slice(start, i + 1).reduce((a, b) => a + b, 0) / trSum;
    const mdi = 100 * minus.slice(start, i + 1).reduce((a, b) => a + b, 0) / trSum;
    dx.push(pdi + mdi ? 100 * Math.abs(pdi - mdi) / (pdi + mdi) : 0);
  }
  if (dx.length < period) return null;
  return { adx: dx.slice(-period).reduce((a, b) => a + b, 0) / period };
}
function analyzeIndicatorCodes(rows, dataQuality) {
  const closes = rows.map(c => c.close), last = rows[rows.length - 1];
  const e20 = ema(closes, 20), e50 = ema(closes, 50), e200 = ema(closes, 200);
  const rsi = rsiValue(closes), macd = macdValues(closes), adx = adxValues(rows);
  const sample = rows.slice(-50), volumes = sample.map(c => Number(c.volume) || 0);
  const hasVolume = volumes.some(v => v > 0);
  const avgVolume = hasVolume ? volumes.slice(0, -1).reduce((a, b) => a + b, 0) / Math.max(1, volumes.length - 1) : 0;
  const lastVolume = volumes[volumes.length - 1] || 0;
  const volumeRatio = avgVolume > 0 ? lastVolume / avgVolume : null;
  const ranges = [];
  for (let i = 1; i < rows.length; i++) {
    const p = rows[i - 1], c = rows[i];
    ranges.push(Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close)));
  }
  const recentAtr = ranges.length >= 14 ? ranges.slice(-14).reduce((a, b) => a + b, 0) / 14 : null;
  const atrBaseline = ranges.length >= 35 ? ranges.slice(-35, -14).reduce((a, b) => a + b, 0) / 21 : null;
  const atrRatio = recentAtr !== null && atrBaseline > 0 ? recentAtr / atrBaseline : null;
  const bbRows = [];
  for (let i = Math.max(19, closes.length - 20); i < closes.length; i++) {
    const win = closes.slice(i - 19, i + 1), mean = win.reduce((a, b) => a + b, 0) / 20;
    const sd = Math.sqrt(win.reduce((a, b) => a + (b - mean) ** 2, 0) / 20);
    bbRows.push({ width: mean ? 4 * sd / mean * 100 : 0 });
  }
  const bb = bbRows[bbRows.length - 1] || null;
  const bbBaseline = bbRows.length > 1 ? bbRows.slice(0, -1).reduce((a, b) => a + b.width, 0) / (bbRows.length - 1) : null;
  const hi = Math.max(...sample.map(c => c.high)), lo = Math.min(...sample.map(c => c.low));
  const nearHigh = Math.abs(last.close - hi) / last.close * 100 <= 0.2;
  const nearLow = Math.abs(last.close - lo) / last.close * 100 <= 0.2;
  const prior = rows.slice(-6, -1);
  const priorHigh = prior.length ? Math.max(...prior.map(c => c.high)) : null;
  const priorLow = prior.length ? Math.min(...prior.map(c => c.low)) : null;
  const structure = priorHigh !== null && last.high > priorHigh && last.low > priorLow ? "MS-HH-HL" :
    priorHigh !== null && last.high < priorHigh && last.low < priorLow ? "MS-LH-LL" : "MS-RANGE";
  let trendCode = "TR-MIX";
  if (e200 !== null && e20 > e50 && e50 > e200) trendCode = "TR-UP";
  else if (e200 !== null && e20 < e50 && e50 < e200) trendCode = "TR-DN";
  else if (e50 !== null && e20 > e50) trendCode = "TR-UP";
  else if (e50 !== null && e20 < e50) trendCode = "TR-DN";
  const momentumCode = !macd || Math.abs(macd.histogram) < Math.abs(last.close) * 0.00001
    ? "MOM-FLAT" : macd.histogram > 0 ? "MOM+" : "MOM-";
  const volatilityCode = atrRatio === null ? "ATR-N/A" : atrRatio > 1.25 ? "VOL-H" : atrRatio < 0.75 ? "VOL-L" : "VOL-NORMAL";
  const rsiCode = rsi === null ? "RSI-N/A" : rsi >= 70 ? "RSI-HIGH" : rsi <= 30 ? "RSI-LOW" : "RSI-MID";
  const adxCode = !adx ? "ADX-N/A" : adx.adx >= 25 ? "ADX-STRONG" : adx.adx < 20 ? "ADX-WEAK" : "ADX-MODERATE";
  const bbCode = !bb || bbBaseline === null ? "BB-N/A" : bb.width > bbBaseline * 1.2 ? "BB-WIDE" : bb.width < bbBaseline * 0.8 ? "BB-TIGHT" : "BB-NORMAL";
  const volumeCode = volumeRatio === null ? "VOL-N/A" : volumeRatio >= 1.5 ? "VOL-ACTIVE" : volumeRatio <= 0.5 ? "VOL-QUIET" : "VOL-NORMAL";
  const vwapRows = rows.slice(-50).filter(c => Number(c.volume) > 0);
  const vwapVolume = vwapRows.reduce((a, c) => a + Number(c.volume), 0);
  const vwap = vwapVolume > 0 ? vwapRows.reduce((a, c) => a + ((c.high + c.low + c.close) / 3) * Number(c.volume), 0) / vwapVolume : null;
  const vwapCode = vwap === null ? "VWAP-N/A" : last.close > vwap ? "VWAP-ABOVE" : last.close < vwap ? "VWAP-BELOW" : "VWAP-AT";
  const obvSeries = [];
  let obv = 0;
  for (let i = 1; i < sample.length; i++) {
    const vol = Number(sample[i].volume) || 0;
    obv += sample[i].close > sample[i - 1].close ? vol : sample[i].close < sample[i - 1].close ? -vol : 0;
    obvSeries.push(obv);
  }
  const obvCode = !hasVolume || obvSeries.length < 5 ? "OBV-N/A" :
    obvSeries[obvSeries.length - 1] > obvSeries[0] ? "OBV-UP" :
      obvSeries[obvSeries.length - 1] < obvSeries[0] ? "OBV-DN" : "OBV-FLAT";
  const srCode = nearHigh || nearLow ? "SR-NEAR" : "SR-IN-RANGE";
  const dqCode = dataQuality && dataQuality.integrityStatus === "CHECKED" ? "DQ-CHECKED" :
    dataQuality && dataQuality.integrityStatus ? "DQ-DEGRADED" : "DQ-UNKNOWN";
  const conflict = (trendCode === "TR-UP" && momentumCode === "MOM-") ||
    (trendCode === "TR-DN" && momentumCode === "MOM+");
  const overall = conflict ? "CONFLICT" : trendCode === "TR-MIX" ? "MIXED" : "OBSERVATION";
  const items = [
    ["TR", trendCode, "EMA20 " + (e20 === null ? "N/A" : e20.toFixed(4)) + " · EMA50 " + (e50 === null ? "N/A" : e50.toFixed(4)) + (e200 === null ? "" : " · EMA200 " + e200.toFixed(4)), "Susunan rata-rata bergerak."],
    ["RSI", rsiCode, rsi === null ? "Belum cukup candle" : "RSI(14) " + rsi.toFixed(1), "Momentum relatif; bukan instruksi transaksi."],
    ["MACD", momentumCode, macd ? "MACD " + macd.macd.toFixed(5) + " · Signal " + macd.signal.toFixed(5) : "Belum cukup candle", "Selisih garis MACD dan signal."],
    ["ADX", adxCode, adx ? "ADX(14) " + adx.adx.toFixed(1) : "Belum cukup candle", "Kekuatan tren, tidak menunjukkan arah."],
    ["BB", bbCode, bb ? "Lebar " + bb.width.toFixed(3) + "%" : "Belum cukup candle", "Lebar Bollinger Bands dibanding sampel terbaru."],
    ["ATR", volatilityCode, recentAtr === null ? "Belum cukup candle" : "ATR(14) " + recentAtr.toFixed(5) + " · rasio " + (atrRatio === null ? "N/A" : atrRatio.toFixed(2) + "x"), "Rentang aktual dibanding baseline historis."],
    ["VOL", volumeCode, volumeRatio === null ? "Volume tidak disediakan" : "Volume " + volumeRatio.toFixed(2) + "x rata-rata", "Aktivitas relatif; cakupan volume tergantung provider."],
    ["VWAP", vwapCode, vwap === null ? "Volume tidak tersedia" : "VWAP " + vwap.toFixed(5), "Harga relatif terhadap VWAP berbobot volume."],
    ["OBV", obvCode, hasVolume ? "Arah kumulatif volume pada sampel" : "Volume tidak tersedia", "Perubahan volume kumulatif historis."],
    ["MS", structure, "High sampel " + hi.toFixed(5) + " · Low sampel " + lo.toFixed(5), "Struktur swing sederhana pada candle terbaru."],
    ["SR", srCode, nearHigh ? "Dekat high sampel" : nearLow ? "Dekat low sampel" : "Di dalam rentang 50 candle", "Kedekatan terhadap ekstrem sampel, bukan level pasti."],
    ["DQ", dqCode, dataQuality && dataQuality.freshnessStatus ? dataQuality.freshnessStatus : "Status provider terbatas", "Integritas data candle dan status snapshot."]
  ];
  return { items, overall, conflict };
}
