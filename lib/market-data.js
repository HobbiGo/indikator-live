// lib/market-data.js — KONEKSI MARKET DATA + STREAMING HARGA (ROOT CAUSE FIX)
// Prinsip:
// 1. Tick HARUS dari WebSocket, bukan REST polling
// 2. Timestamp HARUS dari exchange (event time), bukan Date.now() server
// 3. Setiap tick diukur latensinya: exchangeTime -> receivedAt -> processedAt
// 4. Kalau latency > 3000ms, tandai STALE, jangan pura-pura real-time
// 5. REST hanya untuk BACKFILL history, bukan untuk live tick
//
// Cara pakai di browser:
//   import { PriceStream } from "./market-data.js"
//   const stream = new PriceStream({ symbols: ["XAUUSD","BTCUSD"] })
//   stream.onTick = (tick) => { quality.checkTick(tick); engine.addTick(tick) }
//   stream.connect()
//
// Cara pakai di Node / Vercel (opsional, untuk proxy):
//   const { createMarketFeed } = require("./market-data.js")

const DEFAULT_SYMBOLS = ["XAUUSD", "XAGUSD", "EURUSD", "GBPUSD", "USDJPY", "BTCUSD", "ETHUSD", "USOIL", "US30", "SPX500"];

// Mapping symbol kita -> symbol provider
// Finnhub: OANDA:XAU_USD, BINANCE:BTCUSDT, OANDA:EUR_USD
// TwelveData WS: XAU/USD, BTC/USD, EUR/USD
const PROVIDER_MAP = {
  FINNHUB: {
    "XAUUSD": "OANDA:XAU_USD",
    "XAGUSD": "OANDA:XAG_USD",
    "EURUSD": "OANDA:EUR_USD",
    "GBPUSD": "OANDA:GBP_USD",
    "USDJPY": "OANDA:USD_JPY",
    "BTCUSD": "BINANCE:BTCUSDT",
    "ETHUSD": "BINANCE:ETHUSDT",
    "USOIL": "OANDA:WTI_USD",
    "US30": "OANDA:US30_USD",
    "SPX500": "OANDA:SPX500_USD",
  },
  TWELVEDATA: {
    "XAUUSD": "XAU/USD",
    "XAGUSD": "XAG/USD",
    "EURUSD": "EUR/USD",
    "GBPUSD": "GBP/USD",
    "USDJPY": "USD/JPY",
    "BTCUSD": "BTC/USD",
    "ETHUSD": "ETH/USD",
    "USOIL": "WTI/USD",
    "US30": "DJI",
    "SPX500": "SPX",
  },
};

function normalizeSymbol(s = "") {
  return String(s).toUpperCase().replace(/[^A-Z0-9]/g, "");
}

// Latency meter — INI yang membongkar akar jeda 3 menit
class LatencyMeter {
  constructor() {
    this.samples = []; // { symbol, exchangeTime, receivedAt, latencyMs }
    this.maxSamples = 200;
  }
  record(symbol, exchangeTime) {
    const receivedAt = Date.now();
    const latencyMs = receivedAt - Number(exchangeTime || receivedAt);
    const s = { symbol, exchangeTime: Number(exchangeTime || receivedAt), receivedAt, latencyMs };
    this.samples.push(s);
    if (this.samples.length > this.maxSamples) this.samples.shift();
    return s;
  }
  stats(symbol = "") {
    const list = symbol ? this.samples.filter((x) => x.symbol === symbol) : this.samples;
    if (!list.length) return { count: 0, avgMs: 0, maxMs: 0, p95Ms: 0 };
    const sorted = [...list].map((x) => x.latencyMs).sort((a, b) => a - b);
    const avg = sorted.reduce((a, b) => a + b, 0) / sorted.length;
    return {
      count: list.length,
      avgMs: Math.round(avg),
      maxMs: sorted[sorted.length - 1],
      p95Ms: sorted[Math.floor(sorted.length * 0.95)] || 0,
      lastMs: list[list.length - 1].latencyMs,
      lastAt: list[list.length - 1].receivedAt,
    };
  }
  // Diagnosis akar: provider lambat? jaringan lambat? kode lambat?
  diagnose(symbol = "") {
    const st = this.stats(symbol);
    if (st.count === 0) return { level: "NO_DATA", cause: "Belum ada tick masuk sama sekali. WebSocket belum connect / symbol salah.", action: "Cek connect() + API key + symbol mapping." };
    if (st.avgMs > 60000) return { level: "PROVIDER_DELAY", cause: `Rata-rata latency ${st.avgMs}ms (>60 detik). Ini DELAY DARI PROVIDER / paket FREE, bukan dari kode.`, action: "Ganti ke WebSocket berbayar / provider real-time, atau terima delay & tampilkan badge DELAYED." };
    if (st.avgMs > 3000) return { level: "NETWORK_OR_POLLING", cause: `Latency ${st.avgMs}ms. Tick telat sampai, kemungkinan masih pakai REST polling / jaringan lambat.`, action: "Pastikan pakai WebSocket, bukan setInterval fetch. Cek setInterval di index.html." };
    return { level: "OK", cause: `Latency ${st.avgMs}ms — real-time.`, action: "Lanjut, delay bukan dari koneksi." };
  }
}

