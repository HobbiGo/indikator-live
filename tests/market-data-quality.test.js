const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeTwelveDataCandles, inspectCandleSeries } = require("../lib/market-data-quality");

test("normalizes candles and sorts timestamps ascending", () => {
  const result = normalizeTwelveDataCandles([
    {datetime:"2026-12-08 10:01:00",open:"2",high:"3",low:"1",close:"2.5",volume:"10"},
    {datetime:"2026-12-08 10:00:00",open:"1",high:"2",low:"0.5",close:"1.5",volume:"5"}
  ]);
  assert.equal(result.candles.length, 2);
  assert.ok(result.candles[0].time < result.candles[1].time);
  assert.equal(result.invalidRows, 0);
  assert.equal(new Date(result.candles[0].time * 1000).toISOString(), "2026-12-08T10:00:00.000Z");
});

test("counts invalid rows and duplicate timestamps instead of silently accepting them", () => {
  const result = normalizeTwelveDataCandles([
    {datetime:"2026-12-08 10:00:00",open:"1",high:"2",low:"0.5",close:"1.5"},
    {datetime:"2026-12-08 10:00:00",open:"1",high:"2",low:"0.5",close:"1.6"},
    {datetime:"not-a-date",open:"1",high:"2",low:"0.5",close:"1.5"}
  ]);
  assert.equal(result.candles.length, 1);
  assert.equal(result.duplicateTimestamps, 1);
  assert.equal(result.invalidRows, 1);
});

test("reports candle gaps and latest candle age", () => {
  const candles = [
    {time: 1800000000, open:1, high:2, low:1, close:2},
    {time: 1800000180, open:2, high:3, low:2, close:3}
  ];
  const quality = inspectCandleSeries(candles, 60, 1800000200);
  assert.equal(quality.gapCount, 1);
  assert.equal(quality.latestCandleAgeSeconds, 20);
  assert.equal(quality.estimatedClosedCandleLagSeconds, 0);
});


test("keeps unavailable volume distinct from reported zero", () => {
  const result = normalizeTwelveDataCandles([
    {datetime:"2026-12-08 10:00:00",open:"1",high:"2",low:"0.5",close:"1.5"},
    {datetime:"2026-12-08 10:01:00",open:"1.5",high:"2",low:"1",close:"1.8",volume:"0"}
  ]);
  assert.equal(result.candles[0].volume, null);
  assert.equal(result.candles[0].volumeStatus, "UNAVAILABLE");
  assert.equal(result.candles[1].volume, 0);
  assert.equal(result.candles[1].volumeStatus, "REPORTED_ZERO");
});

test("marks an old REST snapshot stale", () => {
  const candles = [{time:1800000000,open:1,high:2,low:1,close:2,volume:null}];
  const quality = inspectCandleSeries(candles,60,1800000300);
  assert.equal(quality.freshnessStatus,"STALE");
  assert.equal(quality.volumeUnavailableCount,1);
});
