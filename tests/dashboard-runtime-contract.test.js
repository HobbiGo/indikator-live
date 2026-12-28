const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const html=fs.readFileSync(require("node:path").join(__dirname,"..","index.html"),"utf8");

test("inline dashboard JavaScript parses without syntax errors",()=>{
 const scripts=[...html.matchAll(/<script(?:\\s[^>]*)?>([\\s\\S]*?)<\\/script>/g)].map(match=>match[1]).filter(source=>source.trim());
 assert.ok(scripts.length>0);
 for(const source of scripts)new vm.Script(source,{filename:"index.html"});
});
test("crypto flow UI identifies Coinbase as a single REST venue",()=>{
 assert.match(html,/api\/market-flow/);
 assert.match(html,/data\.venueId!=="coinbase-exchange"/);
 assert.match(html,/tidak digabung dengan venue lain/);
});
test("candle and quote timestamps are shown with forming/closed state and age",()=>{
 assert.match(html,/SEDANG TERBENTUK/);
 assert.match(html,/TERTUTUP/);
 assert.match(html,/umur/);
});
