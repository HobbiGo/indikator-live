# indikator-live — Market Learning Lab

Repository utama: https://github.com/HobbiGo/indikator-live

## Tujuan
Aplikasi observasi pasar real-time untuk pembelajaran data pasar. Aplikasi menampilkan quote yang disediakan provider, snapshot candlestick OHLC, volume, EMA 20, ATR 14, serta pemeriksaan kualitas/freshness data.

Aplikasi ini bukan layanan rekomendasi investasi, bukan terminal sinyal, dan tidak memberikan instruksi transaksi.

## Halaman
- `index.html`: Market Learning Lab, responsif untuk ponsel dan desktop.
- `execution.html`: halaman pemberitahuan bahwa execution plan telah dihentikan dan dialihkan ke mode edukasi.
- `api/market-quote.js`: quote provider (Finnhub/Twelve Data sesuai market dan konfigurasi).
- `api/market-history.js`: snapshot histori OHLC dari Twelve Data.
- `api/market-stream.js`: endpoint stream Finnhub untuk lingkungan non-production; endpoint ini secara eksplisit menolak Production.
- `lib/candle-engine.js`: mesin agregasi candle dari tick.
- `lib/market-data-quality.js`: normalisasi dan pemeriksaan integritas histori candle.

## Status data — penting
Quote diperbarui berkala dari endpoint provider. Frekuensi dan keterlambatan ditentukan oleh provider, paket API, bursa, serta konfigurasi deployment. Histori OHLC adalah snapshot REST. Dashboard tidak mengklaim snapshot REST sebagai tick-by-tick streaming.

Untuk mengaktifkan feed tick produksi, diperlukan endpoint streaming production yang aman, pembatasan koneksi/kuota, autentikasi atau kontrol akses yang sesuai, serta pengujian deployment dan provider. Jangan menampilkan badge LIVE jika hanya menerima quote berkala atau snapshot.

## Environment variables
- `TWELVEDATA_API_KEY`: diperlukan untuk quote METAL/CRYPTO dan histori OHLC.
- `FINNHUB_API_KEY`: diperlukan untuk quote saham US dan stream Finnhub di lingkungan yang diizinkan.

Simpan API key hanya di Environment Variables server deployment. Jangan menaruh key provider di browser atau repository.

## Timeframe histori
1m, 5m, 15m, 1h, 4h, 1d — sesuai dukungan provider dan kuota paket.

## Pengembangan
- Pertahankan validasi input dan batas waktu request pada API.
- Uji status provider, simbol tidak valid, rate limit, timeout, candle duplikat, candle rusak, dan data stale.
- Jangan mengubah snapshot menjadi klaim real-time tick.
- Perubahan besar diuji di branch terpisah sebelum digabung ke main dan dipromosikan ke production.

## GitHub Pages mode
The static GitHub Pages site can render the educational dashboard and run the browser-side Conditional Market Engine. GitHub Pages does not execute the repository's serverless `/api/*` functions or protect provider API keys. When those endpoints are unavailable, the page falls back to clearly labeled synthetic demo candles so chart controls, EMA overlays, BUY/SELL classification markers, multi-timeframe examples, and historical simulation UI can be tested. Synthetic demo values are not market quotes and must not be interpreted as current prices.

For provider-backed market snapshots, deploy the API routes on a serverless host with provider credentials stored as server-side environment variables, then configure a secure API base URL. Never embed provider secrets in static HTML or browser JavaScript.

The Conditional Market Engine is deterministic and rule-based, not an AI model. BUY/SELL labels are educational historical classifications, not recommendations or execution instructions. Backtest results are illustrative, can contain overlapping observations, and do not model a real portfolio.


## Market Intelligence phases 1–4 (development branch)
- `api/market-catalog.js`: curated Gold/Silver and crypto reference instruments. Catalog membership does not guarantee quote entitlement.
- `api/market-flow.js`: provider-backed REST candle history with up/down candle-volume proxy. This is not exchange aggressor buy/sell flow.
- `api/market-orderbook.js`: explicit `NOT_CONNECTED` response until a validated venue-specific depth feed is configured; no synthetic bid/ask.
- `market-intelligence.js`: browser panels for catalog, historical flow, and order-book availability.
- `docs/market-intelligence-phase-1-4.md`: scope, limitations, and deployment rules.
- `tests/market-intelligence-api.test.js`: API boundary and browser-script syntax tests.

All new endpoints require the existing server-side `TWELVEDATA_API_KEY` for provider-backed history. Order-book depth is intentionally unavailable until a real exchange/venue feed is selected and configured. These changes must pass CI and Preview verification before merge or Production deployment.
