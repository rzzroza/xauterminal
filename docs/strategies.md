# Strategi XAU//TERM

Dokumen ini menjelaskan 15 strategi yang tersedia di halaman **Backtest** dan
**Auto-trade (Live)**. Semua strategi memakai data candle yang sudah dibersihkan
dan parameter yang dinormalisasi sebelum dihitung.

> Peringatan: hasil backtest bukan jaminan hasil live. Sebelum Live, uji dengan
> akun MEXC yang aman, permission **Read + Trade** saja, tanpa Withdraw, dan
> batas notional/risk yang kecil. Baca juga `README.md` bagian checklist
> produksi.

## Daftar strategi

| ID | Nama | Gaya | Timeframe yang disarankan |
| --- | --- | --- | --- |
| `orderflow` | Order Flow | Momentum + volume | 5m, 15m |
| `liquidity` | Liquidity Sweep + MSS | SMC / likuiditas | 5m, 15m |
| `imbalance` | Liquidity Imbalance | FVG retrace | 5m, 15m |
| `snr` | SNR | Break & retest | 15m, 1H |
| `emacross` | EMA Cross | Trend following | 5m, 15m |
| `breakout` | Price Action Breakout | Donchian + candle strength | 15m, 1H |
| `emastoch` | Scalping EMA 5/13 + Stochastic | Scalping | 1m, 5m |
| `orderblock` | Price Action Order Block | SMC | 5m, 15m |
| `bbmr` | Bollinger + RSI Mean Reversion | Mean reversion | 5m, 15m |
| `volbreakout` | Breakout Momentum + Volume | Breakout | 5m, 15m |
| `trendpullback` | Trend Pullback EMA 50/200 | Trend following | 15m, 1H |
| `srreversal` | Reversal Candle di S/R | Reversal | 15m, 1H |
| `macdtrend` | MACD Momentum + Filter HTF | Momentum + filter | 15m, 1H |
| `fibconfluence` | Fibonacci Confluence | Pullback confluence | 15m, 1H |
| `topdown` | Top-Down Multi-Timeframe | Multi-timeframe | 5m, 15m, 1H |

## Sembilan strategi baru

### 1. Scalping EMA 5/13 + Stochastic (`emastoch`)

**Konsep.** Cross EMA 5 di atas EMA 13 menjadi pemicu beli; cross ke bawah
menjadi pemicu jual. Stochastic harus keluar dari area oversold/overbought dan
searah dengan cross. Strategi hanya berjalan pada sesi London/New York
(Senin–Jumat, 07:00–21:00 UTC).

**Entry/exit.** Entry di close candle konfirmasi, stop di swing low/high
`lookback` bar terakhir ditambah buffer ATR. Target memakai R:R, tetapi minimal
$0.30 (3 pip bila 1 pip = $0.10). Trailing stop belum dimodelkan di backtest;
target tetap statis.

**Parameter.** `scalpFast` (default 5), `scalpSlow` (13), `stochPeriod` (14),
`stochSmooth` (3), `stochLow` (20), `stochHigh` (80), `lookback` (20),
`newsAtrMult` (2.5), `rr` (2).

**Catatan.** `newsAtrMult` adalah proksi volatilitas (range candle > N × ATR),
bukan kalender berita. Tetap hindari rilis high-impact secara manual.

### 2. Price Action Order Block (`orderblock`)

**Konsep.** Deteksi displacement (body ≥ 0.6 ATR) yang memecah struktur lokal
3–8 bar. Candle berlawanan terakhir sebelum displacement ditandai sebagai order
block. Harga harus kembali ke zona itu sebelum entry.

**Entry/exit.** Entry hanya setelah pin bar, engulfing, atau candle close kuat
di zona. Stop di luar zona ditambah buffer ATR; target likuiditas lokal berikutnya
(high/low struktur + 0.75 ATR), dengan lantai R:R 0.8.

**Parameter.** `lookback` (20, menentukan ukuran struktur dan umur zona),
`atrMult`, `newsAtrMult` (tidak dipakai untuk memblokir displacement; hanya
tersedia untuk konsistensi parameter).

