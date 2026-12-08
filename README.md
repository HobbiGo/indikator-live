# Indikator Live — Audit Remediation

This branch is an isolated remediation preview based on the newer server-side XAU/USD stream work. It does not modify `main`, production, or the older `feature/real-live-no-demo` branch.

## Customer-facing data presentation

- Customer UI and browser API responses use neutral market-data terminology; upstream vendor names and internal provider metadata are not displayed.
- API credentials remain server-side environment variables. They must never be embedded in browser code, browser storage, URLs rendered to customers, or client API responses.
- The dashboard may display the last valid source timestamp, receipt time, data age, and stale/offline status. Do not claim a guaranteed one-second feed when the actual instrument is delivered by snapshots or delayed data.
- Missing, stale, or invalid market data must never be replaced with synthetic prices, candles, ticks, or volume.
- M30 is available in the terminal selector and maps to the 30-minute history interval.

## Internal market-data configuration

The server currently uses the following environment variables:

- `TWELVEDATA_API_KEY` for OHLC history and the XAU/USD WebSocket upstream.
- `FINNHUB_API_KEY` for US-market quote snapshots.

These names and credentials are internal configuration only. Never disclose them in customer-facing UI or responses.

## Current technical components

- `api/market-history.js`: server-side OHLC history endpoint, including M1/M5/M15/M30/H1/H4/D1.
- `api/market-quote.js`: server-side quote endpoint with source timestamps where available.
- `api/market-stream.js`: server-side WebSocket proxy for XAU/USD; credentials remain on the server.
- `lib/m1-candle-engine.js`: aggregates actual timestamped ticks into M1 OHLC and rejects invalid/late ticks.
- `tests/m1-candle-engine.test.js`: deterministic tests for candle aggregation and timestamp handling.

## Launch blockers — do not open paid customer access yet

1. Market history, quote, and WebSocket endpoints still need customer session authentication and subscription-entitlement checks.
2. Durable per-customer monthly quota enforcement is not implemented.
3. The XAU/USD stream currently opens an upstream connection per browser terminal connection. A shared server-side feed with controlled fan-out is required before multi-customer scale.
4. Payment verification and automatic subscription activation are not connected.
5. Email verification, password reset, login rate limits, abuse protection, and admin audit review must be completed with the customer portal.
6. Runtime tests against the actual Vercel Preview environment and the configured market-data account are still required.

## Safety and deployment

- Do not merge this branch into `main` until review and tests pass.
- Do not deploy the older `feature/real-live-no-demo` branch: its browser code contains direct API-key entry/storage and direct provider connections.
- No production database migration, production deployment, or production credential change is part of this audit branch.
