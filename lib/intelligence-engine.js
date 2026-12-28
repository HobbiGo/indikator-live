(function(root,factory){
 const api=factory();
 if(typeof module!=="undefined"&&module.exports)module.exports=api;
 if(root)root.MarketIntelligence=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
 "use strict";
 const finite=n=>n!==null&&n!==undefined&&!(typeof n==="string"&&n.trim()==="")&&Number.isFinite(Number(n));
 const median=a=>{if(!a.length)return null;const s=[...a].sort((x,y)=>x-y),m=Math.floor(s.length/2);return s.length%2?s[m]:(s[m-1]+s[m])/2};
 function inspect(rows){
  const issues=[],seen=new Set();let missingVolume=0,valid=0,prev=null;const intervals=[];
  if(!Array.isArray(rows)||!rows.length)return {status:"NO_DATA",score:0,count:0,valid:0,gaps:0,missingVolume:0,issues:["Tidak ada candle"]};
  for(let i=0;i<rows.length;i++){
   const r=rows[i],nums=["open","high","low","close"];
   if(!r||!finite(r.time)||nums.some(k=>!finite(r[k]))){issues.push("Candle "+i+": nilai waktu/OHLC tidak valid");continue}
   const t=Number(r.time),o=Number(r.open),h=Number(r.high),l=Number(r.low),c=Number(r.close);
   if(seen.has(t)){issues.push("Timestamp duplikat");continue}seen.add(t);
   if(h<Math.max(o,c,l)||l>Math.min(o,c,h)){issues.push("Rentang OHLC tidak konsisten");continue}
   if(prev!==null&&t<=prev)issues.push("Urutan waktu tidak kronologis");
   if(prev!==null&&t>prev) intervals.push(t-prev)
   prev=t;valid++;
   if(r.volume===null||r.volume===undefined||r.volume===""||!finite(r.volume)||Number(r.volume)<0)missingVolume++;
  }
  if(valid!==rows.length)issues.push("Ada candle yang tidak lolos validasi");
  const typicalInterval=median(intervals);const gaps=typicalInterval===null?0:intervals.filter(d=>d>typicalInterval*1.5).length;
  const score=Math.max(0,Math.round(100*(valid/rows.length)-(gaps/Math.max(1,rows.length))*100));
  const status=issues.length?"CHECK_REQUIRED":missingVolume?"PARTIAL_DATA":"STRUCTURE_OK";
  return {status,score,count:rows.length,valid,gaps,missingVolume,volumeCoverage:Math.round(100*(rows.length-missingVolume)/rows.length),issues:[...new Set(issues)].slice(0,8)};
 }
 function analyze(rows,technical){
  rows=Array.isArray(rows)?rows:[];
  const quality=inspect(rows),closes=rows.map(r=>Number(r.close)).filter(Number.isFinite);
  const returns=[];for(let i=1;i<closes.length;i++)if(closes[i-1]!==0)returns.push((closes[i]/closes[i-1])-1);
  const recent=returns.slice(-30),baseline=returns.slice(-150,-30);
  const mean=recent.length?recent.reduce((s,x)=>s+x,0)/recent.length:null;
  const dispersion=recent.length?Math.sqrt(recent.reduce((s,x)=>s+(x-mean)**2,0)/recent.length):null;
  const baselineMean=baseline.length?baseline.reduce((s,x)=>s+x,0)/baseline.length:null;
  const baselineDispersion=baseline.length?Math.sqrt(baseline.reduce((s,x)=>s+(x-baselineMean)**2,0)/baseline.length):null;
  const volatilityRatio=dispersion!==null&&baselineDispersion>0?dispersion/baselineDispersion:null;
  const ema20=technical&&technical.ema20?technical.ema20.at(-1):null;
  const ema50=technical&&technical.ema50?technical.ema50.at(-1):null;
  const last=closes.at(-1);
  let regime="Riwayat belum cukup",explanation="Diperlukan data historis yang lebih panjang.";
  if(closes.length>=50&&ema20!==null&&ema50!==null&&dispersion!==null){
   const spread=Math.abs(ema20-ema50)/(Math.abs(last)||1);
   if(volatilityRatio!==null&&volatilityRatio>1.5){regime="Volatilitas relatif meningkat";explanation="Sebaran return 30 candle terakhir lebih besar daripada periode pembanding sebelumnya."}
   else if(volatilityRatio!==null&&volatilityRatio<0.65){regime="Volatilitas relatif menurun";explanation="Sebaran return 30 candle terakhir lebih kecil daripada periode pembanding sebelumnya."}
   else if(spread<0.0015){regime="Pola relatif mendatar";explanation="EMA 20 dan EMA 50 berdekatan; struktur historis pada sampel ini relatif mendatar."}
   else {regime="Pola tren teramati";explanation="EMA 20 dan EMA 50 terpisah; ini deskripsi pola historis, bukan prediksi arah berikutnya."}
  }
  const deviations=returns.slice(-60),center=median(deviations),mad=median(deviations.map(x=>Math.abs(x-center)));
  const anomalies=[];
  if(mad!==null&&mad>0)deviations.forEach((v,i)=>{const robustZ=.6745*(v-center)/mad;if(Math.abs(robustZ)>=4)anomalies.push({index:Math.max(1,rows.length-deviations.length+i),robustZ:Number(robustZ.toFixed(2)),kind:"return_outlier"})});
  const volumes=rows.slice(-30).map(r=>r.volume).filter(v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v))&&Number(v)>=0).map(Number);
  const volMedian=median(volumes),volumeRatio=volMedian>0&&volumes.length?volumes.at(-1)/volMedian:null;
  return {quality,regime,explanation,observations:{returnSamples:returns.length,realizedVolatility:dispersion,volatilityRatio,meanReturn:mean,returnDispersion:dispersion,volumeMedian:volMedian,latestVolumeRatio:volumeRatio,volumeSamples:volumes.length,volumeCoverage:Math.round(100*volumes.length/Math.max(1,rows.slice(-30).length))},anomalies:anomalies.slice(-8),scope:"Deskripsi statistik historis; bukan prediksi atau instruksi transaksi."};
 }
 function evaluate(actual,predicted){
  if(!Array.isArray(actual)||!Array.isArray(predicted)||actual.length!==predicted.length||!actual.length)throw new Error("Pasangan data aktual dan estimasi harus sama panjang dan tidak kosong");
  const pairs=actual.map((a,i)=>[Number(a),Number(predicted[i])]).filter(p=>p.every(Number.isFinite));
  if(!pairs.length)throw new Error("Tidak ada pasangan numerik valid");
  const errors=pairs.map(([a,p])=>p-a),mae=errors.reduce((s,e)=>s+Math.abs(e),0)/errors.length;
  const rmse=Math.sqrt(errors.reduce((s,e)=>s+e*e,0)/errors.length);
  return {samples:pairs.length,mae,rmse,warning:"Metrik evaluasi historis tidak menjamin performa di masa depan."};
 }
 return {inspect,analyze,evaluate};
});