**Catatan.** Zona kedaluwarsa setelah 12–40 bar. Strategi ini paling subjektif;
gunakan konteks struktur 15m/1H sebelum dipakai live.

### 3. Bollinger Band Mean Reversion + RSI (`bbmr`)

**Konsep.** Harga menyentuh band luar Bollinger(20,2) sekaligus RSI < 30
(oversold) atau > 70 (overbought). ADX di atas `adxMin` (default 25) menandakan
tren kuat, sehingga sinyal dilewati.

**Entry/exit.** Entry di close candle yang menyentuh band lalu kembali ke dalam
band. Stop di luar wick/band ditambah 0.2 ATR; target middle band (SMA20). Jika
middle band terlalu dekat, target jatuh ke R:R.

**Parameter.** `bbPeriod` (20), `bbStd` (2), `rsiPeriod` (14), `rsiLow` (30),
`rsiHigh` (70), `adxPeriod` (14), `adxMin` (25), `atrMult`, `newsAtrMult`.

**Catatan.** Pada tren XAU yang kuat, strategi ini bisa menghasilkan **nol trade**
selama berhari-hari. Itu adalah filter ADX yang bekerja, bukan error. Naikkan
`adxMin` hanya jika memahami konsekuensinya.

### 4. Breakout Momentum + Volume (`volbreakout`)

**Konsep.** Cari konsolidasi 20 bar yang range-nya tidak lebih lebar dari rata-rata
range 20 bar terakhir. Breakout harus punya body dominan (≥55% range candle dan
≥25% lebar range konsolidasi) serta volume ≥ `volMult` × rata-rata volume.

**Entry/exit.** Jangan entry di candle breakout. Tunggu retest level breakout
maksimal 10 bar; entry saat harga menyentuh level dan close kembali di sisi
breakout. Stop di seberang range ditambah buffer ATR; target = lebar range × R:R.

**Parameter.** `lookback` (20), `volMult` (1.4), `atrMult`, `rr` (2),
`newsAtrMult`.

**Catatan.** Volume pada XAU//TERM berasal dari PAXG/USDT sebagai proksi, bukan
volume futures XAU. False breakout tetap mungkin saat likuiditas rendah; sesi
weekend dan rollover dilewati.

### 5. Trend Following EMA 50/200 + Pullback (`trendpullback`)

**Konsep.** Arah tren ditentukan EMA50 vs EMA200, ditambah slope EMA200 dan
separasi minimum 0.05% harga. Entry saat harga pullback ke EMA50 dan ditutup
kembali di sisi EMA50.

**Entry/exit.** Stop di swing low/high beberapa bar terakhir ditambah 0.2 ATR;
target R:R (default 1:2). Trailing stop belum dimodelkan.

**Parameter.** `trendFast` (50), `trendSlow` (200), `atrMult`, `rr`.

**Catatan.** Lemah saat sideways. Backtest 1m dengan 800 bar masih punya cukup
data untuk EMA200; timeframe lebih kecil dengan sampel sangat pendek akan
menghasilkan sedikit sinyal.

### 6. Reversal Candlestick di Support/Resistance (`srreversal`)

**Konsep.** Level dibuat dari pivot high/low (3 bar kiri-kanan), lalu digabung
jika berdekatan. Entry hanya saat pin bar/engulfing muncul di level dan bias
timeframe lebih tinggi tidak melawan arah reversal.

**Entry/exit.** Entry di close candle konfirmasi; stop di luar wick/level;
target level S/R berlawanan terdekat, fallback R:R.

**Parameter.** `lookback` (jarak pencarian level), `atrMult`, `newsAtrMult`.

**Catatan.** Setiap level punya cooldown 20 bar agar tidak memicu sinyal
berulang. Level lebih tua dari 300 bar dibuang.

### 7. MACD Momentum + Filter Tren HTF (`macdtrend`)

**Konsep.** Bias diambil dari EMA pada timeframe 4× lebih tinggi (1H → 4H,
15m → 1H). Entry saat histogram MACD cross nol searah bias.

**Entry/exit.** Stop di swing low/high `lookback` bar + 0.2 ATR; target R:R
(default 1:2).

**Parameter.** `macdFast` (12), `macdSlow` (26), `macdSignal` (9),
`trendSlow` (200), `atrMult`.

