function resolveTwelveDataSymbol(market,raw){
 const s=String(raw||"").trim().toUpperCase();if(!s)return null;
 if(market==="METAL")return ["XAU","GOLD","XAUUSD","XAU/USD"].includes(s)?"XAU/USD":["XAG","SILVER","XAGUSD","XAG/USD"].includes(s)?"XAG/USD":null;
 if(market==="CRYPTO"){const b=s.replace(/USDT$|USD$/,"");return /^[A-Z0-9]{2,15}$/.test(b)?b+"/USD":null;}
 if(market==="IDX"){const c=s.replace(/\.JK$/,"");if(["JKSE","^JKSE","IHSG","COMPOSITE"].includes(c))return "COMPOSITE:XIDX";return /^[A-Z0-9]{2,12}$/.test(c)?c+":XIDX":null;}
 return null;
}
module.exports=async function(req,res){
 const origin=String(req.headers.origin||"");
 if(origin==="https://hobbigo.github.io"){res.setHeader("Access-Control-Allow-Origin",origin);res.setHeader("Vary","Origin");}
 res.setHeader("Access-Control-Allow-Methods","GET, OPTIONS");res.setHeader("Access-Control-Allow-Headers","Accept, Content-Type");
 if(req.method==="OPTIONS")return res.status(204).end();
 if(req.method!=="GET"){res.setHeader("Allow","GET");return res.status(405).json({error:"Method not allowed"});}
 const market=String(req.query.market||"").toUpperCase(),symbol=String(req.query.symbol||"").toUpperCase();
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),9000);
 try{
  if(market==="US"){
   const key=process.env.FINNHUB_API_KEY;if(!key)return res.status(503).json({error:"FINNHUB_API_KEY belum tersedia di Vercel Environment Variables."});
   if(!/^[A-Z0-9.^_-]{1,15}$/.test(symbol))return res.status(400).json({error:"Simbol saham US tidak valid."});
   const url=new URL("https://finnhub.io/api/v1/quote");url.searchParams.set("symbol",symbol);url.searchParams.set("token",key);
   const response=await fetch(url.toString(),{signal:controller.signal,headers:{Accept:"application/json"}}),data=await response.json().catch(()=>({}));
   if(!response.ok||!Number.isFinite(Number(data.c))||Number(data.c)<=0)return res.status(response.status===429?429:502).json({error:"Finnhub tidak memberikan quote saham US valid. Periksa akses paket dan simbol.",provider:"Finnhub",symbol});
   res.setHeader("Cache-Control","private, max-age=0, no-store");
   return res.status(200).json({provider:"Finnhub",quoteLabel:"Finnhub quote",dataDelay:"Finnhub plan dependent",symbol,price:Number(data.c),change:Number.isFinite(Number(data.d))?Number(data.d):null,percentChange:Number.isFinite(Number(data.dp))?Number(data.dp):null,high:Number(data.h)||null,low:Number(data.l)||null,open:Number(data.o)||null,previousClose:Number(data.pc)||null,timestamp:Number(data.t)||null,fetchedAt:new Date().toISOString()});
  }
  const key=process.env.TWELVEDATA_API_KEY;if(!key)return res.status(503).json({error:"TWELVEDATA_API_KEY belum tersedia di Vercel Environment Variables."});
  if(!["METAL","CRYPTO","IDX"].includes(market))return res.status(400).json({error:"Market tidak didukung."});
  const providerSymbol=resolveTwelveDataSymbol(market,symbol);if(!providerSymbol)return res.status(422).json({error:"Simbol belum memiliki mapping quote Twelve Data.",provider:"Twelve Data"});
  const url=new URL("https://api.twelvedata.com/quote");url.searchParams.set("symbol",providerSymbol);url.searchParams.set("interval","1min");url.searchParams.set("timezone","UTC");
  const response=await fetch(url.toString(),{signal:controller.signal,headers:{Authorization:"apikey "+key,Accept:"application/json"}}),data=await response.json().catch(()=>({}));
  const price=Number(data.close||data.price);
  const parsedTime=Number(data.timestamp)||Math.floor(Date.parse(data.datetime||"")/1000);
  if(!response.ok||data.status==="error"||!Number.isFinite(price)||price<=0)return res.status(response.status===429?429:502).json({error:String(data.message||"Twelve Data tidak memberikan quote valid beserta harga penutupan terakhir.").slice(0,240),provider:"Twelve Data",symbol:providerSymbol});
  res.setHeader("Cache-Control","private, max-age=0, no-store");
  return res.status(200).json({provider:"Twelve Data",quoteLabel:market==="IDX"?"Twelve Data exchange quote (EOD/plan dependent)":"Twelve Data market quote",dataDelay:market==="IDX"?"Exchange/session and plan dependent":"Provider plan and market dependent",symbol:providerSymbol,price,change:Number.isFinite(Number(data.change))?Number(data.change):null,percentChange:Number.isFinite(Number(data.percent_change))?Number(data.percent_change):null,timestamp:Number.isFinite(parsedTime)&&parsedTime>0?parsedTime:null,datetime:data.datetime||null,exchange:data.exchange||data.exchange_timezone||null,fetchedAt:new Date().toISOString()});
 }catch(error){return res.status(502).json({error:error&&error.name==="AbortError"?"Permintaan quote melewati batas waktu.":"Tidak dapat mengambil quote pasar.",provider:market==="US"?"Finnhub":"Twelve Data"});}
 finally{clearTimeout(timeout);}
};