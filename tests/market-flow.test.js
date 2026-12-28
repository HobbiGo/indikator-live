const test=require("node:test");
const assert=require("node:assert/strict");
const {normalizeBook,normalizeTrades,summarizeTrades}=require("../lib/market-flow");

test("normalizes one venue order book and computes top-five spread and depth",()=>{
 const book=normalizeBook({sequence:7,bids:[["100","2",1],["99","3",2]],asks:[["101","4",1],["102","5",2]]});
 assert.equal(book.bestBid,100);assert.equal(book.bestAsk,101);assert.equal(book.spread,1);
 assert.equal(book.bidSizeTop5,5);assert.equal(book.askSizeTop5,9);assert.equal(book.sequence,7);
});
test("rejects crossed or incomplete order books",()=>{
 assert.throws(()=>normalizeBook({bids:[["101","1"]],asks:[["100","1"]]}),/crossed/);
 assert.throws(()=>normalizeBook({bids:[],asks:[]}),/tidak memiliki/);
});
test("keeps Coinbase trade side literal and summarizes only returned trades",()=>{
 const rows=normalizeTrades([{trade_id:1,price:"100",size:"0.2",side:"buy",time:"2026-12-28T10:00:00Z"},{trade_id:2,price:"99",size:"0.3",side:"sell",time:"2026-12-28T10:00:01Z"}]);
 const s=summarizeTrades(rows);assert.equal(s.count,2);assert.equal(s.buySideSize,0.2);assert.equal(s.sellSideSize,0.3);
});
test("drops malformed trade rows rather than inventing fields",()=>{
 assert.equal(normalizeTrades([{price:"",size:"2",side:"buy",time:"now"},{price:"10",size:"1",side:"unknown",time:"now"}]).length,0);
});
