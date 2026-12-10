"use strict";

const WINDOW_MS = 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 4;
const requestBuckets = new Map();

function allowRequest(ip, now = Date.now()) {
  const current = requestBuckets.get(ip) || { startedAt: now, count: 0 };
  if (now - current.startedAt >= WINDOW_MS) {
    current.startedAt = now;
    current.count = 0;
  }
  current.count += 1;
  requestBuckets.set(ip, current);
  for (const [key, value] of requestBuckets) {
    if (now - value.startedAt > WINDOW_MS * 2) requestBuckets.delete(key);
  }
  return current.count <= MAX_REQUESTS_PER_WINDOW;
}

function validNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (process.env.VERCEL_ENV === "production") {
    return res.status(403).json({ error: "AI analysis endpoint is enabled for Preview testing only." });
  }
  if (process.env.AI_ANALYSIS_ENABLED !== "true") {
    return res.status(503).json({ error: "AI analysis belum diaktifkan. Set AI_ANALYSIS_ENABLED=true pada Vercel Preview." });
  }
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin && host) {
    try {
      if (new URL(origin).host !== host) return res.status(403).json({ error: "Cross-origin request ditolak." });
    } catch (_) {
      return res.status(403).json({ error: "Origin request tidak valid." });
    }
  }
  const forwarded = String(req.headers["x-forwarded-for"] || "");
  const ip = (forwarded.split(",")[0] || req.socket && req.socket.remoteAddress || "unknown").trim();
  if (!allowRequest(ip)) {
    res.setHeader("Retry-After", "60");
    return res.status(429).json({ error: "Batas permintaan AI Preview tercapai. Coba lagi setelah satu menit." });
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return res.status(503).json({ error: "OPENAI_API_KEY belum tersedia pada Vercel Preview." });

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const snapshot = body.snapshot;
  const context = body.context && typeof body.context === "object" ? body.context : {};
  if (!snapshot || snapshot.schemaVersion !== 1 || snapshot.status === "INVALID" ||
      snapshot.analysisReady !== true || !Array.isArray(snapshot.candles) ||
      snapshot.candles.length < 200 || !snapshot.indicators ||
      !validNumber(snapshot.currentPrice) || !snapshot.snapshotId ||
      !snapshot.market || !snapshot.symbol || !snapshot.interval) {
    return res.status(422).json({ error: "Snapshot belum memenuhi validasi untuk analisis AI." });
  }
  const indicators = snapshot.indicators;
  const required = [indicators.ema20, indicators.ema50, indicators.ema200, indicators.rsi,
    indicators.macd && indicators.macd.histogram, indicators.atr, indicators.adx,
    indicators.plusDI, indicators.minusDI];
  if (!required.every(validNumber)) {
    return res.status(422).json({ error: "Indikator belum lengkap atau mengandung nilai tidak valid." });
  }

  const compact = {
    snapshotId: snapshot.snapshotId,
    market: snapshot.market,
    symbol: snapshot.symbol,
    interval: snapshot.interval,
    provider: snapshot.provider,
    fetchedAt: snapshot.fetchedAt,
    currentPrice: snapshot.currentPrice,
    candleCount: snapshot.candleCount,
    quality: snapshot.quality,
    indicators,
    recentCandles: snapshot.candles.slice(-30).map(c => ({
      time: c.time, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume
    })),
    marketNews: context.marketNews ? {
      riskLabel: context.marketNews.riskLabel || null,
      headlines: Array.isArray(context.marketNews.items)
        ? context.marketNews.items.slice(0, 5).map(item => ({
          title: String(item.title || "").slice(0, 180),
          impact: item.impact || null,
          relevance: Number(item.relevance) || 0
        })) : []
    } : null
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 18000);
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        temperature: 0.2,
        max_tokens: 350,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: "You are a market-data explanation assistant. Analyze only the supplied snapshot. Do not invent missing facts, do not claim live streaming, do not predict certainty, and do not give buy/sell instructions or personalized financial advice. Mention data limitations. Return JSON with exactly: summary (string), marketRegime (string), dataLimitations (string), observations (array of strings). If data freshness is not verified, explicitly say it is a REST snapshot, not verified live data."
          },
          { role: "user", content: JSON.stringify(compact) }
        ]
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = payload.error && payload.error.message ? payload.error.message : "OpenAI request failed.";
      return res.status(response.status === 429 ? 429 : 502).json({ error: String(message).slice(0, 220) });
    }
    const raw = payload.choices && payload.choices[0] && payload.choices[0].message && payload.choices[0].message.content;
    let analysis;
    try { analysis = JSON.parse(raw || "{}"); } catch (_) {
      return res.status(502).json({ error: "Respons AI bukan JSON valid." });
    }
    if (!analysis || typeof analysis.summary !== "string" ||
        typeof analysis.marketRegime !== "string" ||
        typeof analysis.dataLimitations !== "string") {
      return res.status(502).json({ error: "Struktur hasil AI tidak lengkap." });
    }
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({
      status: "ok",
      snapshotId: snapshot.snapshotId,
      provider: "OpenAI",
      model: payload.model || process.env.OPENAI_MODEL || "gpt-4o-mini",
      generatedAt: new Date().toISOString(),
      analysis: {
        summary: analysis.summary.slice(0, 900),
        marketRegime: analysis.marketRegime.slice(0, 180),
        dataLimitations: analysis.dataLimitations.slice(0, 300),
        observations: Array.isArray(analysis.observations) ? analysis.observations.slice(0, 5).map(x => String(x).slice(0, 180)) : []
      }
    });
  } catch (error) {
    return res.status(502).json({
      error: error && error.name === "AbortError" ? "OpenAI melewati batas waktu 18 detik." : "Tidak dapat menghubungi layanan AI."
    });
  } finally {
    clearTimeout(timeout);
  }
};
