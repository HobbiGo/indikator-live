const test=require("node:test");
const assert=require("node:assert/strict");
const {normalizeTwelveDataCandles,inspectCandleSeries}=require("../lib/market-data-quality");

test("normalizes candles and sorts timestamps ascending",()=>{
 const result=normalizeTwelveDataCandles([{datetime:"2026-12-08 10:01:00",open:"2",high:"3",low:"1",close:"2.5",volume:"10"},{datetime:"2026-12-08 10:00:00",open:"1",high:"2",low:"0.5",close:"1.5",volume:"5"}]);
 assert.equal(result.candles.length,2);assert.ok(result.candles[0].time<result.candles[1].time);assert.equal(result.invalidRows,0);
 assert.equal(new Date(result.candles[0].time*1000).toISOString(),"2026-12-08T10:00:00.000Z");
});
test("counts invalid rows and duplicate timestamps",()=>{
 const result=normalizeTwelveDataCandles([{datetime:"2026-12-08 10:00:00",open:"1",high:"2",low:"0.5",close:"1.5"},{datetime:"2026-12-08 10:00:00",open:"1",high:"2",low:"0.5",close:"1.6"},{datetime:"not-a-date",open:"1",high:"2",low:"0.5",close:"1.5"}]);
 assert.equal(result.candles.length,1);assert.equal(result.duplicateTimestamps,1);assert.equal(result.invalidRows,1);
});
test("reports gaps, candle end, age and forming status",()=>{
 const candles=[{time:1800000000,open:1,high:2,low:1,close:2,volume:1},{time:1800000180,open:2,high:3,low:2,close:3,volume:2}];
 const q=inspectCandleSeries(candles,60,1800000200);
 assert.equal(q.gapCount,1);assert.equal(q.latestCandleAgeSeconds,20);assert.equal(q.estimatedClosedCandleLagSeconds,0);
 assert.equal(q.latestCandleIsForming,true);assert.equal(q.candleStatus,"FORMING");assert.equal(q.latestCandleEndTimestamp,1800000240);
});
test("keeps unavailable volume distinct from provider-reported zero",()=>{
 const r=normalizeTwelveDataCandles([{datetime:"2026-12-08 10:00:00",open:"1",high:"2",low:"0.5",close:"1.5"},{datetime:"2026-12-08 10:01:00",open:"1.5",high:"2",low:"1",close:"1.8",volume:"0"}]);
 assert.equal(r.candles[0].volume,null);assert.equal(r.candles[0].volumeStatus,"UNAVAILABLE");assert.equal(r.candles[1].volume,0);assert.equal(r.candles[1].volumeStatus,"REPORTED_ZERO");
});
test("marks old snapshots stale without conflating volume completeness",()=>{
 const q=inspectCandleSeries([{time:1800000000,open:1,high:2,low:1,close:2,volume:null}],60,1800000300);
 assert.equal(q.freshnessStatus,"STALE");assert.equal(q.volumeUnavailableCount,1);assert.equal(q.volumeStatus,"PARTIAL");
});
test("distinguishes a forming candle from a closed candle",()=>{
 const forming=inspectCandleSeries([{time:1800000000,open:1,high:2,low:1,close:2,volume:null}],300,1800000299);
 const closed=inspectCandleSeries([{time:1800000000,open:1,high:2,low:1,close:2,volume:null}],300,1800000300);
 assert.equal(forming.candleStatus,"FORMING");assert.equal(closed.candleStatus,"CLOSED");
});
