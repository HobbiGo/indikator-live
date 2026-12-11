const STATE_KEY = "__indicatorFinnhubStreamState";
const { quality: marketDataQuality } = require("../lib/market-data-quality");

function getState() {
  if (!globalThis[STATE_KEY]) {
    globalThis[STATE_KEY] = {
      socket: null,
      clients: new Map(),
      subscribers: new Map(),
      reconnectTimer: null,
      heartbeatTimer: null,
      reconnectDelayMs: 1000,
      nextClientId: 1
    };
  }
  return globalThis[STATE_KEY];
}

function resolveFinnhubSymbol(market, rawSymbol) {
  const symbol = String(rawSymbol || "").trim().toUpperCase();
  if (!symbol) return null;
  if (market === "METAL") {
    if (["XAU", "GOLD", "XAUUSD", "XAU/USD"].includes(symbol)) return "OANDA:XAU_USD";
    if (["XAG", "SILVER", "XAGUSD", "XAG/USD"].includes(symbol)) return "OANDA:XAG_USD";
    return null;
  }
  if (market === "CRYPTO") {
    const base = symbol.replace(/\/USD$|USDT$|USD$/, "");
    return /^[A-Z0-9]{2,15}$/.test(base) ? "BINANCE:" + base + "USDT" : null;
  }
  if (market === "US" && /^[A-Z0-9.^_-]{1,15}$/.test(symbol)) return symbol;
  return null;
}

function writeEvent(client, eventName, payload) {
  if (!client || client.closed || client.res.destroyed || client.res.writableEnded) return;
  try {
    client.res.write("event: " + eventName + "\n");
    client.res.write("data: " + JSON.stringify(payload) + "\n\n");
  } catch (_) {
    client.closed = true;
  }
}

function broadcastStatus(state, payload) {
  for (const client of state.clients.values()) writeEvent(client, "status", payload);
}

function scheduleReconnect(state) {
  if (state.reconnectTimer || state.clients.size === 0) return;
  const delay = state.reconnectDelayMs;
  state.reconnectDelayMs = Math.min(30000, state.reconnectDelayMs * 2);
  state.reconnectTimer = setTimeout(() => {
    state.reconnectTimer = null;
    connectUpstream(state);
  }, delay);
}

function connectUpstream(state) {
  if (state.clients.size === 0) return;
  const WebSocketCtor = globalThis.WebSocket;
  if (typeof WebSocketCtor !== "function") {
    broadcastStatus(state, { status: "error", code: "WEBSOCKET_RUNTIME_UNAVAILABLE", message: "Runtime server belum menyediakan WebSocket." });
    return;
  }
  if (state.socket && (state.socket.readyState === 0 || state.socket.readyState === 1)) return;

  const key = process.env.FINNHUB_API_KEY;
  if (!key) {
    broadcastStatus(state, { status: "error", code: "FINNHUB_KEY_MISSING", message: "FINNHUB_API_KEY tidak tersedia pada environment deployment ini." });
    return;
  }

  let socket;
  try {
    socket = new WebSocketCtor("wss://ws.finnhub.io?token=" + encodeURIComponent(key));
  } catch (_) {
    broadcastStatus(state, { status: "error", code: "UPSTREAM_CONNECT_FAILED", message: "Tidak dapat membuat koneksi ke provider." });
    scheduleReconnect(state);
    return;
  }
  state.socket = socket;

  socket.addEventListener("open", () => {
    state.reconnectDelayMs = 1000;
    for (const [symbol, clientIds] of state.subscribers.entries()) {
      if (clientIds.size) socket.send(JSON.stringify({ type: "subscribe", symbol }));
    }
    broadcastStatus(state, { status: "connected", provider: "Finnhub", subscribedSymbols: Array.from(state.subscribers.keys()) });
  });

  socket.addEventListener("message", (event) => {
    // Capture message arrival before JSON parsing or any per-trade work.
    const messageReceivedAtMs = Date.now();
    const messageReceivedMonoMs = performance.now();
    let payload;
    try { payload = JSON.parse(String(event.data)); } catch (_) { return; }
    if (payload.type === "trade" && Array.isArray(payload.data)) {
      for (const trade of payload.data) {
        const providerSymbol = String(trade.s || "").toUpperCase();
        const timestampMs = Number(trade.t);
        const price = Number(trade.p);
        const volume = Number(trade.v);
        if (!providerSymbol || !Number.isFinite(timestampMs) || !Number.isFinite(price) || price <= 0) continue;

        const ids = state.subscribers.get(providerSymbol);
        let qualityResult = null;
        if (ids && ids.size) {
          const firstClient = state.clients.get(ids.values().next().value);
          qualityResult = marketDataQuality.checkTick({
            symbol: (firstClient && firstClient.requestedSymbol) || providerSymbol,
            price: price,
            time: timestampMs,
            id: trade.i || trade.id || null
          });
          const blockingIssues = ["INVALID_PRICE", "INVALID_TIME", "STALE_TICK", "DUPLICATE_TICK", "OUT_OF_ORDER"];
          const rejectTick = qualityResult.issues.some(function(issue) { return blockingIssues.includes(issue); });
          if (!rejectTick) {
            for (const id of ids) {
              const client = state.clients.get(id);
              writeEvent(client, "tick", {
                provider: "Finnhub",
                providerSymbol: providerSymbol,
                market: client && client.market,
                requestedSymbol: client && client.requestedSymbol,
                price: price,
                volume: Number.isFinite(volume) && volume > 0 ? volume : 0,
                timestampMs: timestampMs,
                receivedAtMs: messageReceivedAtMs,
                providerToServerLatencyMs: messageReceivedAtMs - timestampMs,
                dataQuality: {
                  quality: qualityResult.quality,
                  score: qualityResult.score,
                  issues: qualityResult.issues
                }
              });
            }
          } else {
            console.warn("[MARKET_DATA_QUALITY_REJECT] " + JSON.stringify({
              symbol: qualityResult.symbol,
              issues: qualityResult.issues,
              timestampMs: timestampMs
            }));
          }
        }

        // Log on the server only; do not add diagnostic fields to the UI.
        const processedAtMs = Date.now();
        const processingDurationMs = performance.now() - messageReceivedMonoMs;
        const latencyLog = {
          event: "FINNHUB_WS_LATENCY",
          providerSymbol,
          waktu_masuk: new Date(messageReceivedAtMs).toISOString(),
          waktu_proses: new Date(processedAtMs).toISOString(),
          timestamp_exchange: new Date(timestampMs).toISOString(),
          waktu_masuk_ms: messageReceivedAtMs,
          waktu_proses_ms: processedAtMs,
          timestamp_exchange_ms: timestampMs,
          delay_jaringan_ms: messageReceivedAtMs - timestampMs,
          delay_antrean_ms: processedAtMs - messageReceivedAtMs,
          durasi_pemrosesan_monotonic_ms: Number(processingDurationMs.toFixed(3)),
          subscriber_count: ids ? ids.size : 0
        };
        console.info("[FINNHUB_WS_LATENCY] " + JSON.stringify(latencyLog));
      }
    } else if (payload.type === "error") {
      broadcastStatus(state, { status: "provider_error", provider: "Finnhub", message: String(payload.msg || "Provider menolak stream.").slice(0, 180) });
    }
  });

  socket.addEventListener("error", () => {
    broadcastStatus(state, { status: "connection_error", provider: "Finnhub", message: "Koneksi provider mengalami gangguan." });
  });

  socket.addEventListener("close", () => {
    if (state.socket === socket) state.socket = null;
    if (state.clients.size) {
      broadcastStatus(state, { status: "reconnecting", provider: "Finnhub" });
      scheduleReconnect(state);
    }
  });
}

