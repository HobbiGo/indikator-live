const CATALOG = [
  { market: "METAL", symbol: "XAU", providerSymbol: "XAU/USD", name: "Gold Spot", category: "Precious metals", quoteCurrency: "USD" },
  { market: "METAL", symbol: "XAG", providerSymbol: "XAG/USD", name: "Silver Spot", category: "Precious metals", quoteCurrency: "USD" },
  ...[
    ["BTC","Bitcoin"],["ETH","Ethereum"],["BNB","BNB"],["XRP","XRP"],["SOL","Solana"],
    ["ADA","Cardano"],["DOGE","Dogecoin"],["TRX","TRON"],["TON","Toncoin"],["LINK","Chainlink"],
    ["LTC","Litecoin"],["BCH","Bitcoin Cash"],["DOT","Polkadot"],["AVAX","Avalanche"],["SHIB","Shiba Inu"]
  ].map(([symbol,name]) => ({ market:"CRYPTO", symbol, providerSymbol:symbol+"/USD", name, category:"Crypto spot reference", quoteCurrency:"USD" }))
];

module.exports = function(req,res) {
  if (req.method !== "GET") {
    res.setHeader("Allow","GET");
    return res.status(405).json({ error:"Method not allowed" });
  }
  const market = String(req.query.market || "ALL").toUpperCase();
  if (!["ALL","METAL","CRYPTO"].includes(market)) {
    return res.status(400).json({ error:"Market harus ALL, METAL, atau CRYPTO." });
  }
  const data = CATALOG.filter(item => market === "ALL" || item.market === market);
  res.setHeader("Cache-Control","public, s-maxage=3600, stale-while-revalidate=86400");
  return res.status(200).json({
    provider:"Curated instrument reference list",
    providerQuotes:"Twelve Data",
    market,
    count:data.length,
    updatedAt:new Date().toISOString(),
    scope:"Daftar referensi instrumen; bukan jaminan semua simbol tersedia pada paket provider atau seluruh bursa.",
    data
  });
};
