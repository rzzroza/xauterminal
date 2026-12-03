# XAU Terminal — Implementation Plan

## Product

Terminal trading emas (XAU/USD) berbahasa Indonesia dengan dua halaman terpisah:

1. `/live` — Live Trading: chart candlestick real-time, panel order, posisi terbuka, riwayat, ringkasan akun.
2. `/backtest` — Realtime Backtest: simulasi bar-per-bar dengan play/pause/step/speed, equity curve, metrik, daftar trade, penanda entry/exit di chart.

Keduanya berbagi shell terminal (top bar, harga spot, status feed, navigasi).

## Data feed (Market Data Feed)

Tidak ada broker/API berbayar yang tersedia, jadi feed dibangun dari dua sumber publik yang diakses **server-side** (menghindari CORS dan menyembunyikan origin):

- **Spot XAU/USD** — `api.gold-api.com/price/XAU` (harga spot emas, update ±30 detik).
- **Tick + candle** — Binance `PAXG/USDT` (token emas beragun fisik, bergerak mengikuti XAU). Dipakai untuk tick 1–2 detik dan klines 1m/5m/15m/1H (paginasi 1000 bar/permintaan untuk data historis backtest).

**Kalibrasi:** semua OHLC PAXG dikalikan `ratio = spotXAU / lastPAXG`, sehingga chart, harga tick, dan spot di header konsisten. Rasio ditampilkan di status bar agar transparan.

Cache di memori server: spot 20 s, ticker 800 ms, klines 15 s (dengan dedupe request in-flight). Bila salah satu sumber gagal → fallback ke sumber lain, status feed menjadi `degraded` dan UI menampilkannya.

## Backend

- `server/market.ts` — fetcher + cache + normalisasi candle, ekspor `getQuote()`, `getCandles(interval, limit)`.
- `drizzle/schema.ts` — tabel Trade Vault:
  - `terminal_states` (clientId unik, state JSON: akun, posisi, riwayat) — 1 baris per perangkat.
  - `backtest_runs` (clientId, strategy, params, interval, bars, metrics, trades, createdAt).
- `server/db.ts` — query `getTerminalState`, `saveTerminalState`, `saveBacktestRun`, `listBacktestRuns`, `deleteBacktestRun`.
- `server/routers.ts` — `market.quote`, `market.candles`, `terminal.load`, `terminal.save`, `backtest.saveRun`, `backtest.listRuns`.
- Persistensi memakai `clientId` acak yang disimpan di `localStorage` (tanpa login), sehingga Trade Vault tetap bekerja lintas refresh tanpa memaksa akun Manus.

## Frontend

- `client/src/lib/market.ts` — tipe data, polling hook (quote 1.2 s, candle 20 s + patch candle terakhir dari tick).
- `client/src/lib/engine.ts` — indikator (EMA, ATR, volume MA, swing), 4 strategi (Order Flow, Liquidity Imbalance/FVG, SNR Break-Retest, EMA Cross), mesin backtest bar-per-bar (signal di close, eksekusi di open bar berikutnya, SL dicek lebih dulu, spread + komisi).
- `client/src/lib/terminal.ts` — model akun (balance/equity/margin), buka/tutup posisi, P/L, SL/TP, validasi.
- `client/src/components/CandleChart.tsx` — renderer canvas kustom: candle, volume, EMA, crosshair + readout OHLC, marker entry/exit, garis SL/TP.
- `client/src/components/EquityCurve.tsx` — Recharts area chart.
- `client/src/pages/LiveTrading.tsx`, `client/src/pages/Backtest.tsx`.
- `client/src/components/TerminalShell.tsx` — top bar (wordmark, spot, change, feed status, jam UTC) + nav + bottom tab bar mobile.

## Design — "Pit Floor"

- **Design Movement**: terminal lantai bursa / Bloomberg-terminal modern, dirilis lewat estetika tipografi mono yang rapat.
- **Core Principles**: kepadatan informasi tanpa kekacauan; garis rambut sebagai pemisah, bukan kartu mengambang; angka adalah bintang (tabular, mono); satu aksen amber yang dipakai hemat.
- **Color Philosophy**: hitam pekat `#08090A` meniru layar phosphor lama; amber `#FFB000` adalah warna ticker tape — dipakai untuk seleksi, label aktif, dan angka kunci; hijau `#2FBF71` / merah `#FF4B3E` hanya untuk semantik naik/turun.
- **Layout Paradigm**: grid panel asimetris dengan pembagi hairline (chart mendominasi, rel kanan 340 px untuk order/akun), bukan kartu grid seragam.
- **Signature Elements**: ticker tape berjalan di atas; label kecil uppercase ber-tracking lebar; readout OHLC yang mengikuti kursor; corner bracket amber pada panel aktif.
- **Interaction Philosophy**: setiap kontrol instan dan reversibel (pause, step, ubah SL/TP), tanpa modal berlebih; state selalu terlihat (koneksi, mode akun, progres backtest).
- **Animation**: 120–220 ms, easing `cubic-bezier(.2,.8,.2,1)`; angka berkedip halus saat berubah (flash amber); marquee ticker linear 60 s; reduced-motion dimatikan.
- **Typography System**: IBM Plex Mono (300–600) untuk semua angka, label, heading; IBM Plex Sans untuk paragraf penjelas. Skala 10/11/12/14/20/34 px, `font-variant-numeric: tabular-nums`.
- **Brand Essence**: terminal emas untuk trader ritel yang ingin riset dan eksekusi di satu layar; presisi, jujur, tanpa hiasan.
- **Brand Voice**: singkat, operasional. Contoh: "Feed tersambung. Spread 0,28." / "Simulasi berhenti di bar 412 dari 1.500."
- **Wordmark & Logo**: `XAU//TERM` — wordmark mono dengan dua garis miring amber sebagai pemisah, huruf TERM ber-tracking lebar; mark favicon kotak amber dengan "X".
- **Signature Brand Color**: amber `#FFB000`.
