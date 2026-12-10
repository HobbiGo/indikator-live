# indikator-live

Trading Analyzer terminal dengan dua penyedia data pasar:

- **Twelve Data** — histori OHLC/candlestick untuk Metal, Crypto, US, dan IDX sesuai ketersediaan simbol dan paket.
- **Finnhub** — quote saham US. Untuk market lain, quote menggunakan endpoint harga Twelve Data jika simbol tersedia.

## Vercel Environment Variables

Tambahkan secret berikut pada project Vercel:

- `TWELVEDATA_API_KEY` — wajib untuk histori OHLC dan quote non-US.
- `FINNHUB_API_KEY` — wajib untuk quote saham US.
- `OPENAI_API_KEY` — wajib untuk penjelasan AI di Preview; hanya dipakai server-side.
- `AI_ANALYSIS_ENABLED=true` — mengaktifkan endpoint AI pada Preview. Endpoint sengaja menolak request pada Production.
- `OPENAI_MODEL` — opsional; default `gpt-4o-mini`.

Kedua key hanya dibaca oleh serverless API routes. Jangan menaruh key di `index.html`, browser storage, URL frontend, atau repository.

Setelah mengubah Environment Variables, buat deployment baru agar function menerima nilai terbaru.

## API routes

- `GET /api/market-history?market=METAL&symbol=XAU&interval=1m`
  - Mengambil OHLC dari Twelve Data `time_series`.
  - Interval aplikasi: `1m`, `5m`, `15m`, `1h`, `4h`, `1d`.
- `POST /api/ai-analysis` — menerima snapshot kanonis dan indikator tervalidasi; memanggil OpenAI dari server, lalu mengembalikan hasil JSON yang terikat pada `snapshotId`.
- `GET /api/market-quote?market=US&symbol=AAPL`
  - Finnhub untuk saham US.
  - Twelve Data `price` untuk Metal, Crypto, dan IDX. Data IDX tercatat EOD (end-of-day) dan memerlukan paket Pro menurut daftar exchange Twelve Data.
- `/api/news` tetap menjadi feed berita RSS pendamping; berita bukan sumber harga atau sinyal teknikal.

## Canonical market snapshot and AI

- `/api/market-history` now returns a versioned `snapshot` containing the selected market, provider, interval, UTC candle timestamps, OHLC rows, quality checks, current candle close, and a snapshot ID.
- Chart and technical indicators use the same snapshot candle series. A separately fetched quote is diagnostic only and does not overwrite the canonical snapshot price.
- REST snapshots are never labelled as verified LIVE streams. Stream diagnostics remain separate from REST data freshness.
- AI analysis is requested only when the user presses the AI button and at least 200 valid candles plus complete indicators are available. The response must echo the exact `snapshotId` before it is displayed.
- The AI route has a small per-instance Preview request throttle. This is a best-effort guard, not a substitute for a shared production rate limiter; keep the route disabled until a durable rate-limit/auth layer is configured.

## Data integrity

- Tidak ada candle sintetis, harga demo, atau fallback Yahoo/Binance.
- Jika simbol tidak tersedia pada provider atau paket API, terminal menampilkan status data tidak tersedia.
- Refresh market data berjalan dengan polling 30 detik; ini bukan jaminan tick 1 detik atau streaming exchange.
- Indikator dihitung dari candle OHLC yang dikembalikan provider. Quote terpisah dapat digunakan untuk menampilkan harga terakhir, tetapi tidak mengubah candle historis.
- Untuk IDX, exchange Twelve Data memakai kode `XIDX`; listing exchange menyatakan data EOD dan minimum paket individual Pro. Periksa juga ketersediaan simbol, batas kredit, dan hak akses akun.

## Live candle behavior

- Provider SSE ticks are merged into the selected chart only when both market and requested symbol match the active selection.
- Candle OHLC updates use the provider event timestamp; the one-second UI loop is only a countdown/refresh scheduler and never invents a price.
- The Finnhub stream gateway currently has mappings for supported Metal, Crypto, and US symbols. Provider entitlement and symbol availability still apply.
- IDX is intentionally restricted to Twelve Data EOD (1d). It must not be presented as a per-second live market.
- If the stream is unavailable, the chart keeps its last valid history and marks refresh/data status accordingly; it must not generate replacement prices.

## Monthly subscription entitlement foundation

lib/subscription-plans.js defines monthly Standard, Pro, and Premium entitlements. All three tiers include the four requested market groups (Metal/Silver, Crypto, IDX, and US); higher tiers unlock additional analysis features. Unknown plans, inactive subscriptions, and expired billing periods fail closed.

This is the entitlement catalog only. Payment collection, webhook verification, and persistent subscription records are not enabled until a payment provider and its server-side credentials are configured. Do not treat a frontend plan selection as proof of payment.
