const MODEL = process.env.GEMINI_MODEL || "gemini-4-hydrogen";
const MAX_BODY_BYTES = 12000;
const recentRequests = new Map();

function json(res, status, payload) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(payload);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function cleanText(value, max = 240) {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f]/g, " ").slice(0, max) : "";
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return json(res, 405, { error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return json(res, 503, {
      error: "AI belum dikonfigurasi. Tambahkan GEMINI_API_KEY pada environment server."
    });
  }

  // Best-effort per-instance protection against accidental public endpoint abuse.
  const forwardedFor = req.headers["x-forwarded-for"];
  const clientIp = String(Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor || req.socket && req.socket.remoteAddress || "unknown")
    .split(",")[0].trim();
  const now = Date.now();
  const previousRequest = recentRequests.get(clientIp);
  if (previousRequest && now - previousRequest < 20000) {
    res.setHeader("Retry-After", "20");
    return json(res, 429, { error: "Terlalu cepat. Tunggu sebentar sebelum meminta analisis AI berikutnya." });
  }
  recentRequests.set(clientIp, now);
  if (recentRequests.size > 3000) {
    for (const [ip, timestamp] of recentRequests) {
      if (now - timestamp > 120000) recentRequests.delete(ip);
      if (recentRequests.size <= 2500) break;
    }
  }

  let body = req.body;
  if (typeof body === "string") {
    if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) {
      return json(res, 413, { error: "Payload terlalu besar" });
    }
    try { body = JSON.parse(body); } catch {
      return json(res, 400, { error: "JSON request tidak valid" });
    }
  } else if (body && Buffer.byteLength(JSON.stringify(body), "utf8") > MAX_BODY_BYTES) {
    return json(res, 413, { error: "Payload terlalu besar" });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json(res, 400, { error: "Payload analisis tidak valid" });
  }

  const market = cleanText(body.market, 12);
  const symbol = cleanText(body.symbol, 24);
  const timeframe = cleanText(body.timeframe, 8);
  const source = cleanText(body.source, 120);
  const indicators = body.indicators;

  if (!market || !symbol || !timeframe || !indicators || typeof indicators !== "object") {
    return json(res, 400, { error: "Market, symbol, timeframe, dan indikator wajib tersedia" });
  }

  const allowedNumeric = [
    "price", "ema20", "ema50", "ema200", "rsi", "macd", "macdSignal",
    "macdHistogram", "adx", "plusDI", "minusDI", "atr", "volumeRatio",
    "support", "resistance", "buyPressure", "sellPressure"
  ];
  const safeIndicators = {};
  for (const key of allowedNumeric) {
    const value = indicators[key];
    safeIndicators[key] = isFiniteNumber(value) ? value : null;
  }

  const candles = Array.isArray(body.candles) ? body.candles.slice(-20).map((c) => ({
    time: isFiniteNumber(c.time) ? c.time : null,
    open: isFiniteNumber(c.open) ? c.open : null,
    high: isFiniteNumber(c.high) ? c.high : null,
    low: isFiniteNumber(c.low) ? c.low : null,
    close: isFiniteNumber(c.close) ? c.close : null,
    volume: isFiniteNumber(c.volume) ? c.volume : null
  })) : [];

  const news = Array.isArray(body.news) ? body.news.slice(0, 5).map((n) => ({
    title: cleanText(n.title, 180),
    source: cleanText(n.source, 60),
    publishedAt: cleanText(n.publishedAt, 40)
  })) : [];

  const prompt = [
    "Anda adalah analis data pasar untuk terminal edukasi. Analisis HANYA data yang diberikan.",
    "Jangan mengarang harga, indikator, berita, level, probabilitas, atau kejadian. Jangan menganggap ADX sebagai arah tren.",
    "Jika indikator bertentangan atau data tidak cukup, pilih bias NEUTRAL dan jelaskan konflik. Jangan memaksakan BUY/SELL.",
    "Bedakan fakta terukur dari interpretasi. Jangan memberi instruksi transaksi, janji keuntungan, atau kepastian prediksi.",
    "Level support/resistance hanya boleh merujuk pada angka input. Berita hanya konteks, bukan sinyal teknikal.",
    "Kembalikan JSON sesuai schema. Bahasa Indonesia ringkas dan jelas.",
    JSON.stringify({ market, symbol, timeframe, source, indicators: safeIndicators, recentCandles: candles, news })
  ].join("\n\n");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 18000);
  try {
    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(MODEL) + ":generateContent",
      {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 450,
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                bias: { type: "STRING", enum: ["BULLISH", "BEARISH", "NEUTRAL"] },
                summary: { type: "STRING" },
                bullishEvidence: { type: "STRING" },
                bearishEvidence: { type: "STRING" },
                conflicts: { type: "STRING" },
                watchLevels: { type: "STRING" },
                dataQuality: { type: "STRING" }
              },
              required: ["bias", "summary", "bullishEvidence", "bearishEvidence", "conflicts", "watchLevels", "dataQuality"]
            }
          }
        })
      }
    );

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = payload && payload.error && payload.error.message;
      return json(res, response.status === 429 ? 429 : 502, {
        error: cleanText(message || "Penyedia AI gagal memproses analisis", 240)
      });
    }

    const text = payload && payload.candidates && payload.candidates[0] &&
      payload.candidates[0].content && payload.candidates[0].content.parts &&
      payload.candidates[0].content.parts.map((part) => part.text || "").join("");
    if (!text) return json(res, 502, { error: "AI tidak mengembalikan hasil analisis" });

    let analysis;
    try { analysis = JSON.parse(text); } catch {
      return json(res, 502, { error: "Format jawaban AI tidak valid" });
    }

    const allowedBias = ["BULLISH", "BEARISH", "NEUTRAL"];
    if (!analysis || !allowedBias.includes(analysis.bias)) {
      return json(res, 502, { error: "Bias AI tidak valid" });
    }

    const result = {};
    for (const key of ["summary", "bullishEvidence", "bearishEvidence", "conflicts", "watchLevels", "dataQuality"]) {
      result[key] = cleanText(analysis[key], 500);
    }
    result.bias = analysis.bias;
    result.model = MODEL;
    result.analyzedAt = new Date().toISOString();
    return json(res, 200, { analysis: result });
  } catch (error) {
    const timedOut = error && error.name === "AbortError";
    return json(res, 502, {
      error: timedOut ? "Analisis AI melewati batas waktu" : "Koneksi ke penyedia AI gagal"
    });
  } finally {
    clearTimeout(timeout);
  }
};
