const http = require("node:http");
const WebSocket = require("ws");

const PORT = Number(process.env.PORT) || 8080;
const API_KEY = process.env.TWELVEDATA_API_KEY;
const SYMBOL = "XAU/USD";
const STALE_AFTER_MS = Math.max(5000, Number(process.env.HANZ_STALE_AFTER_MS) || 15000);
const ALLOWED_ORIGINS = new Set(String(process.env.HANZ_ALLOWED_ORIGINS || "")
  .split(",").map(value => value.trim()).filter(Boolean));

if (!API_KEY) throw new Error("TWELVEDATA_API_KEY is required");

const httpServer = http.createServer((req, res) => {
  if (req.url === "/health") {
    const age = lastProviderTimestamp ? Date.now() - lastProviderTimestamp : null;
    const healthy = upstream && upstream.readyState === WebSocket.OPEN && age !== null && age <= STALE_AFTER_MS;
    res.writeHead(healthy ? 200 : 503, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    });
    return res.end(JSON.stringify({
      service: "hanz-market-stream",
      provider: "Twelve Data",
      symbol: SYMBOL,
      upstream: upstream && upstream.readyState === WebSocket.OPEN ? "connected" : "disconnected",
      lastProviderTimestamp: lastProviderTimestamp || null,
      lastTickAgeMs: age,
      staleAfterMs: STALE_AFTER_MS,
      healthy
    }));
  }
  res.writeHead(404, { "Content-Type": "text/plain" });
  res.end("Not found");
});

const wss = new WebSocket.Server({ noServer: true, perMessageDeflate: false, maxPayload: 16 * 1024 });
const clients = new Set();
let upstream = null;
let reconnectTimer = null;
let heartbeatTimer = null;
let staleTimer = null;
let reconnectDelayMs = 1000;
let lastTickAt = 0;
let lastProviderTimestamp = 0;
let stopped = false;

function send(socket, payload) {
  if (socket && socket.readyState === WebSocket.OPEN) {
    try { socket.send(JSON.stringify(payload)); } catch (_) {}
  }
}

function broadcast(payload) {
  for (const client of clients) send(client, payload);
}

function status(status, extra = {}) {
  broadcast({ type: "status", status, provider: "Twelve Data WebSocket", symbol: SYMBOL, ...extra });
}

function scheduleReconnect() {
  if (stopped || reconnectTimer) return;
  const delay = reconnectDelayMs;
  reconnectDelayMs = Math.min(reconnectDelayMs * 2, 30000);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectProvider();
  }, delay);
}

function connectProvider() {
  if (stopped || upstream && (upstream.readyState === WebSocket.OPEN || upstream.readyState === WebSocket.CONNECTING)) return;
  status("connecting");
  const url = "wss://ws.twelvedata.com/v1/quotes/price?apikey=" + encodeURIComponent(API_KEY);
  const socket = new WebSocket(url, { handshakeTimeout: 10000, perMessageDeflate: false });
  upstream = socket;

  socket.on("open", () => {
    reconnectDelayMs = 1000;
    socket.send(JSON.stringify({ action: "subscribe", params: { symbols: SYMBOL } }));
    heartbeatTimer = setInterval(() => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ action: "heartbeat" }));
    }, 10000);
    status("connected");
  });

  socket.on("message", raw => {
    let event;
    try { event = JSON.parse(raw.toString()); } catch (_) { return; }
    if (!event || !(event.event === "price" || event.type === "price")) {
      if (event && (event.event === "error" || event.status === "error")) {
        status("provider-error", { message: String(event.message || event.description || "Provider error").slice(0, 160) });
      }
      return;
    }

    const symbol = String(event.symbol || "").toUpperCase().replace(/\s+/g, "");
    const timestamp = Number(event.timestamp);
    const price = Number(event.price);
    if (symbol !== "XAU/USD" || !Number.isFinite(timestamp) || timestamp <= 0 || !Number.isFinite(price) || price <= 0) return;

    const providerTimestampMs = timestamp * 1000;
    if (providerTimestampMs < lastProviderTimestamp) {
      broadcast({ type: "data-quality", status: "out-of-order-tick", providerTimestampMs, receivedAtMs: Date.now() });
      return;
    }
    const receivedAtMs = Date.now();
    lastProviderTimestamp = providerTimestampMs;
    lastTickAt = receivedAtMs;
    const tick = {
      type: "tick",
      provider: "Twelve Data WebSocket",
      symbol: SYMBOL,
      timestamp,
      timestampMs: providerTimestampMs,
      price,
      bid: Number.isFinite(Number(event.bid)) && Number(event.bid) > 0 ? Number(event.bid) : null,
      ask: Number.isFinite(Number(event.ask)) && Number(event.ask) > 0 ? Number(event.ask) : null,
      providerAgeMs: Math.max(0, receivedAtMs - providerTimestampMs),
      receivedAtMs
    };
    broadcast(tick);
  });

  socket.on("error", () => status("upstream-error", { message: "Provider stream connection error" }));
  socket.on("close", () => {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    heartbeatTimer = null;
    if (upstream === socket) upstream = null;
    status("disconnected", { message: "Provider stream closed; reconnect scheduled" });
    scheduleReconnect();
  });
}

httpServer.on("upgrade", (req, socket, head) => {
  const origin = String(req.headers.origin || "");
  if (!ALLOWED_ORIGINS.size || !ALLOWED_ORIGINS.has(origin)) {
    socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    socket.destroy();
    return;
  }
  if (!origin) {
    socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, client => wss.emit("connection", client, req));
});

wss.on("connection", client => {
  clients.add(client);
  send(client, {
    type: "status",
    status: upstream && upstream.readyState === WebSocket.OPEN ? "connected" : "connecting",
    provider: "Twelve Data WebSocket",
    symbol: SYMBOL
  });
  if (lastTickAt) send(client, {
    type: "feed-health",
    lastProviderTimestamp,
    lastTickAgeMs: Date.now() - lastTickAt,
    staleAfterMs: STALE_AFTER_MS
  });
  client.on("close", () => clients.delete(client));
  client.on("error", () => clients.delete(client));
});

staleTimer = setInterval(() => {
  const age = lastProviderTimestamp ? Date.now() - lastProviderTimestamp : null;
  if (age === null || age > STALE_AFTER_MS) {
    broadcast({ type: "feed-health", status: "stale", lastProviderTimestamp, lastTickAgeMs: age, staleAfterMs: STALE_AFTER_MS });
  }
}, 1000);

function shutdown() {
  stopped = true;
  if (reconnectTimer) clearTimeout(reconnectTimer);
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  if (staleTimer) clearInterval(staleTimer);
  if (upstream) upstream.close();
  for (const client of clients) client.close(1001, "Server shutdown");
  httpServer.close();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

httpServer.listen(PORT, "0.0.0.0", () => {
  console.log("HANZ shared XAU/USD stream listening on", PORT);
  connectProvider();
});
