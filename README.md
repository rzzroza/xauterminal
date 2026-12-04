# XAU//TERM

Terminal trading **XAU/USD simulasi** dengan market feed publik, chart candlestick, order ticket, manajemen posisi, dan backtest bar-per-bar. Proyek ini dirancang sebagai laboratorium trading dan riset strategi—**bukan broker, bukan akun live, dan tidak mengirim order ke pasar nyata**.

## Fitur utama

- **Live Trading Simulator** di `/live`
  - Quote XAU/USD dengan bid/ask simulasi, spread broker, perubahan 24 jam, dan status feed.
  - Candlestick 1m, 5m, 15m, dan 1H dengan EMA 9/21, volume, crosshair, serta high/low sesi.
  - Market order Buy/Sell, lot 0,01–10, estimasi margin, nilai per pergerakan $1, SL/TP, partial close, dan riwayat trade.
  - Stop-loss/take-profit otomatis berdasarkan bid/ask terbaru.
  - State akun tersimpan ke local storage dan Trade Vault ketika database tersedia.

- **Realtime Backtest** di `/backtest`
  - Playback bar-per-bar dengan play/pause, step, reset, shortcut keyboard, dan kecepatan 4×–200×.
  - Strategi Order Flow, Liquidity Imbalance/FVG, SNR Break-Retest, EMA Cross, dan Price Action Breakout.
  - Parameter risiko, R:R, lookback, filter volume, ATR stop, EMA, timeframe, saldo, spread, dan komisi.
  - Equity curve, entry/exit markers, metrik performa, trade log, dan penyimpanan run.

- **Pit Floor UI**
  - Tema terminal gelap, layout desktop dua kolom, tabel horizontal yang dapat digeser di mobile, dan navigasi `/live` serta `/backtest`.

## Disclaimer data dan risiko

Data harga menggunakan kombinasi:

1. `gold-api.com` untuk spot XAU.
2. Binance PAXG/USDT untuk tick dan OHLC candle.

Candle PAXG dikalibrasi ke spot XAU menggunakan rasio server-side. PAXG bukan feed broker XAU/USD, sehingga harga, spread, timestamp, volume, latency, dan hasil backtest dapat berbeda dari broker. Feed publik juga dapat terkena downtime, rate limit, atau keterlambatan. Jangan gunakan output aplikasi ini sebagai nasihat keuangan atau jaminan profit.

## Stack

- React 19 + TypeScript + Vite
- Express + tRPC
- Drizzle ORM + MySQL/TiDB
- Tailwind CSS dan komponen UI berbasis Radix
- Vitest untuk integration/unit test
- pnpm sebagai package manager

## Menjalankan secara lokal

### Prasyarat

- Node.js 20+
- pnpm 10+
- MySQL/TiDB opsional untuk persistence Trade Vault

### Instalasi

```bash
pnpm install
cp .env.example .env
```

Aplikasi tetap dapat dijalankan tanpa database untuk menguji UI dan mesin simulasi; persistence server-side akan dinonaktifkan dan aplikasi memakai local storage.

### Development

```bash
pnpm dev
```

Default server berjalan di `http://localhost:3000`. Port dapat diubah melalui `PORT`.

### Production

```bash
pnpm build
NODE_ENV=production pnpm start
```

### Database

```bash
pnpm db:push
# atau gunakan migrasi yang sudah dicheck-in:
pnpm db:migrate
```

Jalankan perintah database hanya setelah `DATABASE_URL` diatur ke database yang benar.

## Environment variables

Nilai rahasia tidak boleh di-commit. Konfigurasi platform biasanya menyediakan variabel berikut melalui environment:

| Variable | Kegunaan | Wajib |
| --- | --- | --- |
| `PORT` | Port HTTP server, default `3000` | Tidak |
| `NODE_ENV` | `development` atau `production` | Tidak |
| `DATABASE_URL` | MySQL/TiDB untuk Trade Vault | Tidak untuk mode lokal |
| `MANUS_PROJECT_ID` | Binding project untuk session | Sesuai platform |
| `MANUS_JWT_SECRET` | Signing session cookie | Sesuai platform |
| `MANUS_OAUTH_API_URL` | OAuth provider | Sesuai platform |
| `MANUS_API_URL` | Managed platform API | Fitur platform tertentu |
| `MANUS_API_KEY` | Server-side API key | Fitur platform tertentu |
| `OWNER_OPEN_ID` | Identitas owner/admin platform | Opsional |

