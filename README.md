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
