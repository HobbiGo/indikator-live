// api/news.js — Multi-source real market news aggregator (RSS / Atom).
// Preview-safe: no API keys required; cached per serverless instance for 60 seconds.

const FEEDS = [
  { name: "Federal Reserve", region: "US", url: "https://www.federalreserve.gov/feeds/press_all.xml" },
  { name: "Federal Reserve Monetary Policy", region: "US", url: "https://www.federalreserve.gov/feeds/press_monetary.xml" },
  { name: "European Central Bank", region: "EU", url: "https://www.ecb.europa.eu/rss/press.html" },
  { name: "Bank of England", region: "UK", url: "https://www.bankofengland.co.uk/rss/news" },
  { name: "BIS", region: "GLOBAL", url: "https://www.bis.org/doclist/all_pressrels.rss" },
  { name: "US BEA", region: "US", url: "https://www.bea.gov/news/current-releases?feed=rss" },
  { name: "US EIA", region: "US", url: "https://www.eia.gov/rss/todayinenergy.xml" },
  { name: "CNBC Finance", region: "GLOBAL", url: "https://www.cnbc.com/id/10001147/device/rss/rss.html" },
  { name: "BBC Business", region: "GLOBAL", url: "https://feeds.bbci.co.uk/news/business/rss.xml" },
  { name: "The Guardian Economics", region: "GLOBAL", url: "https://www.theguardian.com/business/economics/rss" }
];

const CACHE_TTL = 60 * 1000;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
let CACHE = { at: 0, payload: null };
let refreshInFlight = null;

const SYMBOL_RULES = [
  { symbols: ["XAUUSD"], re: /\b(gold|xau|bullion)\b/i },
  { symbols: ["XAGUSD"], re: /\b(silver|xag)\b/i },
  { symbols: ["XAUUSD", "XAGUSD"], re: /\b(precious metals?)\b/i },
  { symbols: ["US30", "SPX500", "NAS100"], re: /\b(fed|fomc|powell|interest rate|inflation|cpi|pce|gdp|jobs|nonfarm|nfp|recession|treasury|yield)\b/i },
  { symbols: ["EURUSD"], re: /\b(ecb|lagarde|eurozone|euro area|euro)\b/i },
  { symbols: ["GBPUSD"], re: /\b(bank of england|boe|bailey|uk inflation|britain|british)\b/i },
  { symbols: ["USOIL", "UKOIL"], re: /\b(oil|crude|opec|eia|gasoline|energy)\b/i },
  { symbols: ["BTCUSD", "ETHUSD"], re: /\b(bitcoin|btc|ethereum|eth|crypto|stablecoin)\b/i },
  { symbols: ["USDJPY"], re: /\b(boj|bank of japan|ueda|yen|japan)\b/i }
];

const HIGH_IMPACT = /\b(fed|fomc|powell|ecb|boe|boj|interest rate|rate hike|rate cut|inflation|cpi|pce|gdp|nonfarm|nfp|jobs report|recession|opec|war|sanction|tariff|central bank decision)\b/i;
const MED_IMPACT = /\b(central bank|monetary|fiscal|trade|oil|gold|silver|market|stock|bond|yield|dollar|earnings|economic outlook)\b/i;

function decodeXml(value = "") {
  return String(value)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n) => {
      try { return String.fromCodePoint(Number(n)); } catch { return ""; }
    })
    .replace(/&#x([\da-f]+);/gi, (_, n) => {
      try { return String.fromCodePoint(parseInt(n, 16)); } catch { return ""; }
    })
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tagValue(block, names) {
  for (const name of names) {
    const escaped = name.replace(/[.*+?^|[\]\\]/g, "\\$&");
    const re = new RegExp("<" + escaped + "(?:\\s[^>]*)?>([\\s\\S]*?)<\\/" + escaped + "\\s*>", "i");
    const match = block.match(re);
    if (match) return match[1];
  }
  return "";
}

function tagSymbols(title, description) {
  const text = title + " " + description;
  const out = new Set();
  for (const rule of SYMBOL_RULES) {
    if (rule.re.test(text)) rule.symbols.forEach((symbol) => out.add(symbol));
  }
  return [...out];
}

function tagImpact(title, description) {
  const text = title + " " + description;
  if (HIGH_IMPACT.test(text)) return "HIGH";
  if (MED_IMPACT.test(text)) return "MEDIUM";
  return "LOW";
}

