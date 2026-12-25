const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const engine = require("../signal-engine.js");
const html = fs.readFileSync("index.html", "utf8");
test("dashboard includes conditional UI and browser engine", () => {
  assert.match(html, /src="\.\/signal-engine\.js"/);
  for (const id of ["conditionalState","alignmentScore","multiTimeframe","supplyZone","demandZone","simWinRate"]) {
    assert.ok(html.includes('id="'+id+'"'), "missing UI element: "+id);
  }
});
test("inline dashboard script parses", () => {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length);
  for (const script of scripts) new vm.Script(script[1]);
});
function sample(n=180) {
  return Array.from({length:n},(_,i)=>{
    const close=100+i*.22+Math.sin(i/4)*.7;
    return {time:1700000000+i*60,open:close-.08,high:close+.4,low:close-.4,close,volume:100+i};
  });
}
test("classification is deterministic and uses valid labels",()=>{
  const rows=sample(),a=engine.classify(rows),b=engine.classify(rows);
  assert.deepEqual(a,b);assert.equal(a.length,rows.length);
  assert.ok(a.every(x=>["BUY","SELL","NEUTRAL"].includes(x.classification)));
});
test("simulation metrics remain finite",()=>{
  const result=engine.backtest(sample(),{horizon:3});
  assert.ok(result.tradeCount>0);
  assert.ok(Number.isFinite(result.cumulativeReturn));
  assert.ok(result.winRate>=0&&result.winRate<=1);
});
