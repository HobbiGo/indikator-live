# Trading Analyzer PRO — Implementation Workstream 1–7

Branch: feature/real-live-no-demo

This is an isolated foundation addition. It does not replace the current dashboard, provider routes, or production deployment.

## What was added

- lib/pro-engine.js: canonical candle contract, decimal-string preservation, OHLC/timeframe validation, timestamp-keyed merge, gap detection, closed-candle-only market context, snapshot hash, and exchange comparison report.
- test/pro-engine.test.js: Node built-in tests for validation, merge protection, gap detection, unverified snapshot state, and exact last-closed comparison.

## Workstream status

1. **Data Foundation — partial.** Canonical validation and normalization primitives exist. Provider adapters, source-specific timestamp semantics, and a production gateway are not connected.
2. **Live Candle Engine — partial.** Deterministic merge and gap detection exist. A verified exchange WebSocket adapter, heartbeat transport, reconnect loop, and REST backfill are not connected.
3. **Snapshot Builder — foundation added.** Snapshot contract, unique ID, hash, quality evidence, and conservative status handling exist. Existing dashboard and APIs do not yet consume it.
4. **Visual Candle Sync — not yet integrated.** Comparison helper exists. The chart still needs to consume the same snapshot and display provider, timeframe, status, latency, gap count, and FORMING state.
5. **Market Intelligence — foundation added.** Trend, EMA20/EMA50, RSI14, 20-candle range, and volatility context use closed candles only. ADX, MACD, multi-timeframe confluence, robust structure detection, and historical evaluation remain.
6. **AI Analysis — not connected.** Snapshot includes a constrained AI context contract. No AI provider call is made by this module and no AI result is represented as completed.
7. **Final Testing — partial.** Automated unit tests were added. They must be run in the project environment, then provider integration, reconnect, stale-data, visual parity, and preview runtime tests must pass.

## Important status rules

- A snapshot is UNVERIFIED by default.
- It may be labelled LIVE only when the caller supplies a verified stream heartbeat timestamp and explicitly confirms the stream.
- A REST candle timestamp is not treated as a provider event timestamp. Latency remains null unless a real provider timestamp is supplied.
- Missing intervals are reported as gaps; no candle interpolation is performed.
- The module does not generate demo prices, execute trades, or produce buy/sell instructions.

## Integration gates

Do not wire this module into the current dashboard until:
1. Existing fetchPublicYahooHistory and onTick paths are audited against the no-fallback/no-synthetic-candle policy.
2. The chosen provider's actual streaming support and account entitlement are verified per market.
3. REST bootstrap and stream updates are reconciled against provider-native closed candles.
4. Unit tests and Preview runtime checks pass.

No Production or main changes are part of this work.
