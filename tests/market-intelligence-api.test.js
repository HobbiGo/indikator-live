const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const catalog = require("../api/market-catalog");
const orderbook = require("../api/market-orderbook");
const flow = require("../api/market-flow");

function response() {
  return {
    headers:{}, statusCode:200, body:null,
    setHeader(k,v){this.headers[k]=v;},
    status(code){this.statusCode=code;return this;},
    json(value){this.body=value;return this;},
    end(){return this;}
  };
}

test("catalog returns explicit Gold and crypto reference instruments",()=>{
  const res=response();
  catalog({method:"GET",query:{market:"ALL"}},res);
  assert.equal(res.statusCode,200);
  assert.ok(res.body.data.some(x=>x.symbol==="XAU"&&x.providerSymbol==="XAU/USD"));
  assert.ok(res.body.data.some(x=>x.symbol==="BTC"&&x.providerSymbol==="BTC/USD"));
  assert.match(res.body.scope,/bukan jaminan/);
});

test("catalog rejects unsupported market filters",()=>{
  const res=response();
  catalog({method:"GET",query:{market:"FOREX"}},res);
  assert.equal(res.statusCode,400);
});

test("order book fails closed instead of inventing depth",()=>{
  const res=response();
  orderbook({method:"GET",query:{market:"CRYPTO",symbol:"BTC"}},res);
  assert.equal(res.statusCode,200);
  assert.equal(res.body.available,false);
  assert.equal(res.body.status,"NOT_CONNECTED");
  assert.deepEqual(res.body.bids,[]);
  assert.deepEqual(res.body.asks,[]);
});

test("market flow requires provider credentials and never falls back to demo values",async()=>{
  const previous=process.env.TWELVEDATA_API_KEY;
  delete process.env.TWELVEDATA_API_KEY;
  const res=response();
  await flow({method:"GET",query:{market:"CRYPTO",symbol:"BTC",interval:"1m"}},res);
  assert.equal(res.statusCode,503);
  assert.equal(res.body.dataStatus,"UNAVAILABLE");
  if(previous!==undefined) process.env.TWELVEDATA_API_KEY=previous;
});


test("market intelligence browser script parses",()=>{
  const source=fs.readFileSync(require.resolve("../market-intelligence.js"),"utf8");
  assert.doesNotThrow(()=>new vm.Script(source));
});

const { normalizeTwelveDataCandles, inspectCandleSeries } = require("../lib/market-data-quality");

test("shared candle normalizer rejects invalid OHLC and removes duplicate timestamps",()=>{
  const result=normalizeTwelveDataCandles([
    {datetime:"2026-12-28 10:00:00",open:"100",high:"105",low:"99",close:"103",volume:"12"},
    {datetime:"2026-12-28 10:00:00",open:"100",high:"105",low:"99",close:"103",volume:"12"},
    {datetime:"2026-12-28 10:01:00",open:"100",high:"98",low:"99",close:"97",volume:"4"}
  ]);
  assert.equal(result.candles.length,1);
  assert.equal(result.duplicateTimestamps,1);
  assert.equal(result.invalidRows,1);
  assert.equal(result.candles[0].volume,12);
});

test("quality inspection identifies forming candle and gaps",()=>{
  const candles=[
    {time:1000,open:10,high:12,low:9,close:11,volume:2},
    {time:1180,open:11,high:13,low:10,close:12,volume:3}
  ];
  const quality=inspectCandleSeries(candles,60,1200);
  assert.equal(quality.gapCount,1);
  assert.equal(quality.latestCandleIsForming,false);
  assert.equal(quality.candleCount,2);
});
