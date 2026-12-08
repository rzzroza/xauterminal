# XAU//TERM

XAU//TERM adalah aplikasi web mobile-first untuk backtest strategi dan auto-trade MEXC Futures. Fokus instrumen utama adalah `XAUT_USDT`; aplikasi juga dapat menampilkan kontrak emas atau BTC yang diizinkan oleh adapter MEXC. Website dapat dibuka dari HP maupun desktop. Repository aplikasi dan repository database tetap dipisahkan:

- Aplikasi: `rzzroza/xauterminal`
- Database: `rzzroza/xauterminal-database`

## Status implementasi

Backtest tersedia untuk 15 strategi: Order Flow, Liquidity Sweep + MSS, Liquidity Imbalance/FVG, SNR, EMA Cross, Price Action Breakout, Scalping EMA 5/13 + Stochastic, Order Block, Bollinger + RSI Mean Reversion, Breakout Momentum + Volume, Trend Pullback EMA 50/200, Reversal Candle di S/R, MACD Momentum + Filter HTF, Fibonacci Confluence, dan Top-Down Multi-Timeframe. Detail konsep, parameter, dan batasannya ada di [`docs/strategies.md`](docs/strategies.md). Direct trading menggunakan adapter MEXC Futures server-side dengan signing HMAC-SHA256, discovery kontrak, candle, quote, akun, posisi, market order, reduce-only close, SL/TP, idempotency `externalOid`, validasi precision, batas notional, audit log, lease tick, dan kill switch.

Direct trading hanya memiliki satu mode: **Live**. Tidak ada mode Demo, paper trading, atau tombol buy/sell manual. Order hanya dapat dikirim oleh worker auto-trade server-side pada candle tertutup setelah START, dan tetap diblokir kecuali `DIRECT_LIVE_ENABLED=true`. Kode belum boleh dianggap live-ready hanya karena build lulus: validasi end-to-end harus dilakukan dengan akun MEXC yang aman, permission yang benar, serta rekonsiliasi posisi dan order.

Tidak ada login broker Valetax, MT4, MT5, cTrader, atau Bybit di jalur produk aktif. Login aplikasi memakai session aplikasi; login trading dilakukan dengan menyimpan API key dan API secret MEXC pada server. Jangan mengirim credential melalui chat, issue, screenshot, atau commit.

## Alur penggunaan

1. Login ke aplikasi.
2. Buka **Backtest**, pilih timeframe dan strategi, lalu pastikan hasil entry, exit, risk, dan statistik masuk akal.
3. Buat API key MEXC dengan izin **Read + Trade** saja. Matikan **Withdraw** dan gunakan IP binding jika deployment memiliki IP egress yang stabil.
4. Buka **Auto-trade (Live)**, lalu masukkan API key dan secret. Server memvalidasi credential sebelum menyimpannya dan mengenkripsi secret dengan AES-256-GCM.
5. Pastikan balance, quote, kontrak `XAUT_USDT`, posisi, dan riwayat order dapat direkonsiliasi pada akun MEXC.
6. Tekan START dengan batas risk, daily loss, max positions, dan spread. Hanya satu konfigurasi auto-trade dapat berjalan per akun MEXC; batas max positions menghitung semua posisi terbuka yang dibaca dari akun. Scheduler memanggil tick pada runtime persisten atau workflow terjadwal.
7. Live hanya aktif jika `DIRECT_LIVE_ENABLED=true` dipasang secara sadar di environment server, bukan dari browser.

## Arsitektur

```text
HP / desktop browser
        │ HTTPS + session aplikasi
        ▼
XAU//TERM server / tRPC
        │ API key terenkripsi server-side + HMAC request
        ▼
MEXC Futures REST API
        │
        ├── contract detail, ticker, candles
        ├── account assets, open positions
        └── create market order, reduce-only close, SL/TP
```

Browser tidak pernah memanggil MEXC langsung dan tidak menerima kembali secret setelah disimpan. Request private menggunakan header MEXC `ApiKey`, `Request-Time`, `Signature`, dan `Recv-Window`. Sebelum request order, aplikasi menyimpan attempt dan cursor bar secara durable. Timeout, putus jaringan, atau hasil yang tidak dapat dipastikan akan menghentikan konfigurasi dan memblokir order berikutnya. Cocokkan `orderLinkId`/waktu order, posisi, dan riwayat order langsung di MEXC. Rekonsiliasi meminta operator memilih order ditemukan (wajib mencatat exchange order ID), tidak ditemukan, atau ditolak; pilihan dan ID dicatat pada audit log. Proses ini tidak menanyakan MEXC dan tidak mengirim ulang order. STOP mencegah tick baru, tetapi tidak dapat membatalkan secara atomik attempt yang sudah mendapat otorisasi durable; UI menandai kemungkinan submit yang tertunda. Tunggu worker selesai dan periksa MEXC sebelum memilih hasil rekonsiliasi.

## Environment server

Salin `.env.example` menjadi `.env` pada server. Nilai rahasia hanya berada pada environment server:

```env
NODE_ENV=development
PORT=3000
DATABASE_URL=mysql://user:password@host:3306/database
MANUS_JWT_SECRET=secret-session-yang-panjang
EXCHANGE_ENCRYPTION_KEY=base64-32-byte-key
DIRECT_LIVE_ENABLED=false
DIRECT_MAX_NOTIONAL_USDT=100
AUTO_TRADE_WORKER_ENABLED=false
AUTO_TRADE_PERSISTENT_RUNTIME=false
AUTO_TRADE_POLL_MS=15000
AUTOMATION_SECRET=secret-scheduler-yang-panjang
```

