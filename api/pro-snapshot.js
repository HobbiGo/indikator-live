const proEngine = require("../lib/pro-engine");

const INTERVALS = Object.freeze({
  "1m": { provider: "1min", seconds: 60 },
  "5m": { provider: "5min", seconds: 300 },
  "15m": { provider: "15min", seconds: 900 },
  "1h": { provider: "1h", seconds: 3600 },
  "4h": { provider: "4h", seconds: 14400 },
  "1d": { provider: "1day", seconds: 86400 }
});

function resolveProviderSymbol(market, raw) {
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

function normalizeProviderCandles(values, intervalSeconds, nowSeconds) {
  if (!Array.isArray(values)) return { candles: [], rejected: [] };
  const rejected = [];
  const candles = values.map((item, index) => {
    const parsed = Date.parse(item.datetime || "");
    const time = Number.isFinite(parsed) ? Math.floor(parsed / 1000) : NaN;
    const open = Number(item.open), high = Number(item.high);
    const low = Number(item.low), close = Number(item.close);
    const volume = item.volume == null || item.volume === "" ? 0 : Number(item.volume);
    if (!Number.isInteger(time) || time <= 0 ||
        ![open, high, low, close, volume].every(Number.isFinite) ||
        open <= 0 || high <= 0 || low <= 0 || close <= 0 || volume < 0 ||
        high < Math.max(open, close) || low > Math.min(open, close) || high < low) {
      rejected.push({ index, reason: "PROVIDER_CANDLE_SCHEMA_OR_OHLC_INVALID" });
      return null;
    }
    const isClosed = time + intervalSeconds <= nowSeconds;
    return {
      time, open, high, low, close, volume,
      isClosed, isForming: !isClosed,
      providerTimestamp: null
    };
  }).filter(Boolean).sort((a, b) => a.time - b.time).slice(-600);
  return { candles, rejected };
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const market = String(req.query.market || "").toUpperCase();
  const requestedInterval = String(req.query.interval || "1m").toLowerCase();
  const interval = INTERVALS[requestedInterval];
  const symbol = String(req.query.symbol || "").toUpperCase();
  if (!["METAL", "CRYPTO", "US", "IDX"].includes(market) || !interval) {
    return res.status(400).json({ error: "Market atau timeframe tidak didukung." });
  }

  const providerSymbol = resolveProviderSymbol(market, symbol);
  if (!providerSymbol) return res.status(400).json({ error: "Simbol tidak valid atau belum memiliki mapping provider." });

  const key = process.env.TWELVEDATA_API_KEY;
  if (!key) return res.status(503).json({ error: "TWELVEDATA_API_KEY belum tersedia di server." });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const url = new URL("https://api.twelvedata.com/time_series");
    url.searchParams.set("symbol", providerSymbol);
    url.searchParams.set("interval", interval.provider);
    url.searchParams.set("outputsize", "500");
    url.searchParams.set("timezone", "UTC");
    const response = await fetch(url.toString(), {
      signal: controller.signal,
      headers: { Authorization: "apikey " + key, Accept: "application/json" }
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.status === "error" || !Array.isArray(payload.values)) {
      return res.status(response.status === 429 ? 429 : 502).json({
        error: String(payload.message || "Provider tidak mengembalikan data OHLC yang valid.").slice(0, 260),
        provider: "Twelve Data", providerSymbol, code: payload.code || null
      });
    }

    const now = Date.now();
    const normalized = normalizeProviderCandles(payload.values, interval.seconds, Math.floor(now / 1000));
    const candles = normalized.candles;
    if (!candles.length) return res.status(502).json({ error: "Tidak ada candle OHLC valid dari provider.", provider: "Twelve Data" });

    const snapshot = proEngine.buildSnapshot({
      symbol: providerSymbol,
      timeframe: requestedInterval,
      provider: "Twelve Data",
      candles,
      ingestedAt: now,
      streamVerified: false
    });
    if (normalized.rejected.length) {
      snapshot.rejected.push(...normalized.rejected);
      snapshot.rejectedCount += normalized.rejected.length;
      snapshot.status = "PARTIAL";
      snapshot.dataQualityScore = Math.max(0, snapshot.dataQualityScore - Math.min(0.25, normalized.rejected.length / Math.max(1, payload.values.length) * 0.25));
    }
    snapshot.sourceType = "REST time_series";
    snapshot.streamVerified = false;
    snapshot.dataDelay = "Tidak diklaim real-time; mengikuti paket dan timestamp provider.";
    snapshot.providerExchange = payload.meta && payload.meta.exchange || null;
    snapshot.providerTimezone = payload.meta && payload.meta.timezone || "UTC";
    snapshot.licenseClass = "UNCONFIRMED";
    snapshot.aiContext.ready = false;
    snapshot.aiContext.blockReason = "Belum ada stream heartbeat dan timestamp event yang terverifikasi. Snapshot REST hanya untuk konteks historis/deskriptif.";

    res.setHeader("Cache-Control", "private, max-age=0, no-store");
    return res.status(200).json({
      provider: "Twelve Data",
      providerSymbol,
      requestedSymbol: symbol,
      interval: requestedInterval,
      fetchedAt: new Date(now).toISOString(),
      snapshot
    });
  } catch (error) {
    return res.status(502).json({
      error: error && error.name === "AbortError" ? "Permintaan provider melewati batas waktu." : "Tidak dapat mengambil snapshot provider.",
      provider: "Twelve Data"
    });
  } finally {
    clearTimeout(timeout);
  }
};