function cleanupClient(state, id) {
  const client = state.clients.get(id);
  if (!client) return;
  client.closed = true;
  state.clients.delete(id);
  const ids = state.subscribers.get(client.providerSymbol);
  if (ids) {
    ids.delete(id);
    if (ids.size === 0) {
      state.subscribers.delete(client.providerSymbol);
      if (state.socket && state.socket.readyState === 1) {
        try { state.socket.send(JSON.stringify({ type: "unsubscribe", symbol: client.providerSymbol })); } catch (_) {}
      }
    }
  }
  if (state.clients.size === 0) {
    if (state.reconnectTimer) clearTimeout(state.reconnectTimer);
    state.reconnectTimer = null;
    if (state.heartbeatTimer) clearInterval(state.heartbeatTimer);
    state.heartbeatTimer = null;
    if (state.socket) {
      const socket = state.socket;
      state.socket = null;
      try { socket.close(); } catch (_) {}
    }
  }
}

module.exports = function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (process.env.VERCEL_ENV === "production") {
    return res.status(403).json({ error: "Finnhub stream test endpoint is disabled in Production." });
  }
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin && host) {
    try {
      if (new URL(origin).host !== host) return res.status(403).json({ error: "Cross-origin stream request is not allowed." });
    } catch (_) {
      return res.status(403).json({ error: "Invalid request origin." });
    }
  }

  const market = String(req.query.market || "").toUpperCase();
  const requestedSymbol = String(req.query.symbol || "").toUpperCase();
  const providerSymbol = resolveFinnhubSymbol(market, requestedSymbol);
  if (!providerSymbol) return res.status(422).json({ error: "Simbol belum didukung oleh mapping stream Finnhub untuk market ini.", provider: "Finnhub" });
  if (!process.env.FINNHUB_API_KEY) return res.status(503).json({ error: "FINNHUB_API_KEY tidak tersedia pada Preview deployment ini." });
  if (typeof globalThis.WebSocket !== "function") return res.status(503).json({ error: "WebSocket runtime server tidak tersedia pada deployment ini." });
  if (req.method === "HEAD") {
    res.setHeader("Cache-Control", "no-store");
    return res.status(204).end();
  }

  const state = getState();
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-store, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  if (typeof res.flushHeaders === "function") res.flushHeaders();

  const id = state.nextClientId++;
  const client = { id, res, market, requestedSymbol, providerSymbol, closed: false };
  state.clients.set(id, client);
  if (!state.subscribers.has(providerSymbol)) state.subscribers.set(providerSymbol, new Set());
  state.subscribers.get(providerSymbol).add(id);

  writeEvent(client, "status", { status: "connecting", provider: "Finnhub", providerSymbol, note: "API key tetap berada di server." });
  if (state.socket && state.socket.readyState === 1) {
    try { state.socket.send(JSON.stringify({ type: "subscribe", symbol: providerSymbol })); } catch (_) {}
  }
  if (!state.heartbeatTimer) {
    state.heartbeatTimer = setInterval(() => {
      for (const active of state.clients.values()) {
        if (!active.closed && !active.res.destroyed) {
          try { active.res.write(": heartbeat " + Date.now() + "\n\n"); } catch (_) {}
        }
      }
    }, 20000);
  }
  connectUpstream(state);
  res.on("close", () => cleanupClient(state, id));
  req.on("aborted", () => cleanupClient(state, id));
};
