# Conditional Intelligence — Educational Edition

The module classifies historical candles as BUY, SELL, or NEUTRAL using EMA 20/50 alignment, RSI 14 zones, and one-candle momentum. The alignment score is a rule-agreement score, not a probability or expected return.

## Visual layer
- BUY/SELL markers are attached to the candle that completed the rule set.
- Trend ribbon markers summarize the same historical classifications.
- Supply and demand observations are descriptive recent-range zones, not validated institutional order blocks.
- Multi-timeframe rows are independent classifications from REST snapshots.

## Simulation methodology
A historical label is evaluated at candle close. The illustrative entry is the next candle open and exit is the close after the configured fixed horizon. The example applies configurable fee and slippage assumptions on both sides. Signals can overlap; there is no portfolio, capital allocation, position sizing, or concurrent-position model. Results are educational diagnostics, not trading performance or a forecast.

## Data limits
The dashboard uses the existing Twelve Data REST history endpoint. Multi-timeframe reads are separate snapshots and can be delayed, incomplete, rate-limited, or unavailable. No tick-by-tick feed or AI/ML model is claimed.
