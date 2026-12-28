const INTERVALS = { "1m":"1min", "5m":"5min", "15m":"15min", "1h":"1h", "4h":"4h", "1d":"1day" };
const INTERVAL_SECONDS = { "1m":60, "5m":300, "15m":900, "1h":3600, "4h":14400, "1d":86400 };
const { normalizeTwelveDataCandles, inspectCandleSeries } = require("../lib/market-data-quality");

function resolveSymbol(market, raw) {
  const s = String(raw || "").trim().toUpperCase();
  if (market === "METAL") return ["XAU","GOLD","XAUUSD","XAU/USD"].includes(s) ? "XAU/USD" : ["XAG","SILVER","XAGUSD","XAG/USD"].includes(s) ? "XAG/USD" : null;
  if (market === "CRYPTO") {
    const base = s.replace(/USDT$|USD$/, "");
    return /^[A-Z0-9]{2,15}$/.test(base) ? base + "/USD" : null;
  }
  return null;
}

module.exports = async function(req,res) {
  if (req.method !== "GET") {
    res.setHeader("Allow","GET");
    return res.status(405).json({error:"Method not allowed"});
  }
  const market = String(req.query.market || "").toUpperCase();
  const symbol = String(req.query.symbol || "").toUpperCase();
  const requestedInterval = String(req.query.interval || "1m").toLowerCase();
  const interval = INTERVALS[requestedInterval];
  const intervalSeconds = INTERVAL_SECONDS[requestedInterval];
  const providerSymbol = resolveSymbol(market,symbol);
  if (!providerSymbol || !interval || !["METAL","CRYPTO"].includes(market)) {
    return res.status(400).json({error:"Market, simbol, atau timeframe tidak valid."});
  }
  const key = process.env.TWELVEDATA_API_KEY;
  if (!key) return res.status(503).json({error:"TWELVEDATA_API_KEY belum tersedia.",dataStatus:"UNAVAILABLE"});
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(),12000);
  try {
    const url = new URL("https://api.twelvedata.com/time_series");
    url.searchParams.set("symbol",providerSymbol);
    url.searchParams.set("interval",interval);
    url.searchParams.set("outputsize","500");
    url.searchParams.set("timezone","UTC");
    const response = await fetch(url.toString(),{signal:controller.signal,headers:{Authorization:"apikey "+key,Accept:"application/json"}});
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.status === "error" || !Array.isArray(payload.values)) {
      return res.status(response.status === 429 ? 429 : 502).json({
        error:String(payload.message || "Histori provider tidak tersedia.").slice(0,220),
        provider:"Twelve Data",symbol:providerSymbol,dataStatus:"UNAVAILABLE"
      });
    }
    const normalized = normalizeTwelveDataCandles(payload.values);
    const candles = normalized.candles;
    if (!candles.length) return res.status(502).json({error:"Tidak ada candle OHLC valid dari provider.",dataStatus:"UNAVAILABLE"});
    const fetchedAt = new Date();
    const quality = inspectCandleSeries(candles,intervalSeconds,Math.floor(fetchedAt.getTime()/1000));
    const flow = candles.map(c => ({
      time:c.time,volume:c.volume,
      candleDirection:c.close>c.open?"UP":c.close<c.open?"DOWN":"FLAT",
      upCandleVolume:c.close>c.open?c.volume:0,
      downCandleVolume:c.close<c.open?c.volume:0,
      range:c.high-c.low,body:Math.abs(c.close-c.open)
    }));
    const totals = flow.reduce((a,x) => {
      a.reportedVolume += x.volume;
      a.upCandleVolume += x.upCandleVolume;
      a.downCandleVolume += x.downCandleVolume;
      a.flatCandleVolume += x.candleDirection==="FLAT"?x.volume:0;
      return a;
    },{reportedVolume:0,upCandleVolume:0,downCandleVolume:0,flatCandleVolume:0});
    res.setHeader("Cache-Control","public, s-maxage=30, stale-while-revalidate=60");
    return res.status(200).json({
      provider:"Twelve Data",providerType:"REST time_series",symbol:providerSymbol,
      requestedInterval,interval,fetchedAt:fetchedAt.toISOString(),dataStatus:"REST_SNAPSHOT",
      methodology:"Directional candle-volume proxy only. Up/down candle volume is classified by close versus open; it is NOT exchange aggressor buy/sell volume, order flow, or order-book depth.",
      quality:{
        ...quality,invalidRows:normalized.invalidRows,
        duplicateTimestamps:normalized.duplicateTimestamps,
        integrityStatus:normalized.invalidRows||normalized.duplicateTimestamps?"DEGRADED":"CHECKED",
        freshnessStatus:"UNVERIFIED_REST_SNAPSHOT",streamActive:false,
        hasVolume:candles.some(c=>c.volume>0)
      },
      totals,flow
    });
  } catch (error) {
    return res.status(502).json({error:error&&error.name==="AbortError"?"Permintaan market flow melewati batas waktu.":"Tidak dapat mengambil market flow.",dataStatus:"UNAVAILABLE"});
  } finally { clearTimeout(timeout); }
};
