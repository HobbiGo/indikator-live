function resolveSymbol(market,raw){const s=String(raw||"").trim().toUpperCase();if(!s)return null;
if(market==="METAL")return ["XAU","GOLD","XAUUSD","XAU/USD"].includes(s)?"OANDA:XAU_USD":["XAG","SILVER","XAGUSD","XAG/USD"].includes(s)?"OANDA:XAG_USD":null;
if(market==="CRYPTO"){const b=s.replace(/USDT$|USD$/,"");return /^[A-Z0-9]{2,15}$/.test(b)?"BINANCE:"+b+"USDT":null;}
if(market==="IDX")return null;return market==="US"&&/^[A-Z0-9.^_-]{1,15}$/.test(s)?s:null;}
module.exports=async function(req,res){if(req.method!=="GET"){res.setHeader("Allow","GET");return res.status(405).json({error:"Method not allowed"});}
const key=process.env.FINNHUB_API_KEY;if(!key)return res.status(503).json({error:"FINNHUB_API_KEY belum tersedia di Vercel Environment Variables."});
const market=String(req.query.market||"").toUpperCase(),symbol=String(req.query.symbol||"").toUpperCase(),providerSymbol=resolveSymbol(market,symbol);if(!providerSymbol)return res.status(422).json({error:"Finnhub belum menyediakan mapping quote untuk simbol ini.",provider:"Finnhub",symbol});
const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),9000);
try{const url=new URL("https://finnhub.io/api/v1/quote");url.searchParams.set("symbol",providerSymbol);url.searchParams.set("token",key);
const response=await fetch(url.toString(),{signal:controller.signal,headers:{Accept:"application/json"}}),data=await response.json().catch(()=>({}));
if(!response.ok||!Number.isFinite(Number(data.c))||Number(data.c)<=0)return res.status(response.status===429?429:502).json({error:"Finnhub tidak memberikan quote valid. Periksa akses paket dan simbol.",provider:"Finnhub",symbol:providerSymbol});
res.setHeader("Cache-Control","private, max-age=0, no-store");return res.status(200).json({provider:"Finnhub",symbol:providerSymbol,price:Number(data.c),change:Number.isFinite(Number(data.d))?Number(data.d):null,percentChange:Number.isFinite(Number(data.dp))?Number(data.dp):null,high:Number(data.h)||null,low:Number(data.l)||null,open:Number(data.o)||null,previousClose:Number(data.pc)||null,timestamp:Number(data.t)||null,fetchedAt:new Date().toISOString()});
}catch(error){return res.status(502).json({error:error&&error.name==="AbortError"?"Finnhub melewati batas waktu.":"Tidak dapat terhubung ke Finnhub.",provider:"Finnhub"});}finally{clearTimeout(timeout);}};