# indikator-live

Trading Analyzer terminal dengan dua penyedia data pasar:

- **Twelve Data** — histori OHLC/candlestick untuk Metal, Crypto, US, dan IDX sesuai ketersediaan simbol dan paket.
- **Finnhub** — quote saham US. Untuk market lain, quote menggunakan endpoint harga Twelve Data jika simbol tersedia.

## Vercel Environment Variables

Tambahkan secret berikut pada project Vercel:

- `TWELVEDATA_API_KEY` — wajib untuk histori OHLC dan quote non-US.
- `FINNHUB_API_KEY` — wajib untuk quote saham US.

Kedua key hanya dibaca oleh serverless API routes. Jangan menaruh key di `index.html`, browser storage, URL frontend, atau repository.

Setelah mengubah Environment Variables, buat deployment baru agar function menerima nilai terbaru.

## XAU/USD WebSocket stream

- `GET /api/market-stream` upgrades to a WebSocket and proxies the Twelve Data `/v1/quotes/price` stream for `XAU/USD`.
- The Twelve Data API key is read only by the server from `TWELVEDATA_API_KEY`; it is never sent to the browser.
- The browser receives provider Unix timestamps and server-computed provider data age.
- M1 OHLC is aggregated from accepted WebSocket ticks. The provider timestamp determines the candle minute; late ticks for already-closed candles are ignored.
- No missing minutes are filled and no tick, price, or volume is fabricated. Twelve Data's price stream does not supply OHLC candles; volume remains unavailable unless a real volume field is supplied.
- Vercel WebSocket connections have a maximum function duration and reconnect automatically. Keep one HANZ XAU/USD terminal tab open during this initial single-user validation. This proxy opens an upstream provider connection per browser connection; it is not yet a multi-client shared-feed architecture.

## API routes

- `GET /api/market-history?market=METAL&symbol=XAU&interval=1m`
  - Mengambil OHLC dari Twelve Data `time_series`.
  - Interval aplikasi: `1m`, `5m`, `15m`, `1h`, `4h`, `1d`.
- `GET /api/market-quote?market=US&symbol=AAPL`
  - Finnhub untuk saham US.
  - Twelve Data `price` untuk Metal, Crypto, dan IDX. Data IDX tercatat EOD (end-of-day) dan memerlukan paket Pro menurut daftar exchange Twelve Data.
- `/api/news` tetap menjadi feed berita RSS pendamping; berita bukan sumber harga atau sinyal teknikal.

## Data integrity

- Tidak ada candle sintetis, harga demo, atau fallback Yahoo/Binance.
- Jika simbol tidak tersedia pada provider atau paket API, terminal menampilkan status data tidak tersedia.
- Refresh market data berjalan dengan polling 30 detik; ini bukan jaminan tick 1 detik atau streaming exchange.
- Indikator dihitung dari candle OHLC yang dikembalikan provider. Quote terpisah dapat digunakan untuk menampilkan harga terakhir, tetapi tidak mengubah candle historis.
- Untuk IDX, exchange Twelve Data memakai kode `XIDX`; listing exchange menyatakan data EOD dan minimum paket individual Pro. Periksa juga ketersediaan simbol, batas kredit, dan hak akses akun.


## Unified XAU/USD multi-timeframe engine

- Browser tick ingestion is handled by `lib/multi-timeframe-engine.js`.
- Every accepted provider tick is applied to M1, M5, M10, M15, M30, H1, and D1 buckets using UTC epoch boundaries.
- Empty time buckets are not synthesized. Out-of-order and duplicate ticks are rejected.
- Provider OHLC history seeds the selected timeframe; incoming ticks update the forming candle from the same tick stream.
- M10 and M30 are exposed through the history endpoint as Twelve Data `10min` and `30min` intervals. Provider entitlement and symbol support still apply.

## Persistent shared stream server (VPS)

The Vercel API route is retained for compatibility, but it opens one provider connection per browser and is not the recommended shared production relay. A separate always-on Node service is provided at `server/market-stream-server.js`.

Required VPS environment:
- `TWELVEDATA_API_KEY`
- `PORT` (optional; defaults to 8080)
- `HANZ_ALLOWED_ORIGINS` (comma-separated exact HTTPS origins; configure before exposing the service)
- `HANZ_STALE_AFTER_MS` (optional; defaults to 15000)

Run with `npm install && npm run stream`. The service maintains one upstream Twelve Data connection, broadcasts ticks to connected browsers, exposes `/health`, and marks the feed stale when no provider tick arrives within the configured threshold. Deploy it to an always-on host near the provider (Singapore is a reasonable first test location), terminate TLS at a trusted reverse proxy, and expose only `wss://`.

**Not yet production-connected:** the static browser client defaults to the existing same-origin `/api/market-stream` route. After deploying the VPS relay with TLS, set the `content` of `<meta name="hanz-stream-url" content="wss://YOUR-STREAM-HOST/" />` in `index.html` to its exact WSS URL. Add the website's exact HTTPS origin to `HANZ_ALLOWED_ORIGINS`. Verify the browser connects to that hostname and that the server `/health` endpoint reports fresh provider timestamps before treating the shared relay as active. A server location cannot improve delayed provider timestamps; verify `providerAgeMs` against the actual provider feed first.
