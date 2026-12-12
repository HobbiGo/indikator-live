// lib/stream-start.js - SUDAH ISI KEY (20 karakter, 1x)
(function () {
  if (window.__STREAM_STARTED) return;
  window.__STREAM_STARTED = true;
  var FINNHUB_KEY = "dcaraepr01qikbqv5s2g";
  if (window.FINNHUB_KEY) FINNHUB_KEY = window.FINNHUB_KEY;
  try { var saved = localStorage.getItem("FINNHUB_KEY"); if (saved) FINNHUB_KEY = saved; } catch (e) {}
  function start() {
    if (typeof PriceStream === "undefined") { console.log("[STREAM-START] PriceStream belum ke-load"); return; }
    if (!FINNHUB_KEY || FINNHUB_KEY.length !== 20) { window.__STREAM_ERROR = "KEY SALAH, panjang harus 20"; return; }
    var stream = new PriceStream({
      symbols: ["XAUUSD", "XAGUSD", "EURUSD", "GBPUSD", "USDJPY", "BTCUSD", "ETHUSD", "USOIL", "US30", "SPX500"],
      finnhubKey: FINNHUB_KEY,
      provider: "FINNHUB",
      onTick: function (tick) {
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
        try { window.dispatchEvent(new CustomEvent("live-tick", { detail: tick })); } catch (e) {}
      },
      onStatus: function (s) { window.__STREAM_STATUS = s; console.log("[STREAM]", s); },
      onLatency: function (st) { window.__STREAM_LATENCY = st; }
    });
    window.stream = stream; window.priceStream = stream; window.marketStream = stream;
    stream.connect();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
