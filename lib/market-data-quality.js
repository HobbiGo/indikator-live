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


const DEFAULTS = {
  maxTickAgeMs: 5000,
  maxGapMs: 15000,
  maxSpreadPct: 0.2,
  minPrice: 0.000001,
  staleCandleMs: 65000
};

const JUMP_BY_SYMBOL = {
  XAUUSD: 0.30, XAGUSD: 0.50, BTCUSD: 0.80, ETHUSD: 0.80,
  USOIL: 0.60, UKOIL: 0.60, US30: 0.40, SPX500: 0.40,
  NAS100: 0.50, DEFAULT: 0.20
};

function normalizeSymbol(symbol = "") {
  return String(symbol).toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function isFinitePrice(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

class SymbolState {
  constructor(symbol) {
    this.symbol = symbol;
    this.lastTick = null;
    this.lastCandleTime = 0;
    this.lastCandleClose = 0;
    this.totalTicks = 0;
    this.badTicks = 0;
    this.staleCount = 0;
    this.gapCount = 0;
    this.jumpCount = 0;
    this.dupCount = 0;
    this.firstSeenAt = Date.now();
    this.lastSeenAt = 0;
  }
  get score() {
    return this.totalTicks === 0 ? 100 : Math.max(0, Math.round(100 - this.badTicks / this.totalTicks * 100));
  }
  get quality() {
    const score = this.score;
    return score >= 95 ? "EXCELLENT" : score >= 85 ? "GOOD" : score >= 70 ? "DEGRADED" : "BAD";
  }
}

class MarketDataQuality {
  constructor(options = {}) {
    this.opts = { ...DEFAULTS, ...options };
    this.states = new Map();
    this.globalBad = 0;
    this.globalTotal = 0;
  }
  _state(symbol) {
    const normalized = normalizeSymbol(symbol);
    if (!this.states.has(normalized)) this.states.set(normalized, new SymbolState(normalized));
    return this.states.get(normalized);
  }
  checkTick(rawTick = {}) {
    const issues = [];
    const now = Date.now();
    const symbol = normalizeSymbol(rawTick.symbol || rawTick.pair || "");
    if (!symbol) return { ok: false, reason: "NO_SYMBOL", quality: "BAD", score: 0, issues: ["NO_SYMBOL"] };

    let price = rawTick.price ?? rawTick.close ?? rawTick.last;
    if (!isFinitePrice(price) && isFinitePrice(rawTick.bid) && isFinitePrice(rawTick.ask)) {
      price = (rawTick.bid + rawTick.ask) / 2;
    }
    if (!isFinitePrice(price) || price < this.opts.minPrice) issues.push("INVALID_PRICE");

    if (isFinitePrice(rawTick.bid) && isFinitePrice(rawTick.ask)) {
      if (rawTick.ask < rawTick.bid) issues.push("ASK_BELOW_BID");
      const spreadPct = (rawTick.ask - rawTick.bid) / rawTick.bid * 100;
      if (spreadPct > this.opts.maxSpreadPct) issues.push("WIDE_SPREAD");
      if (spreadPct < 0) issues.push("NEGATIVE_SPREAD");
    }

    const time = Number(rawTick.time ?? rawTick.timestamp ?? rawTick.ts ?? now);
    if (!Number.isFinite(time) || time <= 0) issues.push("INVALID_TIME");
    const state = this._state(symbol);
    state.totalTicks++;
    this.globalTotal++;

    if (state.lastTick) {
      const previous = state.lastTick;
      const sameId = rawTick.id != null && previous.id != null && String(rawTick.id) === String(previous.id);
      const sameTick = time === previous.time && price === previous.price;
      if (sameId || sameTick) { issues.push("DUPLICATE_TICK"); state.dupCount++; }
      if (time < previous.time) issues.push("OUT_OF_ORDER");
      if (Number.isFinite(time) && now - time > this.opts.maxTickAgeMs) {
        issues.push("STALE_TICK");
        state.staleCount++;
      }
      const gap = time - previous.time;
      if (gap > this.opts.maxGapMs) { issues.push("GAP"); state.gapCount++; }
      if (isFinitePrice(price) && isFinitePrice(previous.price)) {
        const jumpPct = Math.abs(price - previous.price) / previous.price * 100;
        const jumpLimit = JUMP_BY_SYMBOL[symbol] ?? JUMP_BY_SYMBOL.DEFAULT;
        if (jumpPct > jumpLimit) { issues.push("PRICE_JUMP"); state.jumpCount++; }
      }
    } else if (Number.isFinite(time) && now - time > this.opts.maxTickAgeMs) {
      issues.push("STALE_TICK");
      state.staleCount++;
    }

    const ok = issues.length === 0;
    if (!ok) { state.badTicks++; this.globalBad++; }

    // Never let invalid, stale, duplicate, out-of-order or anomalous jumps poison
    // the reference tick used to assess subsequent events.
    const blocksReferenceUpdate = issues.some((issue) =>
      ["INVALID_PRICE", "INVALID_TIME", "STALE_TICK", "DUPLICATE_TICK", "OUT_OF_ORDER", "PRICE_JUMP"].includes(issue)
    );
    if (!blocksReferenceUpdate && isFinitePrice(price)) {
      state.lastTick = { price, time, id: rawTick.id ?? null };
      state.lastSeenAt = now;
    }

    return {
      ok, reason: ok ? "OK" : issues[0], quality: state.quality, score: state.score,
      issues, symbol, price: isFinitePrice(price) ? price : null, time
    };
  }
  checkCandle(rawCandle = {}) {
    const issues = [];
    const symbol = normalizeSymbol(rawCandle.symbol || "");
    const { open, high, low, close } = rawCandle;
    if (!symbol) issues.push("NO_SYMBOL");
    if (![open, high, low, close].every(isFinitePrice)) issues.push("INVALID_OHLC");
    else {
      if (high < Math.max(open, close)) issues.push("HIGH_TOO_LOW");
      if (low > Math.min(open, close)) issues.push("LOW_TOO_HIGH");
      if (high < low) issues.push("HIGH_BELOW_LOW");
    }
    const time = Number(rawCandle.time ?? rawCandle.timestamp ?? 0);
    if (!Number.isFinite(time) || time <= 0) issues.push("INVALID_TIME");
    const state = symbol ? this._state(symbol) : null;
    if (state && state.lastCandleTime && time < state.lastCandleTime) issues.push("CANDLE_OUT_OF_ORDER");
    if (state && !issues.length) {
      state.lastCandleTime = Math.max(state.lastCandleTime, time);
      state.lastCandleClose = close;
    }
    return { ok: issues.length === 0, reason: issues[0] || "OK", issues, symbol };
  }
  checkStale(now = Date.now()) {
    const stale = [];
    for (const [symbol, state] of this.states) {
      const idleMs = state.lastSeenAt ? now - state.lastSeenAt : Infinity;
      if (state.totalTicks > 0 && idleMs > this.opts.staleCandleMs) {
        stale.push({ symbol, idleMs, quality: "STALE", lastPrice: state.lastTick?.price ?? null });
      }
    }
    return stale;
  }
  getSummary(symbol = "") {
    if (symbol) {
      const state = this.states.get(normalizeSymbol(symbol));
      if (!state) return { symbol: normalizeSymbol(symbol), quality: "NO_DATA", score: 0, totalTicks: 0 };
      return {
        symbol: state.symbol, quality: state.quality, score: state.score,
        totalTicks: state.totalTicks, badTicks: state.badTicks,
        staleCount: state.staleCount, gapCount: state.gapCount,
        jumpCount: state.jumpCount, dupCount: state.dupCount,
        lastPrice: state.lastTick?.price ?? null,
        lastSeenAt: state.lastSeenAt || null,
        idleMs: state.lastSeenAt ? Date.now() - state.lastSeenAt : null
      };
    }
    const symbols = [...this.states.values()].map((state) => this.getSummary(state.symbol));
    const avgScore = symbols.length ? Math.round(symbols.reduce((sum, item) => sum + item.score, 0) / symbols.length) : 100;
    return {
      quality: avgScore >= 95 ? "EXCELLENT" : avgScore >= 85 ? "GOOD" : avgScore >= 70 ? "DEGRADED" : "BAD",
      score: avgScore, totalTicks: this.globalTotal, badTicks: this.globalBad,
      symbols, stale: this.checkStale()
    };
  }
  reset(symbol = "") {
    if (symbol) this.states.delete(normalizeSymbol(symbol));
    else { this.states.clear(); this.globalBad = 0; this.globalTotal = 0; }
  }
}

const quality = new MarketDataQuality();

module.exports = {
  parseTwelveDataTime,
  normalizeTwelveDataCandles,
  inspectCandleSeries,
  normalizeSymbol,
  MarketDataQuality,
  quality
};