function parseFeed(xml, feed) {
  const blocks = String(xml || "").match(/<(?:item|entry)(?:\s[^>]*)?>[\s\S]*?<\/(?:item|entry)\s*>/gi) || [];
  return blocks.slice(0, 30).map((block) => {
    const title = decodeXml(tagValue(block, ["title"]));
    const description = decodeXml(tagValue(block, ["description", "summary", "content:encoded", "content"])).slice(0, 500);
    const dateRaw = tagValue(block, ["pubDate", "published", "updated", "dc:date"]);
    const parsedDate = dateRaw ? new Date(decodeXml(dateRaw)) : null;
    const publishedAt = parsedDate && Number.isFinite(parsedDate.getTime()) ? parsedDate.toISOString() : null;

    let link = "";
    const atomLink = block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?\s*>/i);
    if (atomLink) link = decodeXml(atomLink[1]);
    else link = decodeXml(tagValue(block, ["link", "guid"]));

    try {
      const parsedUrl = new URL(link);
      if (!["http:", "https:"].includes(parsedUrl.protocol)) link = "";
    } catch { link = ""; }

    if (!title || !link) return null;
    return {
      title: title.slice(0, 240),
      description,
      source: feed.name,
      region: feed.region,
      url: link,
      publishedAt,
      symbols: tagSymbols(title, description),
      impact: tagImpact(title, description)
    };
  }).filter(Boolean);
}

async function readFeed(feed) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5500);
  try {
    const response = await fetch(feed.url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "MarketNewsReader/1.0",
        "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8"
      }
    });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const xml = await response.text();
    return { items: parseFeed(xml, feed), ok: true };
  } catch {
    return { items: [], ok: false };
  } finally {
    clearTimeout(timeout);
  }
}

function normalizeUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid"].forEach((key) => url.searchParams.delete(key));
    return url.toString().replace(/\/$/, "");
  } catch {
    return String(rawUrl || "").toLowerCase().trim();
  }
}

async function buildPayload() {
  const results = await Promise.all(FEEDS.map(readFeed));
  const unique = new Map();

  for (const result of results) {
    for (const item of result.items) {
      const key = normalizeUrl(item.url) || item.title.toLowerCase();
      const previous = unique.get(key);
      if (!previous || (!previous.publishedAt && item.publishedAt)) unique.set(key, item);
    }
  }

  const now = Date.now();
  const items = Array.from(unique.values())
    .filter((item) => {
      if (!item.publishedAt) return true;
      const age = now - Date.parse(item.publishedAt);
      return age >= -MAX_FUTURE_SKEW_MS && age <= MAX_AGE_MS;
    })
    .sort((a, b) => (Date.parse(b.publishedAt || 0) || 0) - (Date.parse(a.publishedAt || 0) || 0));

  return {
    updatedAt: new Date(now).toISOString(),
    sourceCount: results.filter((result) => result.ok).length,
    sourceTotal: FEEDS.length,
    sourceFailures: results.filter((result) => !result.ok).length,
    itemCount: items.length,
    items
  };
}

async function getCachedPayload() {
  if (CACHE.payload && Date.now() - CACHE.at < CACHE_TTL) return CACHE.payload;
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = buildPayload()
    .then((payload) => {
      if (payload.sourceCount > 0 || !CACHE.payload) CACHE = { at: Date.now(), payload };
      return payload.sourceCount > 0 || !CACHE.payload ? payload : CACHE.payload;
    })
    .finally(() => { refreshInFlight = null; });

  return refreshInFlight;
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const symbol = String(req.query.symbol || "").toUpperCase().trim();
    const impact = String(req.query.impact || "").toUpperCase().trim();
    const parsedLimit = parseInt(req.query.limit, 10);
    const limit = Math.min(100, Math.max(1, Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 60));

    if (impact && !["HIGH", "MEDIUM", "LOW"].includes(impact)) {
      return res.status(400).json({ error: "Impact harus HIGH, MEDIUM, atau LOW." });
    }

    const payload = await getCachedPayload();
    let items = payload.items;
    if (symbol) items = items.filter((item) => item.symbols.includes(symbol));
    if (impact) items = items.filter((item) => item.impact === impact);
    items = items.slice(0, limit);

    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=180");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.status(200).json({ ...payload, itemCount: items.length, items });
  } catch {
    return res.status(502).json({
      error: "Agregator berita belum dapat mengambil sumber RSS.",
      sourceCount: 0,
      sourceTotal: FEEDS.length,
      itemCount: 0,
      items: []
    });
  }
};
