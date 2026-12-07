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

## API routes

- `GET /api/market-history?market=METAL&symbol=XAU&interval=1m`
  - Mengambil OHLC dari Twelve Data `time_series`.
  - Interval aplikasi: `1m`, `5m`, `15m`, `1h`, `4h`, `1d`.
- `GET /api/market-quote?market=US&symbol=AAPL`
  - Finnhub untuk saham US.
  - Twelve Data `price` untuk Metal, Crypto, dan IDX.
- `/api/news` tetap menjadi feed berita RSS pendamping; berita bukan sumber harga atau sinyal teknikal.

## Data integrity

- Tidak ada candle sintetis, harga demo, atau fallback Yahoo/Binance.
- Jika simbol tidak tersedia pada provider atau paket API, terminal menampilkan status data tidak tersedia.
- Refresh market data berjalan dengan polling 30 detik; ini bukan jaminan tick 1 detik atau streaming exchange.
- Indikator dihitung dari candle OHLC yang dikembalikan provider. Quote terpisah dapat digunakan untuk menampilkan harga terakhir, tetapi tidak mengubah candle historis.
- Periksa ketersediaan simbol, exchange, batas kredit, dan hak akses pada akun Finnhub/Twelve Data.
