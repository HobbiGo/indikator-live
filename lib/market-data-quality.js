function normalizeTwelveDataCandles(values) {
  const rows = Array.isArray(values) ? values : [];
  const seen = new Set();
  let invalidRows = 0, duplicateTimestamps = 0;
  const candles = [];
  for (const row of rows) {
    const rawDatetime = String(row && row.datetime || "").trim();
    const utcDatetime = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(rawDatetime) ? rawDatetime.replace(" ","T")+"Z" : rawDatetime;
    const time = Math.floor(Date.parse(utcDatetime)/1000);
    const open = Number(row && row.open), high = Number(row && row.high), low = Number(row && row.low), close = Number(row && row.close);
    const rawVolume = row && row.volume;
    const volume = rawVolume === null || rawVolume === undefined || String(rawVolume).trim() === "" ? null : Number(rawVolume);
    if (!Number.isFinite(time) || time <= 0 || time > Math.floor(Date.now()/1000)+60 ||
        ![open,high,low,close].every(Number.isFinite) || open<=0 || high<=0 || low<=0 || close<=0 ||
        high<Math.max(open,close,low) || low>Math.min(open,close,high)) { invalidRows++; continue; }
    if (seen.has(time)) { duplicateTimestamps++; continue; }
    seen.add(time);
    candles.push({time,open,high,low,close,volume:Number.isFinite(volume)&&volume>=0?volume:null,
      volumeStatus:Number.isFinite(volume)&&volume>=0?(volume===0?"REPORTED_ZERO":"REPORTED"):"UNAVAILABLE"});
  }
  candles.sort((a,b)=>a.time-b.time);
  return {candles:candles.slice(-600),invalidRows,duplicateTimestamps};
}

function inspectCandleSeries(candles, intervalSeconds, nowSeconds) {
  const list=Array.isArray(candles)?candles:[];
  const gaps=[];
  for(let i=1;i<list.length;i++){
    const delta=list[i].time-list[i-1].time;
    if(delta>intervalSeconds*1.5)gaps.push({from:list[i-1].time,to:list[i].time,missingIntervals:Math.max(1,Math.floor(delta/intervalSeconds)-1)});
  }
  const latest=list[list.length-1]||null;
  const latestCandleAgeSeconds=latest?Math.max(0,nowSeconds-latest.time):null;
  const latestCandleEnd=latest?latest.time+intervalSeconds:null;
  const staleAfterSeconds=intervalSeconds*3;
  const freshnessStatus=!latest?"NO_DATA":latestCandleAgeSeconds>staleAfterSeconds?"STALE":"RECENT_REST_SNAPSHOT";
  const volumeAvailableCount=list.filter(c=>Number.isFinite(c.volume)).length;
  const volumeUnavailableCount=list.length-volumeAvailableCount;
  return {
    checkedAt:new Date(nowSeconds*1000).toISOString(),
    timestampSemantics:"Candle timestamp is the candle start time in UTC.",
    intervalSeconds,
    latestCandleTimestamp:latest?latest.time:null,
    latestCandleTimestampISO:latest?new Date(latest.time*1000).toISOString():null,
    latestCandleEndTimestamp:latest?latestCandleEnd:null,
    latestCandleEndTimestampISO:latest?new Date(latestCandleEnd*1000).toISOString():null,
    latestCandleAgeSeconds,
    latestCandleIsForming:latest?nowSeconds<latestCandleEnd:false,
    candleStatus:!latest?"NO_DATA":nowSeconds<latestCandleEnd?"FORMING":"CLOSED",
    freshnessStatus,
    staleAfterSeconds,
    volumeAvailableCount,
    volumeUnavailableCount,
    volumeStatus:!list.length?"NO_DATA":volumeUnavailableCount?"PARTIAL":"COMPLETE",
    ohlcStatus:!list.length?"NO_DATA":"VALIDATED",
    estimatedClosedCandleLagSeconds:latest?Math.max(0,nowSeconds-latestCandleEnd):null,
    candleCount:list.length,
    gapCount:gaps.length,
    gaps:gaps.slice(-20)
  };
}
module.exports={normalizeTwelveDataCandles,inspectCandleSeries};
