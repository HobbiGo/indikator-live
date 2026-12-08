"use strict";

const { buildAnalysisSnapshot, aggregateProviderResults } = require("../lib/ai-analysis");

const requestBuckets = new Map();
const RATE_WINDOW_MS = 60 * 1000;
const RATE_LIMIT = 5;

function response(res, status, body) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.status(status).json(body);
}

function extractOutputText(payload) {
  if (payload && typeof payload.output_text === "string") return payload.output_text;
  const parts = [];
  for (const item of (payload && Array.isArray(payload.output) ? payload.output : [])) {
    for (const content of (item && Array.isArray(item.content) ? item.content : [])) {
      if (content && typeof content.text === "string") parts.push(content.text);
    }
  }
  return parts.join("\n");
}

function normalizeAnalysis(value) {
  const item = value && typeof value === "object" ? value : {};
  const text = (v, max = 700) => String(v == null ? "" : v).replace(/[<>\u0000-\u001f]/g, "").slice(0, max);
  const list = (v) => Array.isArray(v) ? v.slice(0, 6).map((x) => text(x, 240)).filter(Boolean) : [];
  const allowed = ["upward_pressure", "downward_pressure", "mixed", "unclear"];
  return {
    marketCondition: allowed.includes(item.marketCondition) ? item.marketCondition : "unclear",
    trendObservation: text(item.trendObservation),
    momentumObservation: text(item.momentumObservation),
    volatilityObservation: text(item.volatilityObservation),
    evidence: list(item.evidence),
    uncertainties: list(item.uncertainties),
    dataLimitations: list(item.dataLimitations),
    summary: text(item.summary, 1000)
  };
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return response(res, 405, { error: "Method not allowed" });
  }

  const host = String(req.headers.host || "").toLowerCase();
  const origin = String(req.headers.origin || "");
  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (!host || originHost !== host) return response(res, 403, { error: "Cross-origin request ditolak." });
    } catch (_) {
      return response(res, 403, { error: "Origin request tidak valid." });
    }
  }

  const forwarded = String(req.headers["x-forwarded-for"] || "");
  const clientIp = forwarded.split(",")[0].trim() || String(req.socket && req.socket.remoteAddress || "unknown");
  const now = Date.now();
  const bucket = requestBuckets.get(clientIp);
  if (bucket && now - bucket.startedAt < RATE_WINDOW_MS && bucket.count >= RATE_LIMIT) {
    return response(res, 429, { error: "Batas permintaan AI tercapai. Coba lagi setelah satu menit." });
  }
  if (!bucket || now - bucket.startedAt >= RATE_WINDOW_MS) requestBuckets.set(clientIp, { startedAt: now, count: 1 });
  else bucket.count += 1;

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return response(res, 503, {
      error: "OPENAI_API_KEY belum tersedia pada environment deployment ini.",
      providers: [
        { id: "ai-1", name: "OpenAI", status: "not_configured" },
        { id: "ai-2", name: "Provider AI kedua", status: "awaiting_provider" },
        { id: "ai-3", name: "Provider AI ketiga", status: "awaiting_provider" }
      ]
    });
  }

  let snapshot;
  try {
    const raw = req.body && req.body.snapshot;
    if (!raw || JSON.stringify(raw).length > 45000) throw new Error("Snapshot kosong atau melebihi batas ukuran.");
    snapshot = buildAnalysisSnapshot(raw);
  } catch (error) {
    return response(res, 400, { error: error.message || "Snapshot tidak valid." });
  }

  const model = process.env.OPENAI_MODEL || "gpt-4.1-mini";
  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);

  try {
    const prompt = [
      "Analisis snapshot pasar berikut untuk tujuan edukasi dan penjelasan kondisi data.",
      "Jangan memberi instruksi, rekomendasi, atau sinyal transaksi beli/jual; jangan memberi entry, exit, stop-loss, target harga, atau prediksi keuntungan.",
      "Jelaskan hanya observasi deskriptif yang didukung data. Jangan mengarang indikator, berita, harga, atau data yang tidak ada.",
      "Jika data tidak lengkap, basi, atau kualitasnya buruk, nyatakan keterbatasan secara jelas.",
      "Kembalikan JSON valid dengan properti: marketCondition (upward_pressure|downward_pressure|mixed|unclear), trendObservation, momentumObservation, volatilityObservation, evidence (array string), uncertainties (array string), dataLimitations (array string), summary.",
      "Snapshot: " + JSON.stringify(snapshot)
    ].join("\n\n");

    const upstream = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model,
        store: false,
        max_output_tokens: 700,
        instructions: "You are a cautious market-data explainer. Return only the requested JSON object. Never provide trade instructions or financial recommendations.",
        input: prompt,
        text: { format: { type: "json_object" } }
      })
    });

    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const message = payload && payload.error && payload.error.message
        ? String(payload.error.message).slice(0, 300)
        : "OpenAI API request gagal.";
      return response(res, upstream.status === 429 ? 429 : 502, {
        error: message,
        providers: [
          { id: "ai-1", name: "OpenAI", status: "error" },
          { id: "ai-2", name: "Provider AI kedua", status: "awaiting_provider" },
          { id: "ai-3", name: "Provider AI ketiga", status: "awaiting_provider" }
        ]
      });
    }

    const outputText = extractOutputText(payload);
    let parsed;
    try { parsed = JSON.parse(outputText); }
    catch (_) { throw new Error("Respons OpenAI tidak berbentuk JSON yang valid."); }

    const analysis = normalizeAnalysis(parsed);
    const providers = [
      { id: "ai-1", name: "OpenAI", status: "completed", model, latencyMs: Date.now() - startedAt, analysis },
      { id: "ai-2", name: "Provider AI kedua", status: "awaiting_provider" },
      { id: "ai-3", name: "Provider AI ketiga", status: "awaiting_provider" }
    ];

    return response(res, 200, {
      snapshotId: snapshot.snapshotId,
      analyzedAt: new Date().toISOString(),
      latencyMs: Date.now() - startedAt,
      providers,
      collaboration: aggregateProviderResults(providers),
      analysis
    });
  } catch (error) {
    const message = error && error.name === "AbortError"
      ? "Analisis AI melewati batas waktu 20 detik."
      : (error.message || "Analisis AI gagal.");
    return response(res, 502, {
      error: message,
      providers: [
        { id: "ai-1", name: "OpenAI", status: "error" },
        { id: "ai-2", name: "Provider AI kedua", status: "awaiting_provider" },
        { id: "ai-3", name: "Provider AI ketiga", status: "awaiting_provider" }
      ]
    });
  } finally {
    clearTimeout(timeout);
  }
};
