const CACHE_SECONDS = 3600;
const ALLOWED_MARKETS = {
  US: { country: "United States", exchange: null },
  IDX: { country: "Indonesia", micCode: "XIDX" }
};

function cleanItem(item, market) {
  if (!item || typeof item.symbol !== "string" || typeof item.name !== "string") return null;
  const symbol = item.symbol.trim().toUpperCase();
  const name = item.name.trim();
  if (!symbol || !name || symbol.length > 24 || name.length > 180) return null;
  if (market === "IDX" && !/^[A-Z0-9]{1,12}$/.test(symbol)) return null;
  if (market === "US" && !/^[A-Z0-9.^_-]{1,15}$/.test(symbol)) return null;
  return {
    symbol,
    name,
    exchange: String(item.exchange || ""),
    micCode: String(item.mic_code || ""),
    country: String(item.country || ""),
    type: String(item.type || "Common Stock"),
    currency: String(item.currency || (market === "IDX" ? "IDR" : "USD")),
    market,
    listingDate: null,
    access: item.access && typeof item.access === "object" ? item.access : null,
    dataAvailability: market === "IDX" ? "EOD — provider exchange coverage" : "Provider plan and exchange dependent"
  };
}

module.exports = async function(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const market = String(req.query.market || "").toUpperCase();
  const config = ALLOWED_MARKETS[market];
  if (!config) return res.status(400).json({ error: "Market harus US atau IDX." });
  const key = process.env.TWELVEDATA_API_KEY;
  if (!key) return res.status(503).json({ error: "TWELVEDATA_API_KEY belum tersedia di Preview." });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const url = new URL("https://api.twelvedata.com/stocks");
    url.searchParams.set("country", config.country);
    url.searchParams.set("type", "Common Stock");
    url.searchParams.set("format", "JSON");
    url.searchParams.set("outputsize", "5000");
    url.searchParams.set("page", "1");
    if (config.micCode) url.searchParams.set("mic_code", config.micCode);
    const response = await fetch(url.toString(), {
      signal: controller.signal,
      headers: { Authorization: "apikey " + key, Accept: "application/json" }
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.status === "error" || !Array.isArray(payload.data)) {
      return res.status(response.status === 429 ? 429 : 502).json({
        error: String(payload.message || "Katalog saham Twelve Data tidak tersedia.").slice(0, 240),
        provider: "Twelve Data",
        market
      });
    }
    const seen = new Set();
    const data = payload.data.map(item => cleanItem(item, market)).filter(item => {
      if (!item || seen.has(item.symbol)) return false;
      seen.add(item.symbol);
      return true;
    }).sort((a, b) => a.symbol.localeCompare(b.symbol));
    res.setHeader("Cache-Control", "public, s-maxage=" + CACHE_SECONDS + ", stale-while-revalidate=86400");
    return res.status(200).json({
      provider: "Twelve Data reference data",
      market,
      count: data.length,
      updatedAt: new Date().toISOString(),
      directoryScope: "Common stocks currently supported by Twelve Data; not a guarantee of quote or intraday entitlement.",
      data
    });
  } catch (error) {
    return res.status(502).json({
      error: error && error.name === "AbortError" ? "Pemuatan katalog melewati batas waktu." : "Tidak dapat mengambil katalog simbol.",
      market
    });
  } finally {
    clearTimeout(timeout);
  }
};