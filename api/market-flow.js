const INTERVALS = { "1m":"1min", "5m":"5min", "15m":"15min", "1h":"1h", "4h":"4h", "1d":"1day" };

function resolveSymbol(market, raw) {
  const s = String(raw || "").trim().toUpperCase();
  if (market === "METAL") return ["XAU","GOLD","XAUUSD","XAU/USD"].includes(s) ? "XAU/USD" : ["XAG","SILVER","XAGUSD","XAG/USD"].includes(s) ? "XAG/USD" : null;
  if (market === "CRYPTO") {
    const base = s.replace(/USDT$|USD$/,"");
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
  const providerSymbol = resolveSymbol(market,symbol);
  if (!providerSymbol || !interval || !["METAL","CRYPTO"].includes(market)) {
    return res.status(400).json({error:"Market, simbol, atau timeframe tidak valid."});
  }
  const key = process.env.TWELVEDATA_API_KEY;
  if (!key) return res.status(503).json({error:"TWELVEDATA_API_KEY belum tersedia.", dataStatus:"UNAVAILABLE"});
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(),12000);
  try {
    const url = new URL("https://api.twelvedata.com/time_series");
    url.searchParams.set("symbol",providerSymbol);
    url.searchParams.set("interval",interval);
    url.searchParams.set("outputsize","200");
    url.searchParams.set("timezone","UTC");
    const response = await fetch(url.toString(),{signal:controller.signal,headers:{Authorization:"apikey "+key,Accept:"application/json"}});
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.status === "error" || !Array.isArray(payload.values)) {
      return res.status(response.status === 429 ? 429 : 502).json({
        error:String(payload.message || "Histori provider tidak tersedia.").slice(0,220),
        provider:"Twelve Data", symbol:providerSymbol, dataStatus:"UNAVAILABLE"
      });
    }
    const seen = new Set();
    const candles = [];
    let invalidRows = 0, duplicateRows = 0;
    for (const row of payload.values) {
      const datetime = String(row.datetime || "").replace(" ","T");
      const time = Math.floor(Date.parse(/Z$|[+-]\\d\\d:?\\d\\d$/.test(datetime) ? datetime : datetime+"Z")/1000);
      const open=Number(row.open), high=Number(row.high), low=Number(row.low), close=Number(row.close), volume=Number(row.volume);
      if (!Number.isFinite(time) || ![open,high,low,close].every(Number.isFinite) || open<=0 || high<Math.max(open,close,low) || low>Math.min(open,close,high) || close<=0) { invalidRows++; continue; }
      if (seen.has(time)) { duplicateRows++; continue; }
      seen.add(time);
      candles.push({time,open,high,low,close,volume:Number.isFinite(volume)&&volume>0?volume:0});
    }
    candles.sort((a,b)=>a.time-b.time);
    if (!candles.length) return res.status(502).json({error:"Tidak ada candle valid dari provider.",dataStatus:"UNAVAILABLE"});
    const flow = candles.map(c => ({
      time:c.time, volume:c.volume,
      candleDirection:c.close>c.open?"UP":c.close<c.open?"DOWN":"FLAT",
      upCandleVolume:c.close>c.open?c.volume:0,
      downCandleVolume:c.close<c.open?c.volume:0,
      range:c.high-c.low,
      body:Math.abs(c.close-c.open)
    }));
    const totals = flow.reduce((a,x) => {
      a.reportedVolume += x.volume;
      a.upCandleVolume += x.upCandleVolume;
      a.downCandleVolume += x.downCandleVolume;
      a.flatCandleVolume += x.candleDirection==="FLAT"?x.volume:0;
      return a;
    },{reportedVolume:0,upCandleVolume:0,downCandleVolume:0,flatCandleVolume:0});
    res.setHeader("Cache-Control","no-store");
    return res.status(200).json({
      provider:"Twelve Data",providerType:"REST time_series",symbol:providerSymbol,requestedInterval,
      fetchedAt:new Date().toISOString(),dataStatus:"REST_SNAPSHOT",
      methodology:"Directional candle-volume proxy only. Up/down candle volume is classified by close versus open; it is NOT exchange aggressor buy/sell volume, order flow, or order-book depth.",
      quality:{candleCount:candles.length,invalidRows,duplicateRows,hasVolume:candles.some(c=>c.volume>0)},
      totals,flow
    });
  } catch (error) {
    return res.status(502).json({error:error&&error.name==="AbortError"?"Permintaan market flow melewati batas waktu.":"Tidak dapat mengambil market flow.",dataStatus:"UNAVAILABLE"});
  } finally { clearTimeout(timeout); }
};
