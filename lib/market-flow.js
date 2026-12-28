function finitePositive(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function normalizeBook(payload) {
  const bids = Array.isArray(payload && payload.bids) ? payload.bids : [];
  const asks = Array.isArray(payload && payload.asks) ? payload.asks : [];
  const clean = rows => rows.map(row => ({
    price: finitePositive(row && row[0]),
    size: finitePositive(row && row[1]),
    orders: Number.isFinite(Number(row && row[2])) ? Number(row[2]) : null
  })).filter(row => row.price !== null && row.size !== null);
  const bidRows = clean(bids).sort((a,b) => b.price-a.price);
  const askRows = clean(asks).sort((a,b) => a.price-b.price);
  if (!bidRows.length || !askRows.length) throw new Error("Order book Coinbase tidak memiliki bid dan ask yang valid.");
  const bestBid = bidRows[0].price, bestAsk = askRows[0].price;
  if (bestBid >= bestAsk) throw new Error("Order book Coinbase crossed atau tidak konsisten.");
  const sum = rows => rows.slice(0,5).reduce((total,row)=>total+row.size,0);
  return {
    sequence: Number.isFinite(Number(payload.sequence)) ? Number(payload.sequence) : null,
    bids: bidRows.slice(0,5),
    asks: askRows.slice(0,5),
    bestBid,
    bestAsk,
    spread: bestAsk-bestBid,
    spreadPercent: ((bestAsk-bestBid)/((bestAsk+bestBid)/2))*100,
    bidSizeTop5: sum(bidRows),
    askSizeTop5: sum(askRows),
    bidLevels: bidRows.length,
    askLevels: askRows.length
  };
}

function normalizeTrades(payload) {
  if (!Array.isArray(payload)) throw new Error("Feed transaksi Coinbase tidak valid.");
  return payload.map(row => ({
    tradeId: row && row.trade_id != null ? String(row.trade_id) : null,
    price: finitePositive(row && row.price),
    size: finitePositive(row && row.size),
    side: row && ["buy","sell"].includes(String(row.side).toLowerCase()) ? String(row.side).toLowerCase() : null,
    time: row && row.time ? String(row.time) : null
  })).filter(row => row.price !== null && row.size !== null && row.side !== null && row.time);
}

function summarizeTrades(trades) {
  const summary = { count: trades.length, buySideCount: 0, sellSideCount: 0, buySideSize: 0, sellSideSize: 0 };
  for (const trade of trades) {
    if (trade.side === "buy") { summary.buySideCount++; summary.buySideSize += trade.size; }
    else { summary.sellSideCount++; summary.sellSideSize += trade.size; }
  }
  return summary;
}

module.exports = { normalizeBook, normalizeTrades, summarizeTrades };