class PriceStream {
  constructor(options = {}) {
    this.symbols = (options.symbols || DEFAULT_SYMBOLS).map(normalizeSymbol);
    this.finnhubKey = options.finnhubKey || "";
    this.twelveKey = options.twelveKey || "";
    this.provider = options.provider || "FINNHUB"; // FINNHUB | TWELVEDATA
    this.onTick = options.onTick || null;
    this.onStatus = options.onStatus || null;
    this.onLatency = options.onLatency || null;
    this.latency = new LatencyMeter();
    this.ws = null;
    this.connected = false;
    this.reconnectAttempts = 0;
    this.maxReconnect = 10;
    this.reconnectTimer = null;
    this.heartbeatTimer = null;
    this.lastTickAt = 0;
    this.lastExchangeTime = 0;
    this.tickCount = 0;
    this.staleTimer = null;
  }

  _status(state, detail = {}) {
    if (this.onStatus) { try { this.onStatus({ state, provider: this.provider, ...detail, at: Date.now() }); } catch {} }
  }

  _emitTick(raw) {
    // Normalisasi tick: HARUS bawa exchangeTime
    const tick = {
      symbol: normalizeSymbol(raw.symbol),
      price: Number(raw.price),
      bid: raw.bid != null ? Number(raw.bid) : undefined,
      ask: raw.ask != null ? Number(raw.ask) : undefined,
      // PENTING: pakai waktu exchange, jangan Date.now() di sini
      time: Number(raw.time || raw.exchangeTime || Date.now()),
      exchangeTime: Number(raw.exchangeTime || raw.time || Date.now()),
      receivedAt: Date.now(),
      provider: this.provider,
      id: raw.id || null,
    };
    if (!tick.symbol || !Number.isFinite(tick.price) || tick.price <= 0) return;

    const m = this.latency.record(tick.symbol, tick.exchangeTime);
    tick.latencyMs = m.latencyMs;
    // Tandai STALE kalau tick sudah basi saat sampai
    tick.isStale = m.latencyMs > 3000;
    tick.isProviderDelayed = m.latencyMs > 60000;

    this.lastTickAt = Date.now();
    this.lastExchangeTime = tick.exchangeTime;
    this.tickCount++;

    if (this.onLatency && this.tickCount % 20 === 0) {
      try { this.onLatency(this.latency.stats()); } catch {}
    }
    if (this.onTick) { try { this.onTick(tick); } catch (e) { console.error("[PriceStream] onTick error", e); } }
  }

  _finnhubUrl() {
    return `wss://ws.finnhub.io?token=${this.finnhubKey}`;
  }
  _twelveUrl() {
    return `wss://ws.twelvedata.com/v1/quotes/price?apikey=${this.twelveKey}`;
  }

