module.exports = function(req,res) {
  if (req.method !== "GET") {
    res.setHeader("Allow","GET");
    return res.status(405).json({error:"Method not allowed"});
  }
  const market = String(req.query.market || "").toUpperCase();
  const symbol = String(req.query.symbol || "").toUpperCase();
  if (!["CRYPTO","METAL"].includes(market) || !symbol) {
    return res.status(400).json({error:"Market dan simbol wajib valid."});
  }
  res.setHeader("Cache-Control","no-store");
  return res.status(200).json({
    status:"NOT_CONNECTED",
    available:false,
    market,
    symbol,
    bids:[],
    asks:[],
    provider:null,
    timestamp:null,
    message:"Order book belum terhubung ke feed bursa yang tervalidasi. Tidak ada data bid/ask, spread, depth, atau liquidity yang dibuat-buat.",
    requiredIntegration:market==="CRYPTO"?"Exchange-specific WebSocket depth feed with sequence and checksum validation.":"A named venue/OTC liquidity provider with explicit depth entitlement.",
    note:"Gold spot XAU/USD is fragmented OTC reference pricing; there is no single global consolidated order book."
  });
};
