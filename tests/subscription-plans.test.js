const test = require("node:test");
const assert = require("node:assert/strict");
const {
  MARKET_KEYS,
  getPlan,
  isSubscriptionActive,
  canAccessMarket,
  canAccessFeature
} = require("../lib/subscription-plans");

const now = Date.parse("2026-12-10T00:00:00.000Z");
const active = {
  status: "active",
  planId: "pro",
  currentPeriodEnd: "2027-01-10T00:00:00.000Z"
};

test("all paid plans use monthly billing and include the four requested markets", () => {
  for (const id of ["standard", "pro", "premium"]) {
    const plan = getPlan(id);
    assert.equal(plan.billingInterval, "month");
    assert.deepEqual(plan.markets, MARKET_KEYS);
  }
});

test("feature access increases by tier without changing market coverage", () => {
  assert.equal(getPlan("standard").features.includes("basic_analysis"), true);
  assert.equal(getPlan("standard").features.includes("ai_market_insights"), false);
  assert.equal(getPlan("pro").features.includes("ai_market_insights"), true);
  assert.equal(getPlan("pro").features.includes("deep_ai_analysis"), false);
  assert.equal(getPlan("premium").features.includes("deep_ai_analysis"), true);
});

test("unknown plans fail closed", () => {
  assert.equal(getPlan("enterprise"), null);
  assert.equal(canAccessMarket({...active, planId: "unknown"}, "US", now), false);
});

test("expired or inactive subscriptions cannot access paid features or markets", () => {
  const expired = {...active, currentPeriodEnd: "2026-12-09T23:59:59.000Z"};
  const canceled = {...active, status: "canceled"};
  assert.equal(isSubscriptionActive(expired, now), false);
  assert.equal(canAccessMarket(expired, "CRYPTO", now), false);
  assert.equal(canAccessFeature(canceled, "ai_market_insights", now), false);
});

test("active Pro subscription can access all four markets and Pro features only", () => {
  for (const market of MARKET_KEYS) assert.equal(canAccessMarket(active, market, now), true);
  assert.equal(canAccessFeature(active, "ai_market_insights", now), true);
  assert.equal(canAccessFeature(active, "deep_ai_analysis", now), false);
});
