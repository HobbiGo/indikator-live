# Market Intelligence — Phases 1–4

## Phase 1 — Gold & Crypto Spot Catalog
- Serve a curated, explicit instrument directory through `/api/market-catalog`.
- Keep provider availability separate from instrument existence.
- Do not claim that a curated list represents every asset or every exchange.

## Phase 2 — Historical Market Flow
- Serve provider-backed candle history through `/api/market-flow`.
- Directional up/down candle volume is a candle-colour proxy only.
- Never label this proxy as exchange aggressor buy/sell volume or true order flow.

## Phase 3 — Order Book & Liquidity
- `/api/market-orderbook` deliberately returns NOT_CONNECTED until an exchange-specific depth feed is configured.
- Crypto depth must be venue-specific and sequence/checksum validated.
- Gold OTC has no single consolidated global order book; identify a venue or liquidity provider before displaying depth.

## Phase 4 — Market Data Quality
- Preserve provider, fetchedAt, REST/stream mode, and explicit unavailable states.
- Reject invalid OHLC rows and duplicate timestamps.
- Never replace missing provider data with synthetic values.
- REST snapshots must not be labelled tick-by-tick LIVE.

## Deployment and validation
- This branch is for isolated development and review.
- Keep API keys in server-side environment variables.
- Run the repository's existing Node tests and inspect Preview before merging.
- No Production deployment is performed by this change.
