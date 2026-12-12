// lib/premium-ui.js V2 - RESTYLE LANGSUNG VIA JS (paling kuat, kalahkan <style> lama)
// VISUAL ONLY - TIDAK UBAH MESIN / TICK / CANDLE
(function(){
  if(window.__PREMIUM_V2) return; window.__PREMIUM_V2=true;
  function paint(){
    try{
      document.body.style.background="#04070f";
      document.body.style.color="#e8f6ff";
      document.body.style.fontFamily="Inter,system-ui,sans-serif";
      // Semua panel / card / div utama jadi kaca premium
      document.querySelectorAll("div,section,main,article,aside").forEach(function(el){
        if(el.className && /debug|panel|card|box|widget|section|plan|execution|indicator/i.test(el.className+" "+(el.id||""))){
          el.style.background="rgba(8,15,30,.88)";
          el.style.border="1px solid rgba(34,211,238,.28)";
          el.style.borderRadius="16px";
          el.style.boxShadow="0 10px 30px rgba(0,0,0,.35)";
        }
      });
      // Header jadi glass + garis gold
      var h=document.querySelector("header")||document.querySelector("h1");
      if(h){ h.style.background="linear-gradient(180deg,rgba(10,20,38,.95),rgba(4,7,15,.95))"; h.style.border="1px solid rgba(34,211,238,.3)"; h.style.borderRadius="16px"; }
      // Tombol timeframe
      document.querySelectorAll("button,select").forEach(function(b){
        if(/^(M1|M5|M15|H1|H2|H3|H4|D1|W1|1M|1H|4H|1D)$/.test((b.textContent||"").trim())){
          b.style.background="rgba(255,255,255,.07)"; b.style.color="#d8f6ff"; b.style.border="1px solid rgba(34,211,238,.35)"; b.style.borderRadius="999px"; b.style.padding="8px 14px"; b.style.fontWeight="700";
        }
      });
      // Bar timeframe H1-H4 D1 - tambah kalau belum ada
      if(!document.querySelector(".tf-bar")){
        var bar=document.createElement("div"); bar.className="tf-bar";
        bar.style.cssText="display:flex;gap:8px;flex-wrap:nowrap;overflow-x:auto;padding:10px;background:rgba(10,20,38,.95);border:1px solid #22d3ee;border-radius:999px;margin:10px 0";
        ["M1","M5","M15","H1","H2","H3","H4","D1","W1"].forEach(function(tf){
          var b=document.createElement("button"); b.textContent=tf; b.dataset.tf=tf;
          b.style.cssText="background:#0e2238;color:#a5f3fc;border:1px solid #164e63;border-radius:999px;padding:8px 14px;font-weight:700;min-width:52px;cursor:pointer";
          if(tf==="H1"){ b.style.background="#22d3ee"; b.style.color="#04121a"; b.style.boxShadow="0 0 16px #22d3ee"; }
          b.onclick=function(){
            document.querySelectorAll(".tf-bar button").forEach(function(x){x.style.background="#0e2238";x.style.color="#a5f3fc";x.style.boxShadow="none"});
            b.style.background="#22d3ee"; b.style.color="#04121a"; b.style.boxShadow="0 0 16px #22d3ee";
            try{
              if(window.setTimeframe) window.setTimeframe(tf);
              else if(window.changeTimeframe) window.changeTimeframe(tf);
              else window.dispatchEvent(new CustomEvent("tf-change",{detail:{tf:tf}}));
            }catch(e){}
          };
          bar.appendChild(b);
        });
        var anchor=document.querySelector("canvas")||document.body.firstChild;
        (anchor.parentNode||document.body).insertBefore(bar, anchor);
      }
    }catch(e){}
  }
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",function(){paint(); setTimeout(paint,800); setTimeout(paint,2000);});
  else { paint(); setTimeout(paint,800); setTimeout(paint,2000); }
})();
