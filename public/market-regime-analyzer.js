(function(root){
  "use strict";
  function ema(values, period){
    if(values.length<period)return null;
    const k=2/(period+1);
    let v=values.slice(0,period).reduce((a,b)=>a+b,0)/period;
    for(let i=period;i<values.length;i++)v=values[i]*k+v*(1-k);
    return v;
  }
  function rsi(values,period=14){
    if(values.length<=period)return null;
    let gain=0,loss=0;
    for(let i=1;i<=period;i++){const d=values[i]-values[i-1];gain+=Math.max(d,0);loss+=Math.max(-d,0);}
    gain/=period;loss/=period;
    for(let i=period+1;i<values.length;i++){const d=values[i]-values[i-1];gain=(gain*(period-1)+Math.max(d,0))/period;loss=(loss*(period-1)+Math.max(-d,0))/period;}
    if(loss===0)return gain===0?50:100;
    return 100-100/(1+gain/loss);
  }
  function macdHistogram(values){
    if(values.length<35)return null;
    const fast=ema(values,12),slow=ema(values,26);
    if(fast===null||slow===null)return null;
    const line=[];
    for(let i=25;i<values.length;i++){
      const f=ema(values.slice(0,i+1),12),s=ema(values.slice(0,i+1),26);
      if(f!==null&&s!==null)line.push(f-s);
    }
    if(line.length<9)return null;
    const signal=ema(line,9);
    return signal===null?null:line[line.length-1]-signal;
  }
  function atr(rows,period=14){
    if(rows.length<period+1)return null;
    const tr=[];
    for(let i=1;i<rows.length;i++){const p=rows[i-1].close,c=rows[i];tr.push(Math.max(c.high-c.low,Math.abs(c.high-p),Math.abs(c.low-p)));}
    return tr.slice(-period).reduce((a,b)=>a+b,0)/period;
  }
  function analyze(input,meta){
    const rows=Array.isArray(input)?input.filter(c=>c&&[c.time,c.open,c.high,c.low,c.close].every(Number.isFinite)&&c.open>0&&c.high>=Math.max(c.open,c.close,c.low)&&c.low<=Math.min(c.open,c.close,c.high)): [];
    if(rows.length<50)return {ready:false,state:"DATA BELUM CUKUP",message:"Minimal 50 candle valid diperlukan untuk observasi multi-indikator.",markers:[]};
    for(let i=1;i<rows.length;i++)if(rows[i].time<=rows[i-1].time)return {ready:false,state:"URUTAN DATA TIDAK VALID",message:"Timestamp candle harus unik dan berurutan.",markers:[]};
    const closes=rows.map(c=>c.close),last=rows[rows.length-1];
    const e20=ema(closes,20),e50=ema(closes,50),r=rsi(closes),m=macdHistogram(closes),a=atr(rows);
    const prev=rows.slice(-6,-1),priorHigh=Math.max(...prev.map(c=>c.high)),priorLow=Math.min(...prev.map(c=>c.low));
    const structure=last.high>priorHigh&&last.low>priorLow?"higher":last.high<priorHigh&&last.low<priorLow?"lower":"mixed";
    const parts=[
      {name:"EMA 20 vs EMA 50",bull:e20!==null&&e50!==null&&e20>e50,bear:e20!==null&&e50!==null&&e20<e50,detail:e20===null||e50===null?"N/A":e20>e50?"EMA20 di atas EMA50":e20<e50?"EMA20 di bawah EMA50":"EMA berimpit",valid:e20!==null&&e50!==null,weight:2},
      {name:"Close vs EMA20",bull:e20!==null&&last.close>e20,bear:e20!==null&&last.close<e20,detail:e20===null?"N/A":last.close>e20?"Close di atas EMA20":last.close<e20?"Close di bawah EMA20":"Close dekat EMA20",valid:e20!==null,weight:1},
      {name:"RSI(14)",bull:r!==null&&r>55,bear:r!==null&&r<45,detail:r===null?"N/A":"RSI "+r.toFixed(1),valid:r!==null,weight:1},
      {name:"MACD histogram",bull:m!==null&&m>0,bear:m!==null&&m<0,detail:m===null?"N/A":m>0?"Histogram positif":m<0?"Histogram negatif":"Histogram mendatar",valid:m!==null,weight:1},
      {name:"Struktur candle",bull:structure==="higher",bear:structure==="lower",detail:structure==="higher"?"High/low meningkat":structure==="lower"?"High/low menurun":"Struktur campuran",valid:true,weight:1}
    ];
    let bull=0,bear=0,available=0;
    for(const p of parts){if(p.valid)available+=p.weight;if(p.bull)bull+=p.weight;if(p.bear)bear+=p.weight;}
    const score=available?Math.round(50+(bull-bear)/(2*available)*100):50;
    const conflict=bull>0&&bear>0&&Math.abs(bull-bear)<=1;
    let state="NEUTRAL / MIXED";
    if(available<4)state="DATA TERBATAS";
    else if(!conflict&&score>=65)state="BULLISH OBSERVATION";
    else if(!conflict&&score<=35)state="BEARISH OBSERVATION";
    const q=meta||{};
    const quality=q.integrityStatus==="CHECKED"?"Struktur data diperiksa":q.integrityStatus?"Status integritas: "+q.integrityStatus:"Status integritas belum dikonfirmasi";
    const reasons=parts.map(p=>({name:p.name,detail:p.detail,weight:p.weight,available:p.valid}));
    const marker=state==="BULLISH OBSERVATION"?{time:last.time,position:"belowBar",color:"#31c48d",shape:"arrowUp",text:"Bullish"}:
      state==="BEARISH OBSERVATION"?{time:last.time,position:"aboveBar",color:"#ef737d",shape:"arrowDown",text:"Bearish"}:null;
    return {ready:true,state,score,confidence:available?Math.round(Math.max(bull,bear)/available*100):0,bull,bear,available,parts:reasons,quality,atr:a,markers:marker?[marker]:[],note:"Klasifikasi historis-edukatif dari candle tertutup; bukan rekomendasi atau instruksi transaksi."};
  }
  root.MarketRegimeAnalyzer={analyze};
})(typeof window!=="undefined"?window:globalThis);