Jangan menaruh token GitHub, database password, JWT secret, atau API key di source code, README, issue, atau log.

## Struktur proyek

```text
client/src/
  pages/LiveTrading.tsx   # simulator trading live
  pages/Backtest.tsx      # konfigurasi dan playback backtest
  hooks/useMarket.ts      # polling quote/candle dan client identity
  hooks/useTerminal.ts    # persistence, trigger, dan account state
  lib/engine.ts           # indikator, signal builder, simulator, metrics
  lib/terminal.ts         # domain model dan validasi akun/order
  components/             # chart, shell, equity curve, UI kit
server/
  market.ts               # upstream market data, cache, fallback, rescaling
  routers.ts              # tRPC API dan validasi input
  db.ts                   # persistence Trade Vault
  _core/                  # auth, runtime config, server bootstrap
  *.test.ts               # integration tests
scripts/
  check-engine.ts         # invariant test lintas timeframe dan strategi
drizzle/
  schema.ts               # schema database
  *.sql                   # migrasi database
```

## API ringkas

Endpoint tRPC utama berada di `/api/trpc`:

- `market.quote` — quote XAU/USD ter-cache.
- `market.candles` — candle tervalidasi untuk timeframe `1m`, `5m`, `15m`, `1h`, dengan limit 60–3.000.
- `terminal.load` / `terminal.save` — state akun simulasi per `clientId`.
- `backtest.listRuns` / `backtest.saveRun` / `backtest.deleteRun` — Trade Vault per `clientId`.
- `GET /api/health` — health check sederhana.

Input server divalidasi dengan Zod. Payload persistence harus berupa JSON valid, ukuran payload dibatasi, timeframe dan strategi dibatasi ke nilai yang didukung, serta `clientId` harus mengikuti format yang dihasilkan aplikasi.

## Mesin trading dan batasan model

- 1 lot XAU/USD dimodelkan sebagai 100 oz.
- Akun simulator menggunakan leverage 1:100 secara default.
- Spread broker default adalah $0,20; spread dapat diubah pada backtest.
- Entry backtest di-arm pada close signal dan diisi pada open candle berikutnya.
- Gap melalui SL/TP diperlakukan sebagai fill pada harga open yang relevan.
- Jika SL dan TP tersentuh pada candle yang sama, simulator memilih SL terlebih dahulu sebagai asumsi konservatif.
- Backtest bersifat deterministik terhadap input candle dan parameter, tetapi hasil market feed dapat berubah ketika data upstream diperbarui.
- Maksimum history live yang disimpan adalah 200 trade dan maksimum posisi terbuka yang diterima saat hydrate adalah 100.

## Quality gates

Jalankan seluruh pemeriksaan sebelum commit atau deployment:

```bash
pnpm check
pnpm test
pnpm build
npx tsx scripts/check-engine.ts
```

`check-engine.ts` menguji seluruh strategi pada timeframe 1m, 5m, 15m, dan 1h, termasuk arah SL/TP, rekonsiliasi balance/equity, jumlah bar, serta validitas P/L.

## Keamanan dan kontribusi

- Aplikasi hanya menyimpan nilai runtime publik yang memang diizinkan ke browser; secret tetap server-side.
- State lokal dan remote divalidasi sebelum dipakai dalam kalkulasi akun.
- Harga order, ukuran lot, SL/TP, metadata backtest, dan JSON persistence divalidasi di domain/API.
- Endpoint health tidak membuka konfigurasi rahasia.
- Pull request sebaiknya menyertakan alasan perubahan, langkah reproduksi, test yang dijalankan, dan dampak terhadap simulasi.

Maintainer utama: **rzzroza**.

## Lisensi

Proyek ini dirilis di bawah lisensi MIT. Lihat [LICENSE](./LICENSE).
