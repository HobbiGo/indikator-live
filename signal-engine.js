/* Conditional Market Classification Engine — educational research only. */
(function (root) {
  "use strict";
  function ema(values, period) {
    if (!Array.isArray(values) || values.length < period) return null;
    const k = 2 / (period + 1);
    let value = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
    for (let i = period; i < values.length; i++) value = values[i] * k + value * (1 - k);
    return value;
  }
  function emaSeries(values, period) {
    const out = Array(values.length).fill(null);
    if (values.length < period) return out;
    const k = 2 / (period + 1);
    let value = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
    out[period - 1] = value;
    for (let i = period; i < values.length; i++) {
      value = values[i] * k + value * (1 - k);
      out[i] = value;
    }
    return out;
  }
  function rsiSeries(values, period = 14) {
    const out = Array(values.length).fill(null);
    if (values.length <= period) return out;
    let gains = 0, losses = 0;
    for (let i = 1; i <= period; i++) {
      const d = values[i] - values[i - 1];
      gains += Math.max(0, d); losses += Math.max(0, -d);
    }
    let avgGain = gains / period, avgLoss = losses / period;
    out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    for (let i = period + 1; i < values.length; i++) {
      const d = values[i] - values[i - 1];
      avgGain = (avgGain * (period - 1) + Math.max(0, d)) / period;
      avgLoss = (avgLoss * (period - 1) + Math.max(0, -d)) / period;
      out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    }
    return out;
  }
  function atrSeries(rows, period = 14) {
    const out = Array(rows.length).fill(null);
    if (rows.length <= period) return out;
    const tr = [];
    for (let i = 0; i < rows.length; i++) {
      const prev = i ? rows[i - 1].close : rows[i].close;
      tr.push(Math.max(rows[i].high - rows[i].low, Math.abs(rows[i].high - prev), Math.abs(rows[i].low - prev)));
    }
    let value = tr.slice(1, period + 1).reduce((a, b) => a + b, 0) / period;
    out[period] = value;
    for (let i = period + 1; i < rows.length; i++) {
      value = (value * (period - 1) + tr[i]) / period;
      out[i] = value;
    }
    return out;
  }
  function classify(rows, options = {}) {
    const fast = Number(options.fastPeriod) || 20;
    const slow = Number(options.slowPeriod) || 50;
    const rsiPeriod = Number(options.rsiPeriod) || 14;
    const closes = rows.map(x => Number(x.close));
    const fastEma = emaSeries(closes, fast), slowEma = emaSeries(closes, slow);
    const rsi = rsiSeries(closes, rsiPeriod), atr = atrSeries(rows, 14);
    return rows.map((c, i) => {
      const ready = fastEma[i] != null && slowEma[i] != null && rsi[i] != null && atr[i] != null;
      if (!ready) return { time: c.time, classification: "NEUTRAL", alignmentScore: 0, reason: "INSUFFICIENT_HISTORY", fastEma: fastEma[i], slowEma: slowEma[i], rsi: rsi[i], atr: atr[i] };
      const gap = (fastEma[i] - slowEma[i]) / Math.max(Math.abs(slowEma[i]), 1e-12);
      const momentum = i > 0 ? (closes[i] - closes[i - 1]) / Math.max(Math.abs(closes[i - 1]), 1e-12) : 0;
      let score = 0;
      if (gap > 0.00035) score += 1;
      if (gap < -0.00035) score -= 1;
      if (closes[i] > fastEma[i]) score += 1;
      if (closes[i] < fastEma[i]) score -= 1;
      if (rsi[i] >= 52 && rsi[i] <= 70) score += 1;
      if (rsi[i] <= 48 && rsi[i] >= 30) score -= 1;
      if (momentum > 0) score += 1;
      if (momentum < 0) score -= 1;
      const classification = score >= 3 ? "BUY" : score <= -3 ? "SELL" : "NEUTRAL";
      const alignmentScore = Math.min(100, Math.round((Math.abs(score) / 4) * 100));
      return { time: c.time, classification, alignmentScore, score, reason: classification === "BUY" ? "TREND_MOMENTUM_CONFIRMATION" : classification === "SELL" ? "DOWNTREND_MOMENTUM_CONFIRMATION" : "MIXED_OR_WEAK_CONDITIONS", fastEma: fastEma[i], slowEma: slowEma[i], rsi: rsi[i], atr: atr[i] };
    });
  }
  function backtest(rows, options = {}) {
    const horizon = Math.max(1, Math.min(20, Number(options.horizon) || 3));
    const feeBps = Math.max(0, Number(options.feeBps) || 10);
    const slippageBps = Math.max(0, Number(options.slippageBps) || 5);
    const labels = classify(rows, options);
    const trades = [];
    for (let i = 0; i + horizon < rows.length; i++) {
      const side = labels[i].classification;
      if (side === "NEUTRAL") continue;
      const entry = Number(rows[i + 1].open);
      const exit = Number(rows[i + horizon].close);
      if (!(entry > 0 && exit > 0)) continue;
      const direction = side === "BUY" ? 1 : -1;
      const gross = direction * (exit - entry) / entry;
      const net = gross - (2 * feeBps + 2 * slippageBps) / 10000;
      trades.push({ signalTime: rows[i].time, entryTime: rows[i + 1].time, exitTime: rows[i + horizon].time, side, entry, exit, grossReturn: gross, netReturn: net, outcome: net > 0 ? "WIN" : "LOSS" });
    }
    let equity = 1, peak = 1, maxDrawdown = 0;
    for (const t of trades) { equity *= 1 + t.netReturn; peak = Math.max(peak, equity); maxDrawdown = Math.max(maxDrawdown, (peak - equity) / peak); t.equity = equity; }
    const wins = trades.filter(t => t.netReturn > 0).length;
    return { methodology: "Signal at candle close; entry next candle open; exit after fixed horizon; no overlapping position model.", horizon, feeBps, slippageBps, tradeCount: trades.length, wins, losses: trades.length - wins, winRate: trades.length ? wins / trades.length : 0, averageNetReturn: trades.length ? trades.reduce((s, t) => s + t.netReturn, 0) / trades.length : 0, cumulativeReturn: equity - 1, maxDrawdown, trades, classifications: labels };
  }
  const api = { ema, emaSeries, rsiSeries, atrSeries, classify, backtest };
  root.ConditionalMarketEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