Untuk production, `MANUS_PROJECT_ID`, `MANUS_OAUTH_API_URL` (HTTPS), `DATABASE_URL` (MySQL), dan `MANUS_JWT_SECRET` (minimal 32 byte) wajib tersedia. `EXCHANGE_ENCRYPTION_KEY` wajib berupa key 32 byte yang di-encode Base64 sebelum menyimpan akun exchange. `DIRECT_LIVE_ENABLED=false` adalah default yang aman. Jika Live diaktifkan, `AUTOMATION_SECRET` minimal 32 byte juga wajib. `AUTO_TRADE_WORKER_ENABLED=true` hanya valid bersama `AUTO_TRADE_PERSISTENT_RUNTIME=true` pada satu runtime persisten. Session aplikasi berlaku 12 jam; logout menaikkan versi sesi server sehingga cookie/token yang disalin ikut dicabut. Migrasi pertama juga mencabut token lama yang sebelumnya dapat berlaku sampai satu tahun, sehingga pengguna perlu login ulang setelah rollout.

`/api/health` hanya memeriksa liveness. `/api/ready` memeriksa konfigurasi, koneksi MySQL, dan kolom keselamatan dari migrasi produksi. Entry point Node dan Vercel menolak konfigurasi production yang tidak lengkap. Jalur auto-trade GitHub Actions dijadwalkan setiap 5 menit dan bisa terlambat; timeframe 1m ditolak kecuali persistent worker aktif. Worker juga menolak claim bila menemukan konfigurasi akun lain yang masih running atau perlu rekonsiliasi. Jangan menjalankan worker yang sama pada beberapa server tanpa memastikan lease dan deployment sudah diuji.

## Menjalankan lokal

```bash
git clone https://github.com/rzzroza/xauterminal.git
cd xauterminal
pnpm install
cp .env.example .env
pnpm dev
```

Quality gates:

```bash
pnpm check
pnpm test
pnpm build
git diff --check
```

`rzzroza/xauterminal-database` adalah sumber kebenaran schema dan migrasi; `drizzle/schema.ts` di repo aplikasi hanya salinan runtime yang harus sinkron dengannya. Jangan menjalankan migration dari repo aplikasi. Riwayat `0005`/`0006` di kedua repo berbeda, jadi nomor yang sama tidak berarti SQL atau state migration yang sama. Sebelum perubahan production, ambil backup, cek read-only metadata migrasi serta kolom/index aktual, tinjau dan jalankan migration kanonik dari repo database melalui runner terkontrol **sebelum** deploy kode aplikasi, lalu cek `/api/ready`. Jika kolom yang akan ditambahkan sudah ada atau metadata tidak cocok, hentikan dan rekonsiliasi dengan DBA—jangan mengulang migration atau menghapus record secara manual. Migration sesi menaikkan `sessionVersion`, sehingga user perlu login ulang. Simpan backup tervalidasi dan siapkan rencana restore atau forward-fix yang disetujui DBA; jangan menghapus kolom atau mengembalikan data otomatis.

## Batasan dan checklist produksi

MEXC Futures API permission, KYC, regional availability, kontrak, leverage, position mode, rate limit, dan IP binding dapat berbeda menurut akun. Adapter menggunakan one-way position mode untuk reduce-only close; konfigurasi akun harus sesuai sebelum Live. Contract detail MEXC menjadi sumber precision dan batas volume; jangan menebak step quantity atau price.

Sebelum Live, verifikasi secara manual bahwa API key tidak memiliki Withdraw, IP binding benar, `XAUT_USDT` aktif, balance dan posisi yang dibaca website sama dengan MEXC, order menerima SL/TP yang diharapkan, close tidak membuka posisi berlawanan, timeout tidak membuat duplicate order, scheduler tidak menjalankan tick ganda, STOP mencegah tick baru dan menampilkan attempt yang masih in-flight, serta operator dapat mencatat hasil rekonsiliasi dengan benar. Adapter membaca `contractSize`, `volUnit`, `priceUnit`, `takerFeeRate`, dan `apiAllowed` dari detail kontrak; sizing kini memakai jumlah kontrak, menghitung notional dalam USDT dengan ukuran kontrak, dan menyisihkan taker fee untuk entry serta stop exit. Funding, slippage, fill, penerimaan SL/TP, perilaku `externalOid`, dan rekonsiliasi tetap belum diuji end-to-end pada akun aman. `DIRECT_LIVE_ENABLED` harus tetap `false` sampai validasi itu selesai.

## Struktur penting

```text
client/src/pages/Home.tsx              # overview dan urutan penggunaan
client/src/pages/DirectTrading.tsx     # MEXC Auto-trade UI
client/src/pages/Backtest.tsx          # backtest dan statistik
server/direct/mexc.ts                  # MEXC Futures adapter
server/direct/service.ts               # risk gate, order lifecycle, auto-trade tick
server/direct/store.ts                 # encrypted credentials dan audit storage
server/routers.ts                      # protected tRPC procedures
drizzle/schema.ts                      # tipe schema runtime
docs/mexc-research.md                  # sumber resmi dan fakta API yang diverifikasi
docs/strategies.md                     # katalog 15 strategi, parameter, pengaman
```
