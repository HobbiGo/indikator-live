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

function decodeXml(value = "") {
  return String(value)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tagValue(block, names) {
  for (const name of names) {
    const re = new RegExp("<" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)<\\/" + name + "\\s*>", "i");
    const match = block.match(re);
    if (match) return match[1];
  }
  return "";
}

function parseFeed(xml, feed) {
  const blocks = xml.match(/<(?:item|entry)(?:\s[^>]*)?>[\s\S]*?<\/(?:item|entry)\s*>/gi) || [];
  return blocks.slice(0, 30).map((block) => {
    const title = decodeXml(tagValue(block, ["title"]));
    const description = decodeXml(tagValue(block, ["description", "summary", "content:encoded", "content"])).slice(0, 500);
    const dateRaw = tagValue(block, ["pubDate", "published", "updated", "dc:date"]);
    const date = dateRaw ? new Date(decodeXml(dateRaw)) : null;
    let link = "";
    const linkTag = block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?\s*>/i);
    if (linkTag) link = linkTag[1];
    else link = decodeXml(tagValue(block, ["link", "guid"]));
    try {
      const parsed = new URL(link);
      if (!["http:", "https:"].includes(parsed.protocol)) link = "";
    } catch { link = ""; }
    if (!title || !link) return null;
    return {
      title: title.slice(0, 240),
      description,
      source: feed.name,
      region: feed.region,
      url: link,
      publishedAt: date && Number.isFinite(date.getTime()) ? date.toISOString() : null
    };
  }).filter(Boolean);
}

async function readFeed(feed) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5500);
  try {
    const response = await fetch(feed.url, {
      signal: controller.signal,
      headers: { "User-Agent": "MarketNewsReader/1.0", "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8" }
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

const { requireActiveSubscription } = require("../lib/auth");

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const customer = await requireActiveSubscription(req, res);
  if (!customer) return;

  const results = await Promise.all(FEEDS.map(readFeed));
  const unique = new Map();
  for (const result of results) {
    for (const item of result.items) {
      const key = item.url || item.title.toLowerCase();
      if (!unique.has(key)) unique.set(key, item);
    }
  }

  const now = Date.now();
  const items = Array.from(unique.values())
    .filter((item) => !item.publishedAt || now - Date.parse(item.publishedAt) <= 7 * 24 * 60 * 60 * 1000)
    .sort((a, b) => (Date.parse(b.publishedAt || 0) || 0) - (Date.parse(a.publishedAt || 0) || 0))
    .slice(0, 60);

  res.setHeader("Cache-Control", "public, s-maxage=120, stale-while-revalidate=300");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  return res.status(200).json({
    updatedAt: new Date().toISOString(),
    sourceCount: results.filter((r) => r.ok).length,
    sourceTotal: FEEDS.length,
    itemCount: items.length,
    items
  });
};
