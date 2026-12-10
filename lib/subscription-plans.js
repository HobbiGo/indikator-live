const MARKET_KEYS = Object.freeze(["METAL", "CRYPTO", "IDX", "US"]);

const PLANS = Object.freeze({
  standard: Object.freeze({
    id: "standard",
    name: "Standard",
    billingInterval: "month",
    markets: MARKET_KEYS,
    features: Object.freeze([
      "market_overview",
      "watchlist",
      "candles",
      "ma",
      "macd",
      "rsi",
      "bollinger_bands",
      "basic_analysis"
    ])
  }),
  pro: Object.freeze({
    id: "pro",
    name: "Pro",
    billingInterval: "month",
    markets: MARKET_KEYS,
    features: Object.freeze([
      "market_overview",
      "watchlist",
      "candles",
      "ma",
      "macd",
      "rsi",
      "bollinger_bands",
      "basic_analysis",
      "adx",
      "stochastic",
      "multi_timeframe",
      "market_alerts",
      "ai_market_insights"
    ])
  }),
  premium: Object.freeze({
    id: "premium",
    name: "Premium",
    billingInterval: "month",
    markets: MARKET_KEYS,
    features: Object.freeze([
      "market_overview",
      "watchlist",
      "candles",
      "ma",
      "macd",
      "rsi",
      "bollinger_bands",
      "basic_analysis",
      "adx",
      "stochastic",
      "multi_timeframe",
      "market_alerts",
      "ai_market_insights",
      "advanced_screening",
      "deep_ai_analysis",
      "analysis_history",
      "export_reports"
    ])
  })
});

function getPlan(planId) {
  if (typeof planId !== "string") return null;
  return PLANS[planId.trim().toLowerCase()] || null;
}

function isSubscriptionActive(subscription, nowMs = Date.now()) {
  if (!subscription || subscription.status !== "active") return false;
  const expiresAt = Date.parse(subscription.currentPeriodEnd || "");
  return Number.isFinite(expiresAt) && expiresAt > nowMs;
}

function canAccessMarket(subscription, market, nowMs = Date.now()) {
  if (!isSubscriptionActive(subscription, nowMs)) return false;
  const plan = getPlan(subscription.planId);
  return Boolean(plan && plan.markets.includes(String(market || "").toUpperCase()));
}

function canAccessFeature(subscription, feature, nowMs = Date.now()) {
  if (!isSubscriptionActive(subscription, nowMs)) return false;
  const plan = getPlan(subscription.planId);
  return Boolean(plan && plan.features.includes(String(feature || "").trim()));
}

module.exports = {
  MARKET_KEYS,
  PLANS,
  getPlan,
  isSubscriptionActive,
  canAccessMarket,
  canAccessFeature
};
