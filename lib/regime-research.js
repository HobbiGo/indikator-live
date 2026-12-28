(function(root,factory){const api=factory();if(typeof module!=="undefined"&&module.exports)module.exports=api;if(root)root.RegimeResearch=api;})(typeof globalThis!=="undefined"?globalThis:this,function(){
 "use strict";
 const median=a=>{const s=[...a].sort((x,y)=>x-y);return s.length?s[Math.floor(s.length/2)]:null};
 function features(rows,windowSize=20){
  const out=[];
  if(!Array.isArray(rows)||!Number.isInteger(windowSize)||windowSize<3)return out;
  for(let i=windowSize;i<rows.length;i++){
   const w=rows.slice(i-windowSize,i),rets=[];
   for(let j=1;j<w.length;j++)if(Number.isFinite(w[j-1].close)&&w[j-1].close>0&&Number.isFinite(w[j].close))rets.push(w[j].close/w[j-1].close-1);
   if(rets.length<windowSize-1)continue;
   const mean=rets.reduce((a,b)=>a+b,0)/rets.length;
   const vol=Math.sqrt(rets.reduce((a,b)=>a+(b-mean)**2,0)/rets.length);
   const range=w.map(x=>(x.high-x.low)/(Math.abs(x.close)||1)).filter(Number.isFinite);
   const volumes=w.map(x=>x.volume).filter(v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v))&&Number(v)>=0).map(Number);
   // Volume remains a separate descriptive observation. It is never imputed as zero or mixed into clustering.
   out.push({time:rows[i-1].time,x:[vol,median(range)],medianReportedVolume:median(volumes),index:i-1,volumeSamples:volumes.length,volumeCoverage:volumes.length/windowSize});
  }return out;
 }
 function scaleFit(samples){const d=samples[0].x.length,mu=[],sd=[];for(let j=0;j<d;j++){const a=samples.map(x=>x.x[j]);const m=a.reduce((s,v)=>s+v,0)/a.length;const v=Math.sqrt(a.reduce((s,z)=>s+(z-m)**2,0)/a.length)||1;mu.push(m);sd.push(v)}return {mu,sd}}
 const norm=(x,s)=>x.map((v,i)=>(v-s.mu[i])/s.sd[i]);
 const dist=(a,b)=>Math.sqrt(a.reduce((s,v,i)=>s+(v-b[i])**2,0));
 function fit(samples,k=3,iterations=40){
  if(!Array.isArray(samples)||samples.length<k*4)throw new Error("Sampel historis terlalu sedikit untuk clustering");
  const dimensions=samples[0]?.x?.length;
  if(!Number.isInteger(k)||k<2||!Number.isInteger(dimensions)||dimensions!==2||samples.some(s=>!s||!Array.isArray(s.x)||s.x.length!==dimensions||s.x.some(v=>!Number.isFinite(v))))throw new Error("Fitur clustering tidak valid");
  const scale=scaleFit(samples),z=samples.map(x=>norm(x.x,scale)),centers=[];
  for(let c=0;c<k;c++)centers.push([...z[Math.floor(c*(z.length-1)/(k-1||1))]]);
  for(let it=0;it<iterations;it++){
   const groups=Array.from({length:k},()=>[]);
   z.forEach(x=>{let b=0,bd=Infinity;centers.forEach((c,j)=>{const d=dist(x,c);if(d<bd){bd=d;b=j}});groups[b].push(x)});
   groups.forEach((g,j)=>{if(g.length)centers[j]=centers[j].map((_,q)=>g.reduce((s,x)=>s+x[q],0)/g.length)});
  }
  return {scale,centers,k,dimensions};
 }
 function assign(samples,model){return samples.map(s=>{const x=norm(s.x,model.scale);let label=0,best=Infinity;model.centers.forEach((c,i)=>{const d=dist(x,c);if(d<best){best=d;label=i}});return {time:s.time,index:s.index,cluster:label,distance:best}})}
 function walkForward(rows,{windowSize=20,k=3,minTrain=120,testSize=40,step=40}={}){
  const all=features(rows,windowSize),folds=[];
  for(let start=minTrain;start+testSize<=all.length;start+=step){
   const train=all.slice(0,start),test=all.slice(start,start+testSize);
   let model,labels;try{model=fit(train,k);labels=assign(test,model)}catch(error){continue}
   const counts=Array(k).fill(0);labels.forEach(x=>counts[x.cluster]++);
   folds.push({trainSamples:train.length,testSamples:test.length,testStart:test[0].time,testEnd:test.at(-1).time,clusterCounts:counts,meanDistance:labels.reduce((s,x)=>s+x.distance,0)/labels.length,volumeCoverage:Math.round(test.reduce((s,x)=>s+x.volumeCoverage,0)/test.length*100)});
  }
  return {method:"Expanding-window unsupervised regime clustering",folds,features:["rolling return dispersion","median candle range ratio"],volumeNote:"Volume is reported separately only when supplied by the provider; it is not imputed or used as a clustering feature.",scope:"Pengelompokan deskriptif historis; tidak memprediksi harga, arah, atau keputusan transaksi."};
 }
 function explain(result){
  if(!result||!result.folds.length)return {status:"INSUFFICIENT_HISTORY",text:"Riwayat belum cukup untuk evaluasi walk-forward."};
  const ds=result.folds.map(f=>f.meanDistance),avg=ds.reduce((a,b)=>a+b,0)/ds.length;
  return {status:"RESEARCH_ONLY",text:"Model mengelompokkan karakteristik volatilitas dan rentang candle historis. Jarak rata-rata out-of-sample "+avg.toFixed(3)+"; angka lebih besar berarti sampel uji makin berbeda dari pusat kelompok pelatihan. Ini bukan ukuran akurasi prediksi.",folds:result.folds.length};
 }
 return {features,fit,assign,walkForward,explain};
});