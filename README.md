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
- `GET /api/pro-snapshot?market=CRYPTO&symbol=BTC&interval=1m`
  - Mengambil OHLC provider, memvalidasi candle, mendeteksi gap/invalid data, membangun `snapshot_id` dan hash, serta menandai candle terakhir `FORMING` hanya bila periode provider belum berakhir.
  - REST snapshot selalu `UNVERIFIED` kecuali kelak ada stream heartbeat yang benar-benar terverifikasi. Tidak ada klaim tick streaming.
  - `aiContext.ready` tetap `false` sampai stream dan timestamp event terverifikasi.
- `GET /api/market-quote?market=US&symbol=AAPL`
  - Finnhub untuk saham US.
  - Twelve Data `price` untuk Metal, Crypto, dan IDX. Data IDX tercatat EOD (end-of-day) dan memerlukan paket Pro menurut daftar exchange Twelve Data.
- `/api/news` tetap menjadi feed berita RSS pendamping; berita bukan sumber harga atau sinyal teknikal.

## Data integrity

- Tidak ada candle sintetis, harga demo, atau fallback Yahoo/Binance.
- Jika simbol tidak tersedia pada provider atau paket API, terminal menampilkan status data tidak tersedia.
- Refresh market data berjalan dengan polling 30 detik; ini bukan jaminan tick 1 detik atau streaming exchange.
- Chart dan Market Intelligence menggunakan candle dari `snapshot_id` yang sama. Indikator PRO hanya menghitung candle berstatus closed; candle `FORMING` dari OHLC provider ditampilkan terpisah dan tidak dicampur ke indikator closed-candle.
- Quote terpisah hanya untuk tampilan harga, tidak pernah menimpa OHLC chart atau input Market Intelligence.
- Normalizer menolak OHLC yang mustahil; tidak mengoreksi high/low secara otomatis.
- Snapshot REST bukan streaming real-time. Selama adapter WebSocket provider belum aktif dan terverifikasi, UI wajib menyebut `UNVERIFIED` dan tidak boleh menyebutnya LIVE.
- Untuk IDX, exchange Twelve Data memakai kode `XIDX`; listing exchange menyatakan data EOD dan minimum paket individual Pro. Periksa juga ketersediaan simbol, batas kredit, dan hak akses akun.
