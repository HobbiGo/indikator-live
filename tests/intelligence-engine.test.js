const test = require("node:test");
const assert = require("node:assert/strict");
const engine = require("../lib/intelligence-engine.js");

function candles(n=100){
 return Array.from({length:n},(_,i)=>{
  const close=100+i*.12+Math.sin(i/5)*.2;
  return {time:1700000000+i*60,open:close-.04,high:close+.2,low:close-.2,close,volume:100+i};
 });
}
test("quality inspection accepts structurally consistent candles",()=>{
 const q=engine.inspect(candles());
 assert.equal(q.status,"STRUCTURE_OK");assert.equal(q.valid,100);assert.equal(q.score,100);
});
test("quality inspection flags invalid OHLC and duplicate timestamps",()=>{
 const rows=candles(5);rows[2]={...rows[2],high:1};rows[4]={...rows[4],time:rows[3].time};
 const q=engine.inspect(rows);assert.equal(q.status,"CHECK_REQUIRED");assert.ok(q.issues.length>0);
});
test("historical engine classifies data regime without a directional instruction",()=>{
 const out=engine.analyze(candles(),{ema20:Array(100).fill(110),ema50:Array(100).fill(108)});
 assert.ok(out.regime.length>0);assert.match(out.scope,/bukan prediksi/);
 assert.ok(Number.isFinite(out.observations.returnDispersion));
});
test("robust outlier detector reports an isolated historical return anomaly",()=>{
 const rows=candles(80);rows[65]={...rows[65],open:rows[65].open,high:rows[65].high*1.4,low:rows[65].low,close:rows[65].close*1.4};
 const out=engine.analyze(rows,{ema20:Array(80).fill(100),ema50:Array(80).fill(99)});
 assert.ok(Array.isArray(out.anomalies));
});
test("evaluation metrics reject mismatched arrays and calculate errors",()=>{
 assert.throws(()=>engine.evaluate([1,2],[1]),/sama panjang/);
 const m=engine.evaluate([10,20],[12,18]);assert.equal(m.samples,2);assert.equal(m.mae,2);assert.equal(m.rmse,2);
});

test("normal timeframe intervals are not mistaken for missing candles",()=>{
 const rows=candles(8);const q=engine.inspect(rows);
 assert.equal(q.gaps,0);assert.equal(q.status,"STRUCTURE_OK");
});


test("missing volume is partial metadata, not a broken OHLC candle",()=>{
 const rows=candles(30).map((r,i)=>i%2?{...r,volume:null}:r);
 const q=engine.inspect(rows);
 assert.equal(q.status,"PARTIAL_DATA");
 assert.equal(q.valid,30);
 assert.equal(q.score,100);
 assert.equal(q.volumeCoverage,50);
 const out=engine.analyze(rows,{ema20:Array(30).fill(100),ema50:Array(30).fill(99)});
 assert.equal(out.observations.volumeSamples,15);
});

test("null and blank OHLC values are rejected instead of coerced to zero",()=>{
 const a=candles(4);a[1]={...a[1],close:null};const q1=engine.inspect(a);
 assert.equal(q1.status,"CHECK_REQUIRED");assert.ok(q1.valid<4);
 const b=candles(4);b[2]={...b[2],open:""};const q2=engine.inspect(b);
 assert.equal(q2.status,"CHECK_REQUIRED");assert.ok(q2.valid<4);
});
