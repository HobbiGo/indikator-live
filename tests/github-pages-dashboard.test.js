const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("index.html", "utf8");
const MarketAnalysis = require("../lib/technical-analysis.js");

test("dashboard exposes concise provider-backed Gold and Crypto views", () => {
  for (const id of ["price","change","ema20","ema50","rsi","atr","trend","volume","candleTime","quality","sourceInfo","analysis","bookStatus","tapeStatus"]) {
    assert.ok(html.includes('id="' + id + '"'), "missing dashboard element: " + id);
  }
  assert.match(html, /Gold Spot/);
  assert.match(html, /Crypto Spot/);
  assert.match(html, /REST SNAPSHOT/);
});

test("dashboard connects read-only venue-specific crypto market flow without inventing data", () => {
  assert.match(html, /wss:\/\/ws-feed\.exchange\.coinbase\.com/);
  assert.match(html, /channels:\["level2","matches"\]/);
  assert.match(html, /m\.type==="snapshot"/);
  assert.match(html, /m\.type==="l2update"/);
  assert.match(html, /m\.type==="match"/);
  assert.match(html, /Gold Spot OTC/);
  assert.match(html, /bukan agregat seluruh pasar/);
  assert.match(html, /REST snapshot bukan streaming tick-by-tick/);
  assert.doesNotMatch(html, /BUY SIGNAL|SELL SIGNAL|WIN RATE HISTORIS/);
});

test("inline dashboard script parses", () => {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length);
  for (const script of scripts) new vm.Script(script[1]);
});

test("shared technical analysis uses seeded EMA and Wilder RSI/ATR", () => {
  const rows = Array.from({length:60}, (_,i) => ({
    time: 1700000000 + i*60, open:100+i, high:102+i,
    low:99+i, close:101+i, volume:10+i
  }));
  const result = MarketAnalysis.calculate(rows);
  assert.equal(result.candleCount,60);
  assert.ok(Number.isFinite(result.ema20.at(-1)));
  assert.ok(Number.isFinite(result.ema50.at(-1)));
  assert.equal(result.rsi14,100);
  assert.ok(Number.isFinite(result.atr14));
  assert.equal(result.trend,"Kecenderungan historis naik");
});
test("technical analysis refuses to imply indicators before sufficient history", () => {
  const short = Array.from({length:10}, (_,i) => ({
    time:1700000000+i*60,open:10,high:11,low:9,close:10+i/10,volume:1
  }));
  const result=MarketAnalysis.calculate(short);
  assert.equal(result.ema20.at(-1),null);
  assert.equal(result.ema50.at(-1),null);
  assert.equal(result.rsi14,null);
  assert.equal(result.atr14,null);
  assert.equal(result.trend,"Riwayat belum cukup");
});
test("dashboard loads the shared tested indicator module", () => {
  assert.match(html, /src="\/lib\/technical-analysis\.js"/);
  assert.match(html, /RSI 14/);
  assert.match(html, /ATR 14/);
});

test("dashboard loads the historical intelligence engine", () => {
  assert.match(html, /src="\/lib\/intelligence-engine\.js"/);
  assert.match(html, /Regime historis/);
  assert.match(html, /Kualitas struktur data/);
});


test("quote refresh validates symbol and positive provider price", () => {
  assert.match(html, /async function refreshQuoteSnapshot/);
  assert.match(html, /Quote ditolak: simbol provider tidak cocok/);
  assert.match(html, /Number\(q\.price\)<=0/);
  assert.match(html, /Pembaruan quote gagal/);
});

test("late dashboard requests cannot overwrite the currently selected instrument", () => {
  assert.match(html, /loadSequence=0/);
  assert.match(html, /if\(sequence!==loadSequence\)return/);
  assert.match(html, /requestedMarket!==market\|\|requestedSymbol!==symbol/);
});


test("dashboard distinguishes EMA trend from historical regime classification", () => {
  assert.match(html, /Klasifikasi tren EMA\/momentum/);
  assert.match(html, /Regime adalah pengelompokan pola volatilitas dan rentang candle/);
});


test("market flow resets on instrument changes and reconnects after disconnect", () => {
  assert.match(html, /function stopMarketFlow\(\)/);
  assert.match(html, /function startMarketFlow\(\)/);
  assert.match(html, /flowRetryDelay=Math\.min\(flowRetryDelay\*2,30000\)/);
  assert.match(html, /fillSymbols\(\){stopMarketFlow\(\)/);
});

test("market flow labels sampled trade volume as a local 60-second window", () => {
  assert.match(html, /TRADED VOLUME · 60 DETIK/);
  assert.match(html, /volume sampel lokal, bukan volume 24 jam/);
});
