const test=require("node:test");
const assert=require("node:assert/strict");
const handler=require("../api/market-flow");

function response(){
 return {headers:{},statusCode:200,body:null,setHeader(k,v){this.headers[k]=v},status(n){this.statusCode=n;return this},json(v){this.body=v;return this},end(){return this}};
}
test("market flow returns Coinbase-only book and trades for the requested product",async t=>{
 const original=global.fetch;const urls=[];
 global.fetch=async url=>{urls.push(String(url));const isBook=String(url).includes("/book?");
  return {ok:true,status:200,json:async()=>isBook?{sequence:12,bids:[["100","2",1]],asks:[["101","3",1]]}:[{trade_id:1,price:"100",size:"0.2",side:"buy",time:"2026-12-28T10:00:00Z"}]};
 };
 t.after(()=>{global.fetch=original});
 const res=response();await handler({method:"GET",query:{market:"CRYPTO",symbol:"BTC"},headers:{}},res);
 assert.equal(res.statusCode,200);assert.equal(res.body.venueId,"coinbase-exchange");assert.equal(res.body.productId,"BTC-USD");
 assert.equal(res.body.tradeSummary.count,1);assert.equal(urls.length,2);assert.ok(urls.every(url=>url.includes("api.exchange.coinbase.com/products/BTC-USD")));
});
test("market flow rejects non-crypto markets before contacting a venue",async()=>{
 const res=response();await handler({method:"GET",query:{market:"METAL",symbol:"XAU"},headers:{}},res);
 assert.equal(res.statusCode,422);assert.equal(res.body.provider,undefined);
});
