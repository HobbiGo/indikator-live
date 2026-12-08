const INTERVALS = {
  "1m": "1min",
  "5m": "5min",
  "15m": "15min",
  "30m": "30min",
  "1h": "1h",
  "4h": "4h",
  "1d": "1day"
};

function resolveSymbol(market, raw) {
  const symbol = String(raw || "").trim().toUpperCase();
  if (!symbol) return null;
  if (market === "METAL") {
    if (["XAU", "GOLD", "XAUUSD", "XAU/USD"].includes(symbol)) return "XAU/USD";
    if (["XAG", "SILVER", "XAGUSD", "XAG/USD"].includes(symbol)) return "XAG/USD";
    return null;
  }
  if (market === "CRYPTO") {
    const base = symbol.replace(/USDT$|USD$/, "");
    return /^[A-Z0-9]{2,15}$/.test(base) ? base + "/USD" : null;
  }
  if (market === "IDX") {
    const code = symbol.replace(/\.JK$/, "");
    if (["JKSE", "^JKSE", "IHSG", "COMPOSITE"].includes(code)) return "COMPOSITE:XIDX";
    return /^[A-Z0-9]{2,12}$/.test(code) ? code + ":XIDX" : null;
  }
  if (market === "US" && /^[A-Z0-9.^_-]{1,15}$/.test(symbol)) return symbol;
  return null;
}

function normalize(values) {
  if (!Array.isArray(values)) return [];
  return values.map((item) => {
    const time = Math.floor(Date.parse(item.datetime) / 1000);
    const open = Number(item.open);
    const high = Number(item.high);
    const low = Number(item.low);
    const close = Number(item.close);
    const volume = Number(item.volume);
    if (!Number.isFinite(time) || time <= 0 ||
        ![open, high, low, close].every(Number.isFinite) ||
        open <= 0 || close <= 0 || low <= 0 ||
        high < Math.max(open, close) || low > Math.min(open, close)) return null;
    return {
      time, open, high, low, close,
      volume: Number.isFinite(volume) && volume > 0 ? volume : 0
    };
  }).filter(Boolean).sort((a, b) => a.time - b.time).slice(-600);
}

const { requireActiveSubscription } = require("../lib/auth");

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const customer = await requireActiveSubscription(req, res);
  if (!customer) return;

  const key = process.env.TWELVEDATA_API_KEY;
  if (!key) return res.status(503).json({ error: "Market data service is temporarily unavailable." });

  const market = String(req.query.market || "").toUpperCase();
  const symbol = String(req.query.symbol || "").toUpperCase();
  const requestedInterval = String(req.query.interval || "1m").toLowerCase();
  const interval = INTERVALS[requestedInterval];

  if (!["METAL", "CRYPTO", "US", "IDX"].includes(market) || !interval) {
    return res.status(400).json({ error: "Unsupported market or timeframe." });
  }

  const mappedSymbol = resolveSymbol(market, symbol);
  if (!mappedSymbol) return res.status(400).json({ error: "Unsupported market symbol." });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const url = new URL("https://api.twelvedata.com/time_series");
    url.searchParams.set("symbol", mappedSymbol);
    url.searchParams.set("interval", interval);
    url.searchParams.set("outputsize", "500");
    url.searchParams.set("timezone", "UTC");

    const response = await fetch(url.toString(), {
      signal: controller.signal,
      headers: { Authorization: "apikey " + key, Accept: "application/json" }
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.status === "error" || !Array.isArray(payload.values)) {
      return res.status(response.status === 429 ? 429 : 502).json({
        error: "Market history is temporarily unavailable for this symbol and timeframe."
      });
    }

    const candles = normalize(payload.values);
    if (!candles.length) {
      return res.status(502).json({ error: "No valid market candles are currently available." });
    }

    const meta = payload.meta || {};
    res.setHeader("Cache-Control", "private, max-age=0, no-store");
    return res.status(200).json({
      interval,
      requestedInterval,
      timezone: meta.timezone || "UTC",
      regularMarketPrice: candles[candles.length - 1].close,
      regularMarketTime: candles[candles.length - 1].time,
      fetchedAt: new Date().toISOString(),
      candles
    });
  } catch (error) {
    return res.status(502).json({
      error: error && error.name === "AbortError"
        ? "Market data request timed out."
        : "Market history is temporarily unavailable."
    });
  } finally {
    clearTimeout(timeout);
  }
};

module.exports.INTERVALS = INTERVALS;
