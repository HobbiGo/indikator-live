// lib/stream-start.js — STARTER STREAM (wajib, biar market-data.js jalan)
// Cara pasang di index.html, urutannya HARUS gini:
//   <script src="./lib/market-data.js"></script>
//   <script src="./lib/stream-start.js"></script>
//   <script src="./lib/debug-panel.js"></script>
//   </body>
//
// PENTING: ganti ISI_FINNHUB_KEY_DISINI dengan Finnhub key kamu yang sama
// seperti yang dipakai sebelumnya di index.html / Vercel.
// Kalau key kosong, stream tidak akan connect dan DEBUG PANEL tetap BELUM ADA STREAM.
(function () {
  if (window.__STREAM_STARTED) return;
  window.__STREAM_STARTED = true;

  var FINNHUB_KEY = "ISI_FINNHUB_KEY_DISINI";

  // Kalau key sudah ada di tempat lain (window.FINNHUB_KEY / localStorage), pakai itu
  if (window.FINNHUB_KEY) FINNHUB_KEY = window.FINNHUB_KEY;
  try {
    var saved = localStorage.getItem("FINNHUB_KEY");
    if (saved) FINNHUB_KEY = saved;
  } catch (e) {}

  function start() {
    if (typeof PriceStream === "undefined") {
      console.log("[STREAM-START] PriceStream belum ke-load, tunggu market-data.js");
      return;
    }
    if (!FINNHUB_KEY || FINNHUB_KEY === "dcaraepr01qikbqv5s2gdcaraepr01qikbqv5s30") {
      console.log("[STREAM-START] Finnhub key belum diisi di stream-start.js");
      window.__STREAM_ERROR = "FINNHUB KEY BELUM DIISI di lib/stream-start.js";
      return;
    }
    var stream = new PriceStream({
      symbols: ["XAUUSD", "XAGUSD", "EURUSD", "GBPUSD", "USDJPY", "BTCUSD", "ETHUSD", "USOIL", "US30", "SPX500"],
      finnhubKey: FINNHUB_KEY,
      provider: "FINNHUB",
      onTick: function (tick) {
        // Teruskan ke quality + candle-engine kalau ada
        try {
          if (window.quality && window.quality.checkTick) {
            var q = window.quality.checkTick(tick);
            if (!q.ok && ["DUPLICATE_TICK", "OUT_OF_ORDER", "INVALID_PRICE"].indexOf(q.reason) !== -1) return;
          }
        } catch (e) {}
        try {
          if (window.engine && window.engine.addTick) window.engine.addTick(tick);
          else if (window.candleEngine && window.candleEngine.addTick) window.candleEngine.addTick(tick);
        } catch (e) {}
        // Kasih event biar index.html lama yang sudah jalan juga bisa dengar
        try { window.dispatchEvent(new CustomEvent("live-tick", { detail: tick })); } catch (e) {}
      },
      onStatus: function (s) { window.__STREAM_STATUS = s; console.log("[STREAM]", s); },
      onLatency: function (st) { window.__STREAM_LATENCY = st; }
    });
    window.stream = stream;
    window.priceStream = stream;
    window.marketStream = stream;
    stream.connect();
    console.log("[STREAM-START] Stream di-start, provider FINNHUB");
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
