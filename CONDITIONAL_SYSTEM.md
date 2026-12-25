# Conditional BUY & SELL Intelligence — Research Edition

Educational market-observation and historical simulation only. Classifications are rule-based research labels, not personalized investment advice or instructions to trade. No claim of AI inference or tick-by-tick live streaming is made.

## Engine
- `signal-engine.js`: deterministic EMA/RSI/ATR feature calculations, per-candle BUY/SELL/NEUTRAL classifications, and a no-lookahead historical simulation.
- Signal is calculated at candle close; simulated entry is next candle open; exit is after a configurable fixed number of candles (default 3).
- Default friction assumption: 10 bps fee + 5 bps slippage per side. Change in the UI/test options to match a documented venue; defaults are illustrative only.
- Warm-up candles remain NEUTRAL until sufficient history exists.
- Markers are derived from the same classification result shown in the historical table/summary.

## Validation
Run `node --test tests/signal-engine.test.js`.
The synthetic tests check indicator warm-up, deterministic labels, signal timing, and metric bounds. They do not replace provider-data validation or out-of-sample testing.

## Known limitations
- Provider REST history is a snapshot; availability, coverage, timezone, and delay depend on provider plan.
- The simple fixed-horizon backtest does not model spreads, funding, borrow, market impact, partial fills, or overlapping positions.
- Gold and crypto quote conventions may differ. Validate provider symbol mapping and units before interpreting results.
- Historical results do not predict future performance.
