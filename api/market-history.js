const SYMBOLS = {
  METAL: {
    XAU: "GC=F",
    GOLD: "GC=F",
    XAG: "SI=F",
    SILVER: "SI=F"
  },
  US: {
    SPY: "SPY",
    NVDA: "NVDA",
    AAPL: "AAPL",
    TSLA: "TSLA"
  },
  IDX: {
    BBCA: "BBCA.JK",
    BBRI: "BBRI.JK",
    BMRI: "BMRI.JK",
    "^JKSE": "^JKSE",
    JKSE: "^JKSE",
    IHSG: "^JKSE"
  }
};

const INTERVALS = new Set(["1m", "5m", "15m", "1h", "4h", "1d"]);

function resolveTicker(market, symbol) {
  const key = String(symbol || "").trim().toUpperCase();
  if (SYMBOLS[market] && SYMBOLS[market][key]) return SYMBOLS[market][key];

  // Custom symbols remain constrained to a ticker format and a fixed Yahoo host.
  if (market === "IDX" && /^[A-Z0-9]{2,12}(?:\.JK)?$/.test(key)) {
    return key.endsWith(".JK") ? key : key + ".JK";
  }
  if (market === "US" && /^[A-Z0-9.^_-]{1,15}$/.test(key)) return key;
  return null;
}

function toCandleRows(result) {
  const quote = result.indicators && result.indicators.quote && result.indicators.quote[0]
    ? result.indicators.quote[0]
    : {};
  const timestamps = Array.isArray(result.timestamp) ? result.timestamp : [];
  const rows = [];

  for (let i = 0; i < timestamps.length; i++) {
    const time = Number(timestamps[i]);
    const open = Number(quote.open && quote.open[i]);
    const high = Number(quote.high && quote.high[i]);
    const low = Number(quote.low && quote.low[i]);
    const close = Number(quote.close && quote.close[i]);
    const rawVolume = quote.volume && quote.volume[i];
    const volume = Number(rawVolume);

    if (!Number.isFinite(time) || time <= 0) continue;
    if (![open, high, low, close].every(Number.isFinite)) continue;
    if (open <= 0 || close <= 0 || high < Math.max(open, close) || low > Math.min(open, close) || low <= 0) continue;

    rows.push({
      time,
      open,
      high,
      low,
      close,
      volume: Number.isFinite(volume) && volume > 0 ? volume : 0
    });
  }

  return rows.slice(-600);
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const market = String(req.query.market || "").toUpperCase();
  const symbol = String(req.query.symbol || "").toUpperCase();
  const interval = String(req.query.interval || "1m").toLowerCase();

  if (!["METAL", "US", "IDX"].includes(market) || !INTERVALS.has(interval)) {
    return res.status(400).json({ error: "Unsupported market or interval" });
  }

  const ticker = resolveTicker(market, symbol);
  if (!ticker) return res.status(400).json({ error: "Unsupported symbol for selected market" });

  const providerInterval = interval === "4h" ? "1h" : interval;
  const range = interval === "1m" ? "5d"
    : interval === "5m" || interval === "15m" ? "1mo"
    : interval === "1h" || interval === "4h" ? "2y"
    : "5y";

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  try {
    const url = new URL(
      "https://query1.finance.yahoo.com/v8/finance/chart/" + encodeURIComponent(ticker)
    );
    url.searchParams.set("range", range);
    url.searchParams.set("interval", providerInterval);
    url.searchParams.set("events", "div,splits");

    const response = await fetch(url.toString(), {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; MarketDataReader/1.0)",
        "Accept": "application/json,text/plain,*/*"
      }
    });

    if (!response.ok) {
      return res.status(502).json({
        error: "Upstream market-data provider returned HTTP " + response.status,
        provider: "Yahoo Finance",
        ticker
      });
    }

    const payload = await response.json();
    const result = payload && payload.chart && payload.chart.result && payload.chart.result[0];
    if (!result) {
      const message = payload && payload.chart && payload.chart.error && payload.chart.error.description;
      return res.status(502).json({
        error: message || "Provider returned no chart history",
        provider: "Yahoo Finance",
        ticker
      });
    }

    const candles = toCandleRows(result);
    if (!candles.length) {
      return res.status(502).json({
        error: "Provider returned no valid OHLC candles",
        provider: "Yahoo Finance",
        ticker
      });
    }

    const meta = result.meta || {};
    res.setHeader("Cache-Control", "public, s-maxage=20, stale-while-revalidate=40");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.status(200).json({
      provider: "Yahoo Finance",
      providerType: "public-delayed-or-possibly-delayed",
      instrumentType: market === "METAL" ? "COMEX futures proxy (not spot XAU/XAG)" : "listed security/index",
      ticker,
      interval: providerInterval,
      requestedInterval: interval,
      currency: meta.currency || null,
      exchangeName: meta.fullExchangeName || meta.exchangeName || null,
      timezone: meta.exchangeTimezoneName || meta.timezone || null,
      regularMarketPrice: Number.isFinite(Number(meta.regularMarketPrice)) ? Number(meta.regularMarketPrice) : null,
      regularMarketTime: Number.isFinite(Number(meta.regularMarketTime)) ? Number(meta.regularMarketTime) : null,
      fetchedAt: new Date().toISOString(),
      candles
    });
  } catch (error) {
    const timedOut = error && error.name === "AbortError";
    return res.status(502).json({
      error: timedOut ? "Market-data provider timed out" : "Unable to fetch public market data",
      provider: "Yahoo Finance",
      ticker
    });
  } finally {
    clearTimeout(timeout);
  }
};