**Catatan.** Bar HTF yang belum tertutup tidak dipakai, sehingga tidak ada
look-ahead. Jika data HTF kurang dari 10 bar, bias fallback ke EMA rangkaian
dasar dengan periode adaptif.

### 8. Fibonacci Retracement Confluence (`fibconfluence`)

**Konsep.** Dari swing high/low `lookback` terakhir, cari retracement 50–61.8%
yang berimpit dengan EMA cepat, level likuiditas, atau level psikologis.

**Entry/exit.** Entry setelah candle reversal di zona. Stop di luar level 78.6%
ditambah buffer ATR; target swing 0% jika R:R cukup, atau extension 127%
(0.27 × range di luar swing).

**Parameter.** `lookback` (50–100 disarankan), `trendFast` (50), `trendSlow`
(200), `fibLow` (0.5), `fibHigh` (0.618), `atrMult`.

**Catatan.** Stop dibatasi maksimal 2.5 ATR agar risk sizing tidak meledak.
Confluence lebih penting daripada Fibonacci saja.

### 9. Top-Down Multi-Timeframe (`topdown`)

**Konsep.** Timeframe tinggi (1H atau 4× TF dasar) menentukan bias. Zona
support/resistance/order block diambil dari 15m (atau TF dasar jika lebih
besar). Timeframe eksekusi memberi candle konfirmasi.

**Entry/exit.** Entry di zona dengan pin bar/engulfing searah bias; stop ketat
di luar zona; target level HTF berlawanan terdekat, fallback R:R.

**Parameter.** `lookback` (pembersihan level), `trendSlow` (200), `atrMult`,
`newsAtrMult`.

**Catatan.** Level HTF baru aktif setelah pivot terkonfirmasi (2 bar kanan),
sehingga tidak ada look-ahead. Satu level dipakai maksimal sekali per 30 bar.

## Pengaman yang berlaku global

1. **Normalisasi parameter.** Field lama yang hilang diisi default; NaN,
   Infinity, periode nol, dan pasangan threshold terbalik diperbaiki.
2. **Sanitasi candle.** Bar dengan harga non-finite, high < low, atau timestamp
   ganda dibuang sebelum indikator dihitung.
3. **Fail closed.** ID strategi yang tidak dikenal mengembalikan nol sinyal.
   Konfigurasi auto-trade yang rusak/tidak dikenal tidak dijalankan.
4. **Validasi sinyal.** Stop harus di sisi entry yang benar, target harus di
   sisi yang benar, risk minimal $0.02, dan risk maksimal 3% harga.
5. **Exact target.** Backtest memakai target level strategi (middle band, S/R,
   Fibonacci) bila masih valid setelah fill; jika tidak, fallback R:R.
6. **Tanpa look-ahead.** HTF dibentuk dari bucket yang sudah tertutup; pivot
   baru dipakai setelah bar konfirmasi.
7. **Batas data.** Server membatasi 60–3.000 candle, cache 15 detik, dua host
   Binance, dan fallback data stale. UI membatasi jumlah bar 800/1.500/2.500.
8. **Sesi.** Scalping dan breakout melewati weekend dan jam rollover; strategi
   trend/reversal tetap berjalan sesuai aturan masing-masing.
9. **Filter berita.** Hanya proksi volatilitas. Tidak ada kalender ekonomi di
   aplikasi; rilis high-impact tetap harus dihindari manual.

## Batasan yang diketahui

- Trailing stop, partial TP, dan breakeven otomatis belum dimodelkan di
  backtest. Auto-trade mengirim SL/TP statis ke exchange.
- Slippage di luar spread tidak dimodelkan; gap dilewati pada open.
- Volume adalah volume PAXG/USDT, bukan volume kontrak XAU futures.
- Strategi mean reversion bisa nol trade pada tren kuat; itu perilaku filter.
- Data live berasal dari PAXG yang dikalibrasi ke spot XAU, bukan feed broker
  XAU/USD institusional.

## Menjalankan quality gates

```bash
pnpm check
pnpm test
pnpm build
git diff --check
```

Test strategi berada di `server/strategies.test.ts` dan
`server/engine.test.ts`.
