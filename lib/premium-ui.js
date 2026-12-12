// lib/premium-ui.js - PRODUCTION - VISUAL ONLY, TIDAK UBAH MESIN
// Hanya: tambah pill H1-H4 D1 kalau belum ada, panggil fungsi timeframe lama kalau ada.
(function(){
  if(window.__PREMIUM_UI) return; window.__PREMIUM_UI=true;
  var TFS=["M1","M5","M15","H1","H2","H3","H4","D1","W1"];
  function setTF(tf){
    try{
      if(window.setTimeframe) return window.setTimeframe(tf);
      if(window.changeTimeframe) return window.changeTimeframe(tf);
      if(window.setTF) return window.setTF(tf);
      window.__TF=tf; window.dispatchEvent(new CustomEvent("tf-change",{detail:{tf:tf}}));
    }catch(e){}
    document.querySelectorAll("[data-tf]").forEach(function(b){b.classList.toggle("active",b.dataset.tf===tf)});
  }
  function build(){
    var bar=document.querySelector(".tf-bar,.timeframes,.timeframe-bar,[data-tf-bar]");
    if(!bar){
      bar=document.createElement("div"); bar.className="tf-bar";
      var chart=document.querySelector("canvas,.chart,.chart-wrap")||document.body;
      chart.parentNode.insertBefore(bar,chart);
    }
    if(bar.querySelector("[data-tf]")) return;
    TFS.forEach(function(tf){
      var b=document.createElement("button"); b.textContent=tf; b.dataset.tf=tf;
      if(tf==="H1") b.classList.add("active");
      b.onclick=function(){setTF(tf)}; bar.appendChild(b);
    });
  }
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",build); else build();
})();
