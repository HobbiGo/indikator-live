# indikator-live — AI Trading Analyzer PRO Terminal

Repo BAKU / UTAMA:
https://github.com/HobbiGo/indikator-live

Jangan bikin repo baru lagi. Semua update, semua file, semua deploy dari repo ini, branch main.

## Link Produksi (Baku)

Dashboard Utama (Live):
https://hobbigo.github.io/indikator-live/

Dashboard Utama (Vercel):
https://indikator-live.vercel.app/

Execution Plan - Entry + TP1-TP3 + SL - All Timeframes:
https://hobbigo.github.io/indikator-live/execution.html

Flow Indikator - Trend > Momentum > Volatility > Volume > Confluence:
https://hobbigo.github.io/indikator-live/premium.html

## Isi Repo

index.html = Dashboard utama, harga live, candle, Execution Plan T1-T3 live
execution.html = Tabel Execution Plan M1 M5 M15 H1 H2 H3 H4 D1, Entry + SL + TP1 TP2 TP3 + R:R, bisa ganti BTC/XAU dan BUY/SELL
premium.html = Flow indikator, cara baca sinyal
lib/ = Mesin live, candle-engine, market-data, market-data-quality
api/ = News

## Aturan Baku

1. Branch baku = main. Jangan deploy dari branch lain.
2. Jangan ubah mesin live yang sudah sesuai exchange (index.html / lib/market-data.js / lib/candle-engine.js).
3. Fitur baru = file baru (misal execution.html, premium.html), bukan timpa index.html.
4. Kirim kode pakai file .txt, bukan blok kode, bukan download .html.
5. Satu perubahan, satu commit, cek Ready dulu baru lanjut.

## Cara Baca Execution

Scalping = M1/M5. Intraday = H1/H2. Swing = H4/D1.
TP1 tutup 40%, TP2 tutup 30%, TP3 biarin 30% ikut tren.
Risk max 1-2% per trade.
Sinyal WAIT / CHOPPY = jangan entry, tunggu confluence kuat.
