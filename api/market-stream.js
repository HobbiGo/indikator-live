const http = require("http");
const WebSocket = require("ws");

const server = http.createServer((req, res) => {
  res.writeHead(426, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
  res.end("WebSocket upgrade required");
});

const wss = new WebSocket.Server({ server, perMessageDeflate: false, maxPayload: 1024 * 16 });

function sendJson(socket, payload) {
  if (socket && socket.readyState === WebSocket.OPEN) {
    try { socket.send(JSON.stringify(payload)); } catch (_) {}
  }
}

wss.on("connection", (client, req) => {
  const origin = String(req.headers.origin || "");
  const requestHost = String(req.headers.host || "").toLowerCase();

  // Browser connections must originate from this same host.
  let originHost = "";
  try { originHost = new URL(origin).host.toLowerCase(); } catch (_) {}
  if (!originHost || !requestHost || originHost !== requestHost) {
    client.close(1008, "Origin not allowed");
    return;
  }

  const apiKey = process.env.TWELVEDATA_API_KEY;
  if (!apiKey) {
    sendJson(client, { type: "status", status: "error", message: "TWELVEDATA_API_KEY belum tersedia di server." });
    client.close(1011, "Provider key unavailable");
    return;
  }

  const upstreamUrl = "wss://ws.twelvedata.com/v1/quotes/price?apikey=" + encodeURIComponent(apiKey);
  const upstream = new WebSocket(upstreamUrl, { handshakeTimeout: 10000, perMessageDeflate: false });
  let heartbeatTimer = null;
  let closed = false;

  sendJson(client, { type: "status", status: "connecting", provider: "Twelve Data", symbol: "XAU/USD" });

  upstream.on("open", () => {
    if (closed) return upstream.close();
    upstream.send(JSON.stringify({ action: "subscribe", params: { symbols: "XAU/USD" } }));
    heartbeatTimer = setInterval(() => {
      if (upstream.readyState === WebSocket.OPEN) {
        upstream.send(JSON.stringify({ action: "heartbeat" }));
      }
    }, 10000);
    sendJson(client, { type: "status", status: "connected", provider: "Twelve Data", symbol: "XAU/USD" });
  });

  upstream.on("message", (raw) => {
    let event;
    try { event = JSON.parse(raw.toString()); } catch (_) { return; }

    if (event && (event.event === "price" || event.type === "price")) {
      const symbol = String(event.symbol || "").toUpperCase().replace(/\\s+/g, "");
      const timestamp = Number(event.timestamp);
      const price = Number(event.price);
      if (symbol !== "XAU/USD" || !Number.isFinite(timestamp) || timestamp <= 0 || !Number.isFinite(price) || price <= 0) return;

      const receivedAtMs = Date.now();
      const providerAgeMs = Math.max(0, receivedAtMs - timestamp * 1000);
      sendJson(client, {
        type: "tick",
        provider: "Twelve Data WebSocket",
        symbol: "XAU/USD",
        timestamp,
        price,
        bid: Number.isFinite(Number(event.bid)) && Number(event.bid) > 0 ? Number(event.bid) : null,
        ask: Number.isFinite(Number(event.ask)) && Number(event.ask) > 0 ? Number(event.ask) : null,
        providerAgeMs,
        receivedAtMs
      });
      return;
    }

    if (event && (event.event === "subscribe-status" || event.status || event.event === "error")) {
      sendJson(client, { type: "provider-status", provider: "Twelve Data", status: String(event.status || event.event || "info"), message: String(event.message || event.description || "").slice(0, 180) });
    }
  });

  upstream.on("error", () => {
    sendJson(client, { type: "status", status: "error", message: "Koneksi ke stream Twelve Data gagal." });
  });

  upstream.on("close", () => {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    sendJson(client, { type: "status", status: "disconnected", message: "Stream provider terputus; terminal akan mencoba tersambung kembali." });
    if (client.readyState === WebSocket.OPEN) client.close(1012, "Provider stream disconnected");
  });

  client.on("close", () => {
    closed = true;
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    if (upstream.readyState === WebSocket.OPEN || upstream.readyState === WebSocket.CONNECTING) {
      try { upstream.close(); } catch (_) {}
    }
  });

  client.on("error", () => {
    closed = true;
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    try { upstream.terminate(); } catch (_) {}
  });
});

module.exports = server;
