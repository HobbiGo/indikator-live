const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("customer browser bundle contains no upstream vendor names, URLs, or credentials", () => {
  const html = read("index.html");
  for (const forbidden of [
    "Twelve Data",
    "Finnhub",
    "api.twelvedata.com",
    "ws.twelvedata.com",
    "finnhub.io",
    "TWELVEDATA_API_KEY",
    "FINNHUB_API_KEY",
    "localStorage"
  ]) {
    assert.equal(html.includes(forbidden), false, "Unexpected customer-bundle disclosure: " + forbidden);
  }
});

test("market APIs do not serialize upstream provider metadata", () => {
  for (const file of ["api/market-history.js", "api/market-quote.js", "api/market-stream.js"]) {
    const source = read(file);
    assert.equal(/provider\s*:/.test(source), false, file + " must not serialize provider metadata");
    assert.equal(source.includes("provider-status"), false, file + " must use neutral system status events");
  }
});
