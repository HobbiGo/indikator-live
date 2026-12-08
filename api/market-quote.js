function resolveMarketSymbol(market, raw) {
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
  return null;
}

function finiteOrNull(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

const { requireActiveSubscription } = require("../lib/auth");

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const customer = await requireActiveSubscription(req, res);
  if (!customer) return;

  const market = String(req.query.market || "").toUpperCase();
  const symbol = String(req.query.symbol || "").toUpperCase();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);

  try {
    let data;
    let mappedSymbol = symbol;

    if (market === "US") {
      const key = process.env.FINNHUB_API_KEY;
      if (!key) return res.status(503).json({ error: "Market quote service is temporarily unavailable." });
      if (!/^[A-Z0-9.^_-]{1,15}$/.test(symbol)) {
        return res.status(400).json({ error: "Unsupported market symbol." });
      }

      const url = new URL("https://finnhub.io/api/v1/quote");
      url.searchParams.set("symbol", symbol);
      url.searchParams.set("token", key);
      const response = await fetch(url.toString(), {
        signal: controller.signal,
        headers: { Accept: "application/json" }
      });
      data = await response.json().catch(() => ({}));
      if (!response.ok || !Number.isFinite(Number(data.c)) || Number(data.c) <= 0) {
        return res.status(response.status === 429 ? 429 : 502).json({
          error: "Market quote is temporarily unavailable for this symbol."
        });
      }

      const receivedAt = new Date().toISOString();
      res.setHeader("Cache-Control", "private, max-age=0, no-store");
      return res.status(200).json({
        symbol,
        price: Number(data.c),
        change: finiteOrNull(data.d),
        percentChange: finiteOrNull(data.dp),
        high: finiteOrNull(data.h),
        low: finiteOrNull(data.l),
        open: finiteOrNull(data.o),
        previousClose: finiteOrNull(data.pc),
        timestamp: Number(data.t) > 0 ? Number(data.t) : null,
        receivedAt,
        fetchedAt: receivedAt
      });
    }

    if (!["METAL", "CRYPTO", "IDX"].includes(market)) {
      return res.status(400).json({ error: "Unsupported market." });
    }

    const key = process.env.TWELVEDATA_API_KEY;
    if (!key) return res.status(503).json({ error: "Market quote service is temporarily unavailable." });
    mappedSymbol = resolveMarketSymbol(market, symbol);
    if (!mappedSymbol) return res.status(422).json({ error: "Unsupported market symbol." });

    const url = new URL("https://api.twelvedata.com/quote");
    url.searchParams.set("symbol", mappedSymbol);
    url.searchParams.set("interval", "1min");
    url.searchParams.set("timezone", "UTC");

    const response = await fetch(url.toString(), {
      signal: controller.signal,
      headers: { Authorization: "apikey " + key, Accept: "application/json" }
    });
    data = await response.json().catch(() => ({}));

    const price = Number(data.close || data.price);
    const parsedTimestamp = Number(data.timestamp) || Math.floor(Date.parse(data.datetime || "") / 1000);
    const bid = Number(data.bid);
    const ask = Number(data.ask);
    if (!response.ok || data.status === "error" || !Number.isFinite(price) || price <= 0) {
      return res.status(response.status === 429 ? 429 : 502).json({
        error: "Market quote is temporarily unavailable for this symbol."
      });
    }

    const receivedAt = new Date().toISOString();
    const timestamp = Number.isFinite(parsedTimestamp) && parsedTimestamp > 0 ? parsedTimestamp : null;
    const sourceAgeMs = timestamp ? Math.max(0, Date.now() - timestamp * 1000) : null;
    res.setHeader("Cache-Control", "private, max-age=0, no-store");
    return res.status(200).json({
      symbol: mappedSymbol,
      price,
      change: finiteOrNull(data.change),
      percentChange: finiteOrNull(data.percent_change),
      bid: Number.isFinite(bid) && bid > 0 ? bid : null,
      ask: Number.isFinite(ask) && ask > 0 ? ask : null,
      spread: Number.isFinite(bid) && bid > 0 && Number.isFinite(ask) && ask >= bid ? ask - bid : null,
      timestamp,
      sourceAgeMs,
      receivedAt,
      fetchedAt: receivedAt
    });
  } catch (error) {
    return res.status(502).json({
      error: error && error.name === "AbortError"
        ? "Market quote request timed out."
        : "Market quote is temporarily unavailable."
    });
  } finally {
    clearTimeout(timeout);
  }
};
