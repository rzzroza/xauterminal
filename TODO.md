# TODO — XAU Terminal

- [x] **Shell terminal & navigasi dua halaman**
  - Wordmark XAU//TERM, harga spot XAU/USD besar, perubahan harian, status koneksi feed (live/stale/down), jam UTC.
  - Dua halaman terpisah (`/live`, `/backtest`) dengan navigasi atas dan tab bawah di ponsel; rute root mengarah ke `/live`.
  - Tata letak responsif: desktop dua kolom (chart + tabel / rel order 352 px), ponsel bertumpuk (chart → order → tabel) tanpa overflow horizontal.

- [x] **Halaman Live Trading — chart & feed real-time**
  - Chart candlestick XAU/USD dari feed pasar (spot gold-api.com + tick/candle Binance PAXG yang dikalibrasi ke spot), timeframe 1m/5m/15m/1H, ticker harga terakhir, perubahan 24 jam, high/low sesi dari candle yang dimuat.
  - Indikator EMA 9/21 dan volume bisa dinyalakan/dimatikan; crosshair menampilkan OHLC + waktu.

- [x] **Halaman Live Trading — order & posisi**
  - Panel order market Buy/Sell dengan ukuran lot, stop loss, take profit, tombol offset cepat, estimasi margin dan nilai per $1, dieksekusi pada bid/ask real-time terakhir.
  - Posisi terbuka dengan P/L mengambang yang diperbarui setiap tick; tutup penuh, tutup sebagian (½), ubah SL/TP dengan validasi sisi.
  - Ringkasan akun: balance, equity, floating, margin, free margin, margin level; riwayat trade; validasi margin kurang, lot di luar 0,01–10, SL/TP salah sisi.

- [x] **Halaman Realtime Backtest — konfigurasi & mesin**
  - Pilihan strategi (Order Flow, Liquidity Imbalance/FVG, SNR break-retest, EMA Cross, Price Action Breakout), parameter (risiko, R:R, lookback, filter volume, ATR stop, EMA), timeframe, jumlah bar (800/1.500/2.500), saldo awal, spread, komisi.
  - Mesin bar-per-bar: play/pause, maju satu bar, reset, pengatur kecepatan 4×–200×, indikator progres (bar x dari y); shortcut spasi/panah kanan/R.
  - Penanda entry/exit di chart (termasuk posisi yang masih terbuka), garis SL/TP/entry saat posisi aktif, jendela 240 bar agar candle tetap terbaca.

- [x] **Halaman Realtime Backtest — hasil**
  - Metrik: net profit, return %, win rate, profit factor, max drawdown ($ dan %), Sharpe (harian × √252), jumlah trade, exposure, expectancy, rata-rata win/loss.
  - Equity curve tergambar selama simulasi berjalan; daftar trade lengkap dengan alasan exit.

- [x] **Trade Vault (persistensi)**
  - Riwayat order/posisi/akun tersimpan per perangkat (MySQL + cache lokal) dan pulih setelah refresh.
  - Hasil backtest dapat disimpan, dibuka kembali (metrik + equity curve tersimpan), diterapkan ulang konfigurasinya, atau dihapus.

- [x] **Katalog strategi diperluas menjadi 15 strategi**
  - Tambah Scalping EMA 5/13 + Stochastic, Order Block, Bollinger + RSI Mean Reversion, Breakout Momentum + Volume, Trend Pullback EMA 50/200, Reversal Candle di S/R, MACD Momentum + Filter HTF, Fibonacci Confluence, dan Top-Down Multi-Timeframe.
  - Parameter per strategi, normalisasi data/parameter, fail-closed untuk ID strategi tak dikenal, filter sesi, proksi spike berita, dan test regresi tersedia di `docs/strategies.md` dan `server/strategies.test.ts`.
