const INTERVALS={"1m":"1min","5m":"5min","15m":"15min","1h":"1h","4h":"4h","1d":"1day"};
const INTERVAL_SECONDS={"1m":60,"5m":300,"15m":900,"1h":3600,"4h":14400,"1d":86400};

function resolveSymbol(market,raw){
  const s=String(raw||"").trim().toUpperCase();
  if(!s)return null;
  if(market==="METAL")return ["XAU","GOLD","XAUUSD","XAU/USD"].includes(s)?"XAU/USD":["XAG","SILVER","XAGUSD","XAG/USD"].includes(s)?"XAG/USD":null;
  if(market==="CRYPTO"){const b=s.replace(/USDT$|USD$/,"");return /^[A-Z0-9]{2,15}$/.test(b)?b+"/USD":null;}
  if(market==="IDX"){const c=s.replace(/\.JK$/,"");if(["JKSE","^JKSE","IHSG","COMPOSITE"].includes(c))return "COMPOSITE:XIDX";return /^[A-Z0-9]{2,12}$/.test(c)?c+":XIDX":null;}
  if(market==="US"&&/^[A-Z0-9.^_-]{1,15}$/.test(s))return s;
  return null;
}

function normalize(values){
  if(!Array.isArray(values))return [];
  return values.map(v=>{
    const time=Math.floor(Date.parse(v.datetime)/1000),open=Number(v.open),high=Number(v.high),low=Number(v.low),close=Number(v.close),volume=Number(v.volume);
    if(!Number.isFinite(time)||time<=0||![open,high,low,close].every(Number.isFinite)||open<=0||close<=0||low<=0||high<Math.max(open,close)||low>Math.min(open,close))return null;
    return {time,open,high,low,close,volume:Number.isFinite(volume)&&volume>0?volume:0};
  }).filter(Boolean).sort((a,b)=>a.time-b.time).slice(-600);
}

module.exports=async function(req,res){
  if(req.method!=="GET"){res.setHeader("Allow","GET");return res.status(405).json({error:"Method not allowed"});}
  const key=process.env.TWELVEDATA_API_KEY;
  if(!key)return res.status(503).json({error:"TWELVEDATA_API_KEY belum tersedia di Vercel Environment Variables."});
  const market=String(req.query.market||"").toUpperCase(),symbol=String(req.query.symbol||"").toUpperCase(),requestedInterval=String(req.query.interval||"1m").toLowerCase(),interval=INTERVALS[requestedInterval],intervalSeconds=INTERVAL_SECONDS[requestedInterval];
  if(!["METAL","CRYPTO","US","IDX"].includes(market)||!interval)return res.status(400).json({error:"Market atau interval tidak didukung."});
  const providerSymbol=resolveSymbol(market,symbol);
  if(!providerSymbol)return res.status(400).json({error:"Simbol tidak valid untuk market yang dipilih.",provider:"Twelve Data"});
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
  try{
    const url=new URL("https://api.twelvedata.com/time_series");
    url.searchParams.set("symbol",providerSymbol);
    url.searchParams.set("interval",interval);
    url.searchParams.set("outputsize","500");
    url.searchParams.set("timezone","UTC");
    const response=await fetch(url.toString(),{signal:controller.signal,headers:{Authorization:"apikey "+key,Accept:"application/json"}});
    const payload=await response.json().catch(()=>({}));
    if(!response.ok||payload.status==="error"||!Array.isArray(payload.values))return res.status(response.status===429?429:502).json({error:String(payload.message||"Twelve Data tidak mengembalikan histori OHLC. Periksa simbol, paket, dan kuota API.").slice(0,260),provider:"Twelve Data",symbol:providerSymbol,code:payload.code||null});
    const candles=normalize(payload.values);
    if(!candles.length)return res.status(502).json({error:"Twelve Data tidak mengembalikan candle OHLC valid.",provider:"Twelve Data",symbol:providerSymbol});
    const fetchedAt=new Date(),nowSeconds=Math.floor(fetchedAt.getTime()/1000),latest=candles[candles.length-1],latestCandleAgeSeconds=Math.max(0,nowSeconds-latest.time),latestCandleEnd=latest.time+intervalSeconds;
    const meta=payload.meta||{};
    res.setHeader("Cache-Control","private, max-age=0, no-store");
    return res.status(200).json({
      provider:"Twelve Data",
      providerType:"REST time_series",
      instrumentType:market==="METAL"?"spot metal pair":market==="CRYPTO"?"digital currency pair":market==="IDX"?"Indonesia-listed instrument":"US-listed instrument",
      ticker:providerSymbol,
      interval,
      requestedInterval,
      currency:meta.currency||null,
      exchangeName:meta.exchange||null,
      timezone:meta.timezone||"UTC",
      regularMarketPrice:latest.close,
      regularMarketTime:latest.time,
      fetchedAt:fetchedAt.toISOString(),
      dataQuality:{
        checkedAt:fetchedAt.toISOString(),
        timestampSemantics:"Candle timestamp is the candle start time in UTC.",
        intervalSeconds,
        latestCandleTimestamp:latest.time,
        latestCandleTimestampISO:new Date(latest.time*1000).toISOString(),
        latestCandleAgeSeconds,
        latestCandleIsForming:nowSeconds<latestCandleEnd,
        estimatedClosedCandleLagSeconds:Math.max(0,nowSeconds-latestCandleEnd),
        candleCount:candles.length,
        gapCount:candles.slice(1).filter((c,i)=>c.time-candles[i].time>intervalSeconds*1.5).length
      },
      candles
    });
  }catch(error){
    return res.status(502).json({error:error&&error.name==="AbortError"?"Twelve Data melewati batas waktu.":"Tidak dapat terhubung ke Twelve Data.",provider:"Twelve Data",symbol:providerSymbol});
  }finally{clearTimeout(timeout);}
};