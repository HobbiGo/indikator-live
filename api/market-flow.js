const { normalizeBook, normalizeTrades, summarizeTrades } = require("../lib/market-flow");

module.exports = async function handler(req,res) {
  res.setHeader("Access-Control-Allow-Origin","*");
  res.setHeader("Access-Control-Allow-Methods","GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers","Accept, Content-Type");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") { res.setHeader("Allow","GET"); return res.status(405).json({error:"Method not allowed"}); }
  const market = String(req.query.market || "").toUpperCase();
  const symbol = String(req.query.symbol || "").trim().toUpperCase().replace(/\/USD$|USDT$|USD$/,"");
  if (market !== "CRYPTO" || !/^[A-Z0-9]{2,15}$/.test(symbol)) return res.status(422).json({error:"Market Flow hanya tersedia untuk simbol Crypto yang valid."});
  const productId = symbol + "-USD";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  const base = "https://api.exchange.coinbase.com/products/" + encodeURIComponent(productId);
  try {
    const headers = {Accept:"application/json", "User-Agent":"INDIKATOR-LIVE-Market-Research/1.0"};
    const [bookResponse,tradesResponse] = await Promise.all([
      fetch(base + "/book?level=2",{signal:controller.signal,headers}),
      fetch(base + "/trades?limit=100",{signal:controller.signal,headers})
    ]);
    const [bookPayload,tradesPayload] = await Promise.all([
      bookResponse.json().catch(()=>({})),
      tradesResponse.json().catch(()=>[])
    ]);
    if (!bookResponse.ok || !tradesResponse.ok) {
      const status = bookResponse.status === 429 || tradesResponse.status === 429 ? 429 : 502;
      return res.status(status).json({error:"Coinbase Exchange tidak menyediakan snapshot lengkap untuk "+productId+". Periksa ketersediaan produk atau batas permintaan.",provider:"Coinbase Exchange",productId,bookHttpStatus:bookResponse.status,tradesHttpStatus:tradesResponse.status});
    }
    let orderBook, trades;
    try { orderBook = normalizeBook(bookPayload); trades = normalizeTrades(tradesPayload); }
    catch (error) { return res.status(502).json({error:String(error.message || "Data Coinbase tidak valid."),provider:"Coinbase Exchange",productId}); }
    const fetchedAt = new Date().toISOString();
    res.setHeader("Cache-Control","public, s-maxage=2, stale-while-revalidate=3");
    return res.status(200).json({
      provider:"Coinbase Exchange",
      venue:"Coinbase Exchange",
      venueId:"coinbase-exchange",
      productId,
      market:"CRYPTO",
      symbol,
      providerType:"REST snapshot",
      fetchedAt,
      orderBook:{...orderBook,receivedAt:fetchedAt},
      recentTrades:trades,
      tradeSummary:summarizeTrades(trades),
      semantics:{
        orderBook:"Single-venue level-2 REST snapshot; not a consolidated market book and not a continuous WebSocket feed.",
        trades:"Most recent trades returned by Coinbase Exchange. The side field is reported as provided by Coinbase; it is not relabeled as aggressive buyer/seller pressure.",
        scope:"Coinbase Exchange only. No values from other venues are combined."
      }
    });
  } catch (error) {
    return res.status(502).json({error:error && error.name === "AbortError" ? "Permintaan Market Flow Coinbase melewati batas waktu." : "Tidak dapat mengambil Market Flow dari Coinbase Exchange.",provider:"Coinbase Exchange",productId});
  } finally { clearTimeout(timeout); }
};