  connect() {
    if (typeof WebSocket === "undefined") {
      this._status("NO_WEBSOCKET", { cause: "Browser / env ini tidak support WebSocket" });
      return;
    }
    if (!this.finnhubKey && this.provider === "FINNHUB") {
      this._status("NO_API_KEY", { cause: "FINNHUB key kosong. Isi finnhubKey." });
      return;
    }
    if (!this.twelveKey && this.provider === "TWELVEDATA") {
      this._status("NO_API_KEY", { cause: "TWELVEDATA key kosong. Isi twelveKey." });
      return;
    }
    this._status("CONNECTING");
    const url = this.provider === "TWELVEDATA" ? this._twelveUrl() : this._finnhubUrl();
    try { this.ws = new WebSocket(url); } catch (e) { this._scheduleReconnect(); return; }

    this.ws.onopen = () => {
      this.connected = true;
      this.reconnectAttempts = 0;
      this._status("CONNECTED");
      // Subscribe semua symbol
      for (const sym of this.symbols) {
        const provSym = PROVIDER_MAP[this.provider]?.[sym];
        if (!provSym) continue;
        if (this.provider === "FINNHUB") this.ws.send(JSON.stringify({ type: "subscribe", symbol: provSym }));
        else this.ws.send(JSON.stringify({ action: "subscribe", params: { symbols: provSym } }));
      }
      // Heartbeat: kalau 15 detik tidak ada tick, tandai GAP — jangan diam
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = setInterval(() => {
        const idle = Date.now() - this.lastTickAt;
        if (this.lastTickAt && idle > 15000) this._status("GAP", { idleMs: idle, diagnose: this.latency.diagnose() });
      }, 5000);
    };

    this.ws.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data);
        // Finnhub: { type:"trade", data:[{s:"OANDA:XAU_USD", p:2650, t:1712345678901}] }
        if (data.type === "trade" && Array.isArray(data.data)) {
          for (const d of data.data) {
            const sym = Object.keys(PROVIDER_MAP.FINNHUB).find((k) => PROVIDER_MAP.FINNHUB[k] === d.s) || d.s;
            this._emitTick({ symbol: sym, price: d.p, time: d.t, exchangeTime: d.t, id: `${d.s}-${d.t}` });
          }
          return;
        }
        // TwelveData: { event:"price", symbol:"XAU/USD", price:2650, timestamp:1712345678 }
        if (data.event === "price" && data.symbol) {
          const sym = Object.keys(PROVIDER_MAP.TWELVEDATA).find((k) => PROVIDER_MAP.TWELVEDATA[k] === data.symbol) || data.symbol;
          const ts = Number(data.timestamp) * 1000;
          this._emitTick({ symbol: sym, price: data.price, bid: data.bid, ask: data.ask, time: ts, exchangeTime: ts });
          return;
        }
        if (data.type === "ping") { try { this.ws.send(JSON.stringify({ type: "pong" })); } catch {} }
      } catch {}
    };

    this.ws.onclose = () => {
      this.connected = false;
      this._status("DISCONNECTED");
      clearInterval(this.heartbeatTimer);
      this._scheduleReconnect();
    };
    this.ws.onerror = () => {
      this._status("ERROR", { diagnose: this.latency.diagnose() });
    };
  }

  _scheduleReconnect() {
    if (this.reconnectAttempts >= this.maxReconnect) { this._status("GIVE_UP"); return; }
    this.reconnectAttempts++;
    const delay = Math.min(30000, 1000 * Math.pow(2, this.reconnectAttempts));
    this._status("RECONNECTING", { attempt: this.reconnectAttempts, inMs: delay });
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => this.connect(), delay);
  }

  switchProvider(provider) {
    this.provider = provider;
    try { this.ws?.close(); } catch {}
    this.connect();
  }

  disconnect() {
    clearTimeout(this.reconnectTimer);
    clearInterval(this.heartbeatTimer);
    try { this.ws?.close(); } catch {}
    this.connected = false;
  }

  // Untuk audit di laptop: jalankan ini di console, langsung ketahuan akar-nya
  audit() {
    return {
      provider: this.provider,
      connected: this.connected,
      tickCount: this.tickCount,
      lastTickAt: this.lastTickAt,
      idleMs: this.lastTickAt ? Date.now() - this.lastTickAt : null,
      latency: this.latency.stats(),
      diagnose: this.latency.diagnose(),
      symbols: this.symbols,
    };
  }
}

// Node / Vercel helper (opsional)
function createMarketFeed(options = {}) {
  return new PriceStream(options);
}

// Export universal
if (typeof module !== "undefined" && module.exports) {
  module.exports = { PriceStream, LatencyMeter, PROVIDER_MAP, createMarketFeed };
}
if (typeof window !== "undefined") {
  window.PriceStream = PriceStream;
  window.LatencyMeter = LatencyMeter;
}
