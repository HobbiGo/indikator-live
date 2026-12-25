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
