const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("index.html", "utf8");

test("dashboard exposes concise provider-backed Gold and Crypto views", () => {
  for (const id of ["price","change","ema20","ema50","rsi","atr","trend","volume","candleTime","quality","sourceInfo","analysis","bookStatus","tapeStatus"]) {
    assert.ok(html.includes('id="' + id + '"'), "missing dashboard element: " + id);
  }
  assert.match(html, /Gold Spot/);
  assert.match(html, /Crypto Spot/);
  assert.match(html, /REST SNAPSHOT/);
});

test("dashboard does not label synthetic or unavailable order flow as live", () => {
  assert.match(html, /Feed bid\/ask belum terhubung/);
  assert.match(html, /Transaksi per tick belum tersedia/);
  assert.match(html, /REST snapshot bukan streaming tick-by-tick/);
  assert.doesNotMatch(html, /BUY SIGNAL|SELL SIGNAL|WIN RATE HISTORIS/);
});

test("inline dashboard script parses", () => {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length);
  for (const script of scripts) new vm.Script(script[1]);
});
