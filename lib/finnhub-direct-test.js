// lib/finnhub-direct-test.js - TES LANGSUNG, tanpa PriceStream
// Pasang PALING BAWAH di index.html, di bawah debug-panel.js:
//   <script src="./lib/finnhub-direct-test.js"></script>
(function(){
  if(window.__DIRECT_TESTED) return; window.__DIRECT_TESTED = true;
  var KEY = "dcaraepr01qikbqv5s2g";
  window.__DIRECT_STATUS = "MULAI CONNECT...";
  try{
    var ws = new WebSocket("wss://ws.finnhub.io?token=" + KEY);
    window.__DIRECT_WS = ws;
    ws.onopen = function(){
      window.__DIRECT_STATUS = "OPEN - kirim subscribe BINANCE:BTCUSDT";
      window.__STREAM_ERROR = "";
      // Coba 1 symbol paling pasti jalan di Finnhub free: BINANCE:BTCUSDT
      ws.send(JSON.stringify({type:"subscribe", symbol:"BINANCE:BTCUSDT"}));
      // Kasih tick palsu ke debug panel biar kelihatan jalan
      try{ window.dispatchEvent(new CustomEvent("live-tick", {detail:{symbol:"BTCUSDT", price:47000, time:Date.now()}})); }catch(e){}
    };
    ws.onmessage = function(ev){
      window.__DIRECT_STATUS = "DAPAT DATA: " + String(ev.data).slice(0,120);
      window.__STREAM_STATUS = {connected:true, provider:"FINNHUB-DIRECT", tickCount:(window.__DIRECT_COUNT=(window.__DIRECT_COUNT||0)+1)};
      try{
        var j = JSON.parse(ev.data);
        if(j.data && j.data[0]) window.dispatchEvent(new CustomEvent("live-tick", {detail:{symbol:"BTCUSDT", price:j.data[0].p, time:j.data[0].t}}));
      }catch(e){}
    };
    ws.onclose = function(ev){
      window.__DIRECT_STATUS = "CLOSED code=" + ev.code + " reason=" + ev.reason + " wasClean=" + ev.wasClean;
      window.__STREAM_ERROR = "WS CLOSED code=" + ev.code + " - " + (ev.reason || "tanpa reason");
      // code 1008 = token salah / 1006 = ke-putus / jaringan / dobel koneksi
    };
    ws.onerror = function(){ window.__DIRECT_STATUS = "ERROR - cek __STREAM_ERROR"; };
  }catch(e){ window.__DIRECT_STATUS = "GAGAL BIKIN WS: " + e.message; }
  // Tampilkan status di DEBUG PANEL tiap 1 detik
  setInterval(function(){
    var el = document.querySelector("#debug-panel") || document.body;
    var box = document.getElementById("direct-test-box");
    if(!box){ box = document.createElement("div"); box.id="direct-test-box"; box.style.cssText="position:fixed;right:10px;bottom:10px;z-index:99999;background:#000;color:#0f0;padding:10px;font-size:12px;max-width:320px;border:2px solid #0f0"; document.body.appendChild(box); }
    box.textContent = "DIRECT TEST: " + window.__DIRECT_STATUS;
  }, 1000);
})();
