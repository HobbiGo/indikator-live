# Trading Analyzer PRO — Implementation Workstream 1–7

Branch: feature/real-live-no-demo

This work remains isolated to `feature/real-live-no-demo`; it does not touch `main` or Production. The PRO snapshot path is now connected to the Preview dashboard.

## What was added

- lib/pro-engine.js: canonical candle contract, decimal-string preservation, OHLC/timeframe validation, timestamp-keyed merge, gap detection, closed-candle-only market context, snapshot hash, and exchange comparison report.
- test/pro-engine.test.js: Node built-in tests for validation, merge protection, gap detection, unverified snapshot state, and exact last-closed comparison.

## Workstream status

1. **Data Foundation — integrated baseline.** Twelve Data REST is routed through a dedicated snapshot endpoint; OHLC validation rejects impossible bars, gaps/rejected bars are recorded, and REST is never labelled LIVE.
2. **Live Candle Engine — partial, provider REST only.** The dashboard refreshes provider OHLC snapshots every 30 seconds. A true provider WebSocket adapter, verified event timestamps, heartbeat, reconnect, and REST resync are not implemented yet. No tick is fabricated.
3. **Snapshot Builder — integrated.** Snapshot ID/hash, candle status, data quality metadata, provider provenance, and a fail-closed AI context are returned by `/api/pro-snapshot`.
4. **Visual Candle Sync — integrated for REST snapshots.** The chart consumes the snapshot candles, highlights a provider-supplied `FORMING` candle, and exposes snapshot ID/status. The separate quote cannot mutate chart OHLC.
5. **Market Intelligence — integrated baseline.** Existing dashboard indicators and descriptive context consume closed candles from the same snapshot. Forming candles are excluded. Multi-timeframe confluence, robust structure evaluation, and historical performance evaluation remain.
6. **AI Analysis — not connected.** Snapshot includes a constrained AI context contract. No AI provider call is made by this module and no AI result is represented as completed.
7. **Final Testing — partial.** Automated unit tests were added. They must be run in the project environment, then provider integration, reconnect, stale-data, visual parity, and preview runtime tests must pass.

## Important status rules

- A snapshot is UNVERIFIED by default.
- It may be labelled LIVE only when the caller supplies a verified stream heartbeat timestamp and explicitly confirms the stream.
- A REST candle timestamp is not treated as a provider event timestamp. Latency remains null unless a real provider timestamp is supplied.
- Missing intervals are reported as gaps; no candle interpolation is performed.
- The module does not generate demo prices, execute trades, or produce buy/sell instructions.

## Integration gates

Remaining gates before claiming a fully real-time PRO engine:
1. Verify each provider's actual WebSocket entitlement and commercial display rights by asset class.
2. Implement provider-specific WebSocket adapters with heartbeat, reconnect/backoff, event timestamps, and REST resync.
3. Reconcile each closed stream candle with provider-native REST OHLC; reject conflicts and preserve audit events.
4. Connect a real AI service only after snapshot + analytics grounding is complete; the current technical commentary is deterministic dashboard text, not an OpenAI response.
5. Run automated tests, Preview runtime checks, stale/disconnect tests, and chart/snapshot parity checks after the requested implementation stages are complete.

No Production or main changes are part of this work.
