# XAU//TERM

XAU//TERM adalah terminal riset dan eksekusi broker untuk XAU dan BTC melalui MetaTrader 5. Halaman `/live` tidak lagi membuat saldo, fill, posisi, atau riwayat simulasi: semua eksekusi harus datang dari MT5 bridge yang terhubung ke terminal broker. Halaman `/backtest` tetap menjadi mesin riset deterministik yang terpisah dan tidak pernah menjadi fallback eksekusi.

## Fitur

- **MT5 Live Trading** di `/live`: discovery simbol broker, akun Demo/Live, bid/ask dari broker, account equity/margin, posisi, order pre-check di bridge, idempotency client order ID, dan audit status koneksi.
- **Mode Demo dan Live terpisah**: Demo menjadi default. Live memakai konfirmasi payload di server, nonce sekali pakai, dan kedaluwarsa setelah 90 detik.
- **Simbol XAU dan BTC**: nama simbol tidak di-hardcode. Broker dapat memakai `XAUUSD`, `XAUUSDm`, `GOLD`, `BTCUSDm`, atau nama lain; daftar diambil dari `symbols_get()`/metadata terminal.
- **Realtime Backtest** di `/backtest`: playback bar-per-bar, strategi Order Flow, Liquidity Imbalance/FVG, SNR Break-Retest, EMA Cross, dan Price Action Breakout, lengkap dengan equity curve, trade log, parameter risiko, dan penyimpanan run.

## Arsitektur MT5

Browser hanya memanggil tRPC server. Server menyimpan `MT5_BRIDGE_URL` dan `MT5_BRIDGE_TOKEN`, lalu memanggil bridge dengan header server-side. Bridge berjalan pada mesin yang memiliki terminal MT5 aktif dan login ke broker. Kredensial broker tidak pernah dimasukkan ke browser, database aplikasi, source code, README, atau chat.

Kontrak bridge tersedia di [mt5-bridge/bridge_contract.md](./mt5-bridge/bridge_contract.md). Referensi adapter Python tersedia di [mt5-bridge/example_adapter.py](./mt5-bridge/example_adapter.py), dan panduan operasional ada di [mt5-bridge/README.md](./mt5-bridge/README.md). Skeleton tersebut bukan deployment produksi tanpa TLS/private networking, autentikasi, persistent idempotency store, supervisor, audit log tanpa secret, clock sync, dan kill switch.

Alur pertama yang aman adalah login ke terminal MT5 Demo, mengaktifkan Algo Trading, memastikan XAU/BTC terlihat di Market Watch, menjalankan bridge, kemudian memverifikasi discovery, account, posisi, dan satu order Demo minimum. Setelah lifecycle Demo direkonsiliasi di terminal, konfigurasi Live pada terminal/account terpisah. Tanpa bridge yang aktif, `/live` harus tetap read-only dan tidak boleh berpura-pura terhubung.

## Data chart dan batasannya

Chart referensi saat ini menggunakan data publik dari `gold-api.com` dan Binance PAXG/USDT. Data itu bukan feed eksekusi broker XAU/USD atau BTC broker. Harga, spread, volume, timestamp, latency, dan hasil backtest dapat berbeda dari terminal MT5. Order hanya memakai metadata dan quote broker yang dikirim bridge; feed publik tidak pernah digunakan untuk mengizinkan order.

Jangan gunakan aplikasi sebagai nasihat keuangan atau jaminan profit. Trading leveraged dapat menyebabkan kerugian besar.

## Stack

React 19 + TypeScript + Vite, Express + tRPC, Drizzle ORM + MySQL/TiDB, Tailwind CSS/Radix, Vitest, dan pnpm.

## Menjalankan lokal

Prasyarat: Node.js 20+, pnpm 10+, dan MySQL/TiDB opsional untuk persistence. Untuk UI dan backtest, jalankan:

```bash
pnpm install
cp .env.example .env
pnpm dev
```

Default server adalah `http://localhost:3000`. Untuk `/live`, konfigurasi bridge hanya pada server:

```bash
MT5_BRIDGE_URL=https://mt5-bridge.example.internal
MT5_BRIDGE_TOKEN=<random-server-side-token>
```

Jangan menaruh password broker pada request aplikasi. Login broker dilakukan hanya pada terminal MT5/bridge host yang dikendalikan pengguna.

## Environment variables

| Variable | Kegunaan | Wajib |
| --- | --- | --- |
| `PORT` | Port HTTP server, default `3000` | Tidak |
| `NODE_ENV` | `development` atau `production` | Tidak |
| `DATABASE_URL` | MySQL/TiDB untuk persistence | Tidak untuk UI lokal |
| `MANUS_PROJECT_ID`, `MANUS_JWT_SECRET`, `MANUS_OAUTH_API_URL` | Session/auth platform | Sesuai platform |
| `MANUS_API_URL`, `MANUS_API_KEY`, `OWNER_OPEN_ID` | Integrasi platform/admin | Opsional |
| `MT5_BRIDGE_URL` | URL internal/HTTPS bridge MT5 | Wajib untuk `/live` |
| `MT5_BRIDGE_TOKEN` | Bearer token server-to-bridge | Wajib untuk `/live` |

## API tRPC

Prosedur public meliputi `market.quote`, `market.candles`, dan operasi backtest. Prosedur `trading.status`, `trading.symbols`, `trading.account`, `trading.positions`, `trading.confirmLive`, `trading.placeOrder`, dan `trading.closePosition` membutuhkan user terautentikasi. Order Live diverifikasi server-side terhadap nonce dan payload yang diterbitkan untuk user tersebut; retry dengan nonce sama ditolak.

## Struktur proyek

```text
client/src/pages/LiveTrading.tsx   # broker-backed MT5 UI, tanpa simulator
client/src/pages/Backtest.tsx      # playback dan riset backtest
client/src/hooks/useMarket.ts      # public reference quote/candle
client/src/lib/engine.ts           # indikator, strategi, dan engine backtest
server/mt5.ts                      # adapter bridge, schema, timeout, nonce guard
server/routers.ts                  # tRPC API/auth/rate-limited mutations
mt5-bridge/                        # contract, reference adapter, operational docs
server/*.test.ts                   # regression tests
scripts/check-engine.ts            # invariant engine lintas strategi/timeframe
drizzle/                           # schema dan migrasi database
```

## Quality gates

```bash
pnpm check
pnpm test -- --run
pnpm build
npx tsx scripts/check-engine.ts
pnpm exec drizzle-kit check
```

## Keamanan dan kontribusi

Secrets tetap server-side, response bridge divalidasi Zod, timeout bridge fail-closed, volume/SL/TP dibatasi di API, dan server tidak menganggap simbol broker dari input client valid sebelum discovery/bridge memvalidasinya. Perubahan order harus menyertakan tes untuk mode Demo/Live, stale atau unavailable bridge, idempotency, invalid volume/SL/TP, dan replay nonce.

Maintainer utama: **rzzroza**. Lisensi: MIT, lihat [LICENSE](./LICENSE).

Referensi MT5 Python: https://www.mql5.com/en/docs/python_metatrader5
