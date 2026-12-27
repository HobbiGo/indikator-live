(function(root,factory){
 const api=factory();
 if(typeof module!=="undefined"&&module.exports)module.exports=api;
 if(root)root.MarketAnalysis=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
 function ema(values,period){
  const out=Array(values.length).fill(null);if(values.length<period)return out;
  let prev=values.slice(0,period).reduce((a,b)=>a+b,0)/period;out[period-1]=prev;const k=2/(period+1);
  for(let i=period;i<values.length;i++){prev=values[i]*k+prev*(1-k);out[i]=prev;}return out;
 }
 function wilder(values,period){
  if(values.length<period)return null;let avg=values.slice(0,period).reduce((a,b)=>a+b,0)/period;
  for(let i=period;i<values.length;i++)avg=(avg*(period-1)+values[i])/period;return avg;
 }
 function rsi(closes,period=14){
  if(closes.length<=period)return null;const gains=[],losses=[];
  for(let i=1;i<closes.length;i++){const d=closes[i]-closes[i-1];gains.push(Math.max(0,d));losses.push(Math.max(0,-d));}
  const gain=wilder(gains,period),loss=wilder(losses,period);if(gain===null||loss===null)return null;
  if(gain===0&&loss===0)return 50;if(loss===0)return 100;if(gain===0)return 0;return 100-100/(1+gain/loss);
 }
 function atr(rows,period=14){
  if(rows.length<=period)return null;const tr=[];
  for(let i=1;i<rows.length;i++){const c=rows[i],p=rows[i-1];tr.push(Math.max(c.high-c.low,Math.abs(c.high-p.close),Math.abs(c.low-p.close)));}
  return wilder(tr,period);
 }
 function calculate(rows){
  rows=Array.isArray(rows)?rows:[];const closes=rows.map(x=>Number(x.close)),ema20=ema(closes,20),ema50=ema(closes,50);
  const last=closes.length?closes[closes.length-1]:null,e20=ema20.length?ema20[ema20.length-1]:null,e50=ema50.length?ema50[ema50.length-1]:null;
  let trend="Riwayat belum cukup";if(e20!==null&&e50!==null&&last!==null){if(e20>e50&&last>e20)trend="Kecenderungan historis naik";else if(e20<e50&&last<e20)trend="Kecenderungan historis turun";else trend="Campuran / konsolidasi";}
  return {ema20,ema50,rsi14:rsi(closes,14),atr14:atr(rows,14),trend,lastClose:last,candleCount:rows.length};
 }
 return {ema,rsi,atr,calculate};
});