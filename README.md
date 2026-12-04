# XAU//TERM — Panduan Lengkap MT5 Demo dan Live

XAU//TERM adalah terminal web untuk riset backtest dan eksekusi order broker melalui MetaTrader 5. Halaman `/live` hanya mengirim order ke akun MT5 melalui bridge yang terhubung ke terminal broker. Halaman `/backtest` tetap terpisah dan tidak pernah menjadi fallback eksekusi.

Selain jalur MT5, halaman `/direct` dapat mengirim order perpetual USDT langsung ke Bybit dari server aplikasi. Jalur direct tidak memakai terminal MT5 dan dirancang agar operasi dari HP tetap berjalan ketika HP atau browser ditutup. Kode dan migration database berada di dua repository: aplikasi di [`rzzroza/xauterminal`](https://github.com/rzzroza/xauterminal), schema/migration di [`rzzroza/xauterminal-database`](https://github.com/rzzroza/xauterminal-database).

> **Default keselamatan:** `DIRECT_LIVE_ENABLED=false`. Live tidak aktif secara default. Demo harus diuji dan direkonsiliasi terlebih dahulu; jangan menaruh API secret, password broker, atau secret scheduler di README, issue, screenshot, atau chat.

Dokumen ini menjelaskan apa yang harus disiapkan, di mana konfigurasi diletakkan, bagaimana melakukan uji Demo, dan bagaimana mengaktifkan Live secara aman. Ikuti urutan langkahnya. Jangan melompati uji Demo.

> **Status penting:** kode aplikasi dan kontrak bridge sudah tersedia, tetapi sandbox ini tidak memiliki terminal MT5, login broker, nama server broker, atau nama simbol broker Anda. Real trading baru aktif setelah bridge berjalan dan berhasil membaca akun broker. Jangan mengirim password, investor password, API token, atau data rekening ke chat.

> **Mode deployment saat ini:** karena belum ada execution host/bridge, `/live` berjalan sebagai **official terminal handoff**. Halaman tersebut hanya menampilkan chart publik sebagai referensi dan link resmi Valetax MT4/MT5 Web. Polling akun/posisi, auto-trade, dan order dari website dinonaktifkan fail-closed; aplikasi tidak mengklaim koneksi broker. `/backtest` dan `/direct` tetap merupakan modul terpisah.

## Metode login provider

Panel **Broker & metode login** di `/live` menampilkan capability yang benar-benar tersedia dari konfigurasi server. **Valetax MT5** dan broker MT5 lain menggunakan bridge server-side yang terhubung ke terminal MT5. Karena itu password broker tidak dimasukkan ke browser XAU//TERM dan tidak disimpan di localStorage. Login dilakukan pada terminal MT5 di mesin bridge, lalu server membaca status, simbol, akun, posisi, quote, dan order melalui kontrak `mt5-bridge/bridge_contract.md`.

Valetax juga menyediakan halaman MT4/MT5 Web resmi untuk trading manual dari HP. Link pada panel provider adalah fixed allowlist dan membuka halaman resmi di tab baru. Jalur web terminal ini tidak otomatis membuat posisi muncul di dashboard XAU//TERM karena tidak memberikan API order/reconciliation kepada aplikasi.

MT4 belum boleh memakai adapter MT5. Integrasi MT4 membutuhkan bridge atau Expert Advisor MT4 terpisah dengan kontrak, idempotency, normalisasi volume/price, dan test Demo sendiri. cTrader juga belum aktif; integrasinya membutuhkan aplikasi cTrader Open API, OAuth state/PKCE, token refresh/revocation, account mapping, adapter order, dan reconciliation. UI akan menandainya `BELUM TERSEDIA` atau `PERLU KONFIGURASI`, bukan berpura-pura login.

---

## 1. Yang harus disiapkan

### 1.1 Akun broker

Anda membutuhkan broker yang menyediakan MetaTrader 5 dan instrumen emas serta Bitcoin. Minta atau cek dari broker:

- nomor login akun MT5 Demo dan/atau Live;
- password trading, bukan investor password;
- nama server MT5 yang tepat;
- apakah simbol emas bernama `XAUUSD`, `XAUUSDm`, `GOLD`, atau nama lain;
- apakah simbol Bitcoin tersedia dan nama exact-nya;
- contract size, minimum lot, maximum lot, lot step, tick size, trading hours, dan minimum jarak SL/TP;
- apakah Algo Trading/API trading diizinkan;
- aturan hedging/netting dan batas posisi.

Nama broker/server/simbol tidak boleh ditebak. Aplikasi memiliki dua kelas instrumen: `XAU` untuk emas dan `BTC` untuk Bitcoin. Nama simbol broker untuk kedua kelas tersebut bisa mempunyai suffix, prefix, contract size, spread, dan jam trading yang berbeda. Bridge mengembalikan `assetClass: "xau" | "btc"` bersama nama simbol exact, lalu XAU//TERM melakukan discovery tanpa menganggap nama simbolnya literal `XAU` atau `BTC`.

### 1.2 Mesin eksekusi MT5

Siapkan komputer yang dapat tetap menyala dan terhubung internet selama trading. Windows dengan MetaTrader 5 desktop adalah pilihan paling sederhana karena Python package MetaTrader5 berkomunikasi dengan terminal MT5 yang terpasang dan sudah login. Jangan menjalankan bridge pada laptop yang sering sleep jika Anda menginginkan monitoring terus-menerus.

Pada mesin ini install:

1. MetaTrader 5 dari broker atau installer resmi.
2. Python 3.10+.
3. Bridge adapter pada folder terpisah.
4. Firewall yang hanya membuka akses dari server aplikasi Anda.
5. Process supervisor/restart policy untuk MT5 dan bridge.

### 1.3 Server aplikasi XAU//TERM

Server aplikasi membutuhkan Node.js 20+, pnpm 10+, dan dua secret server-side:

```env
MT5_BRIDGE_URL=https://alamat-bridge-internal-anda
MT5_BRIDGE_TOKEN=token-random-panjang
```

`MT5_BRIDGE_URL` dan `MT5_BRIDGE_TOKEN` hanya boleh ada pada environment server. Jangan membuatnya menjadi `VITE_*`, jangan menyimpan di `localStorage`, dan jangan menaruhnya pada kode browser.

---

## 2. Arsitektur dan aliran order

Aliran yang benar adalah:

```text
Browser /live
    │ HTTPS + session user
    ▼
XAU//TERM server / tRPC
    │ Authorization: Bearer MT5_BRIDGE_TOKEN
    ▼
MT5 bridge
    │ MetaTrader5 Python API
    ▼
Terminal MetaTrader 5 yang login ke broker
    │
    ▼
Broker Demo atau broker Live
```

Browser tidak pernah berbicara langsung dengan MT5 dan tidak pernah menerima password broker. Server melakukan validasi input, memanggil bridge, dan menolak operasi jika bridge offline. Bridge wajib menggunakan account/mode yang benar, menjalankan `order_check` sebelum `order_send`, memvalidasi tick terbaru, normalisasi volume/harga berdasarkan metadata broker, dan mempertahankan idempotency untuk `clientOrderId`.

Data chart publik yang tampil sebagai reference chart bukan feed eksekusi broker. Saat ini chart reference berasal dari `gold-api.com` dan Binance PAXG/USDT. Order hanya boleh menggunakan metadata dan bid/ask dari MT5 bridge.

---

## 3. Struktur folder yang dipakai

```text
server/mt5.ts                  # adapter server ke bridge + timeout + schema
server/routers.ts              # prosedur trading yang protected
client/src/pages/LiveTrading.tsx # UI broker-backed, tanpa fake fill
client/src/pages/Backtest.tsx  # backtest yang tetap dipertahankan
mt5-bridge/bridge_contract.md  # kontrak endpoint bridge
mt5-bridge/example_adapter.py  # reference adapter Python
mt5-bridge/README.md           # catatan deployment bridge
.env.example                   # template environment
```

`example_adapter.py` adalah reference implementation untuk memulai. Sebelum order nyata, pastikan seluruh endpoint pada `bridge_contract.md` sudah tersedia: status, symbols, account, positions, orders, dan close Demo. Adapter yang hanya mengimplementasikan status/symbols belum cukup untuk trading.

---

## 4. Setup MetaTrader 5 pada akun Demo

### Langkah 1 — Install dan login

Buka terminal MT5 pada mesin eksekusi, pilih broker/server yang benar, lalu login menggunakan login Demo dan password trading. Pastikan terminal menampilkan account number, server, balance, dan equity yang sesuai.

Jangan menggunakan investor password untuk order. Investor password hanya read-only pada banyak broker.

### Langkah 2 — Aktifkan Algo Trading

Di MT5:

1. Buka `Tools → Options → Expert Advisors`.
2. Aktifkan izin algorithmic/API trading yang dibutuhkan terminal.
3. Pastikan tombol `Algo Trading` pada toolbar aktif.
4. Jangan mengaktifkan opsi yang mengizinkan DLL atau koneksi tidak dikenal kecuali memang diperlukan adapter dan Anda memahami risikonya.

### Langkah 3 — Tampilkan instrumen

Pada `Market Watch`, pilih `Show All` atau cari simbol emas dan Bitcoin. Buka detail symbol dan catat:

- nama exact;
- digits dan tick size;
- volume minimum, maksimum, dan step;
- contract size;
- trade mode dan jam trading;
- minimum stop level.

Tidak perlu mengubah nama simbol menjadi `XAUUSD` atau `BTCUSD`. UI akan menampilkan hasil discovery terminal.

### Langkah 4 — Verifikasi manual Demo

Sebelum bridge, pastikan tombol New Order MT5 dapat menampilkan harga dan bahwa akun Demo sedang berada pada jam perdagangan. Jika broker tidak menyediakan XAU atau BTC pada akun tersebut, XAU//TERM tidak dapat menciptakan instrumen itu.

---

## 5. Menjalankan bridge MT5

### 5.1 Instalasi reference adapter

Pada mesin MT5, buka PowerShell:

```powershell
mkdir C:\xauterm-mt5-bridge
cd C:\xauterm-mt5-bridge
py -m venv .venv
.\.venv\Scripts\Activate.ps1
py -m pip install --upgrade pip
py -m pip install MetaTrader5 Flask
```

Salin `mt5-bridge/example_adapter.py` dari repository ke folder tersebut. Set token bridge pada environment bridge, bukan pada repository:

```powershell
$env:MT5_BRIDGE_TOKEN = "buat-token-random-yang-panjang"
$env:PORT = "8787"
py .\example_adapter.py
```

Contoh di atas hanya aman untuk pengembangan di localhost. Untuk server aplikasi yang berbeda mesin, gunakan HTTPS atau private network/VPN. Jangan membuka port bridge ke seluruh internet tanpa firewall dan autentikasi.

### 5.2 Endpoint yang wajib tersedia

Server XAU//TERM memanggil endpoint berikut:

| Endpoint | Fungsi |
| --- | --- |
| `GET /v1/status?mode=demo` | koneksi, server, login, trade permission, waktu tick |
| `GET /v1/symbols` | discovery dua kelas instrumen XAU dan BTC beserta nama simbol exact, metadata, dan bid/ask |
| `GET /v1/account?mode=demo` | balance, equity, margin, leverage |
| `GET /v1/positions?mode=demo` | posisi broker saat ini |
| `POST /v1/orders` | validasi dan kirim order melalui `order_check` lalu `order_send` |
| `POST /v1/positions/close` | close posisi Demo; close Live masih diblokir aplikasi sampai flow ticket confirmation selesai |

Detail JSON dan error ada di [mt5-bridge/bridge_contract.md](./mt5-bridge/bridge_contract.md). Response harus cocok dengan schema server. Jangan mengembalikan password, token, atau full object sensitif MetaTrader.

### 5.3 Pengaturan koneksi Demo dan Live

Jangan memilih akun hanya dari nilai `mode` yang dikirim browser. Bridge harus mempunyai konfigurasi yang mengikat mode ke terminal/account yang benar. Contoh konsep konfigurasi server-side:

```text
DEMO_LOGIN=<login demo pada mesin bridge>
DEMO_SERVER=<server demo broker>
DEMO_TERMINAL=<path terminal demo>
LIVE_LOGIN=<login live pada mesin bridge>
LIVE_SERVER=<server live broker>
LIVE_TERMINAL=<path terminal live terpisah>
```

Nilai ini tidak boleh masuk ke browser atau commit. Untuk keamanan, gunakan terminal/account Demo dan Live yang terpisah atau minimal proses/instance terminal terpisah. Bridge harus menolak request jika login/server aktif tidak cocok dengan mode yang diminta.

---

## 6. Konfigurasi server XAU//TERM

### 6.1 Instalasi aplikasi

```bash
git clone https://github.com/rzzroza/xauterminal.git
cd xauterminal
pnpm install
cp .env.example .env
```

Edit `.env` pada server:

```env
NODE_ENV=production
PORT=3000
MT5_BRIDGE_URL=https://alamat-bridge-anda
MT5_BRIDGE_TOKEN=token-yang-sama-dengan-bridge
```

Jika memakai persistence:

```env
DATABASE_URL=mysql://user:password@host:3306/database
```

Atur environment auth sesuai platform deployment. Schema dan migrasi database dikelola di repository private terpisah [`rzzroza/xauterminal-database`](https://github.com/rzzroza/xauterminal-database); repository aplikasi tetap membawa tipe schema runtime yang dibutuhkan server.

Untuk menjalankan lokal:

```bash
pnpm dev
```

Untuk build production:

```bash
pnpm check
pnpm test -- --run
pnpm build
NODE_ENV=production pnpm start
```

### 6.2 Firewall dan network

Akses yang dibutuhkan adalah server aplikasi → bridge. Browser pengguna tidak perlu mengakses port bridge langsung. Jika bridge pada jaringan private, gunakan VPN/private network. Jika bridge memakai HTTPS public, gunakan certificate valid, token panjang, rate limit, IP allowlist jika tersedia, dan rotasi token.

Jangan menaruh MT5 bridge pada URL yang dapat diakses publik tanpa TLS. Jangan mencetak header Authorization pada log. Jangan menaruh environment file ke GitHub.

---

## 7. Uji Demo dari `/live`

Lakukan checklist berikut secara berurutan:

1. Login ke XAU//TERM menggunakan user yang berhak trading.
2. Buka `/live` dan pastikan status menunjukkan bridge connected.
3. Pilih mode `Demo`.
4. Pastikan account number, server, balance, equity, dan leverage cocok dengan terminal Demo.
5. Pastikan symbol discovery menampilkan satu simbol broker untuk kelas instrumen XAU dan satu simbol broker untuk kelas instrumen BTC, jika keduanya tersedia pada account tersebut.
6. Pastikan broker bid/ask bukan `—`, symbol tradeable, dan volume min/step/max sesuai metadata broker.
7. Kirim satu order Demo dengan volume minimum broker. Isi SL/TP yang valid sesuai jarak minimum broker.
8. Verifikasi status order pada UI dan ticket/position pada terminal MT5.
9. Tutup atau kelola posisi dari sisi yang sudah diizinkan, lalu cocokkan profit, volume, dan harga dengan terminal.
10. Ulangi satu order untuk memastikan retry/client order ID tidak membuat duplicate order.

Jika salah satu langkah gagal, jangan pindah ke Live. Perbaiki bridge atau konfigurasi broker terlebih dahulu.

---

## 8. Menjalankan auto-trade dari strategi Backtest

Auto-trade mengambil konfigurasi strategi dari `/backtest`, tetapi tidak mengambil data eksekusi dari feed publik. Jalankan backtest, pilih strategi dan parameter, lalu tekan **Gunakan di Live**. Di `/live`, pilih simbol exact hasil discovery broker, pastikan mode `Demo`, dan tekan **Mulai Demo**. Worker akan mengabaikan candle forming terakhir, memeriksa quote stale, trade permission, spread, posisi maksimum, daily loss lock, metadata contract size/volume, lalu mengirim order dengan `clientOrderId` deterministic.

Worker hanya boleh dijalankan pada satu proses persisten yang terhubung ke bridge. Gunakan environment berikut pada VM/server worker, bukan Vercel serverless:

```env
AUTO_TRADE_WORKER_ENABLED=true
AUTO_TRADE_PERSISTENT_RUNTIME=true
AUTO_TRADE_POLL_MS=15000
```

`AUTO_TRADE_PERSISTENT_RUNTIME=true` adalah guard tambahan agar worker tidak aktif tanpa sengaja pada runtime request-based. Konfigurasi worker saat ini berada di registry proses; setelah restart, konfigurasi harus dimulai ulang dari `/live` dan posisi pada broker harus direkonsiliasi sebelum melanjutkan. Jangan menganggap browser tertutup sebagai penghentian worker; gunakan tombol **Stop / kill switch** atau hentikan proses worker. Untuk produksi multi-instance, tambahkan persistence/lease database dan idempotency store bridge sebelum scale-out.

Daily loss `0` berarti disabled; gunakan nilai positif untuk lock berbasis equity awal hari. Jika bridge/network error terjadi, worker tetap running dan mencoba poll berikutnya; error konfigurasi/risk tetap ditampilkan pada status dan harus ditangani sebelum melanjutkan.

Auto-trade Live tetap fail-closed selama `DIRECT_LIVE_ENABLED` bukan string tepat `true`. Setelah flag itu diaktifkan, worker dapat mengirim order Live menggunakan risk gate, notional limit, daily-loss lock, posisi maksimum, dan lease database; ini tetap bukan jaminan profit atau eksekusi tepat waktu. Tombol order Live manual dan close Live memakai nonce confirmation. Jangan mengaktifkan flag sebelum Demo stabil, API key tanpa Withdraw siap, dan kill switch diuji.

Vercel dapat dipakai untuk web/API jika seluruh endpoint bridge dapat dijangkau, tetapi jangan menyalakan worker auto-trade di Vercel tanpa bukti runtime persisten dan single-instance lease. Rekomendasi: deploy web/API di Vercel dan jalankan worker/bridge pada VM atau service persisten yang dipantau.

---

## 9. Mengaktifkan Live dengan aman

Live tidak boleh diaktifkan hanya karena UI bisa dibuka. Sebelum memakai akun Live:

- Demo lifecycle sudah berhasil dan direkonsiliasi;
- bridge menunjukkan login/server Live yang tepat;
- Algo Trading aktif pada terminal Live;
- XAU/BTC tersedia dan tradeable pada akun Live;
- volume, contract size, margin, stop distance, dan trading hours sudah dipahami;
- firewall, TLS/private network, audit log, restart policy, dan kill switch sudah diuji;
- saldo risiko kecil dan batas kerugian sudah ditetapkan oleh pemilik akun.

Pada UI, pilih `Live`, pilih simbol hasil discovery, masukkan side, volume, SL, dan TP, lalu periksa preview. Tombol Live meminta konfirmasi payload. Server menerbitkan nonce yang terikat ke user, symbol, side, volume, SL, dan TP; nonce hanya berlaku 90 detik dan hanya dapat dipakai sekali. Mengubah salah satu field menyebabkan nonce ditolak.

Untuk order pertama Live, gunakan volume paling kecil yang diizinkan broker. Perhatikan bahwa XAU dan BTC dapat mempunyai contract size dan margin yang sangat berbeda. Jangan menyalin lot XAU ke BTC tanpa memeriksa metadata broker.

> Close posisi Live memakai nonce server 90 detik yang terikat pada user, simbol, arah close, dan ukuran posisi. Jika posisi berubah sebelum nonce dipakai, server menolak request; rekonsiliasi posisi di Bybit sebelum mencoba lagi.

---

## 9. Troubleshooting

### `MT5 bridge belum dikonfigurasi`

`MT5_BRIDGE_URL` atau `MT5_BRIDGE_TOKEN` belum ada pada environment server. Set keduanya, restart server, dan pastikan bukan hanya ada pada `.env` browser/build client.

### `MT5 bridge timeout` atau `bridge offline`

Pastikan proses bridge hidup, terminal MT5 terbuka dan login, firewall mengizinkan koneksi dari server aplikasi, URL benar, dan certificate HTTPS valid. Coba endpoint status dari server bridge dengan token yang benar; jangan menaruh token pada chat atau screenshot.

### Kelas instrumen XAU atau BTC tidak muncul

Buka Market Watch → Show All, pastikan broker memang menyediakan instrumen tersebut pada account type Anda, dan periksa nama exact serta description. Bridge harus mengklasifikasikan setiap hasil sebagai `assetClass: "xau"` atau `assetClass: "btc"`; nama exact dapat berupa `XAUUSDm`, `GOLD`, `BTCUSDm`, atau nama broker lain.

### `trade disabled` atau `market closed`

Cek trading hours broker, hari libur, status symbol, Algo Trading, dan izin account. Aplikasi tidak boleh memaksa order ketika broker menolak perdagangan.

### Volume atau SL/TP ditolak

Gunakan volume minimum/step/max yang ditampilkan broker. Untuk SL/TP, gunakan digits dan tick size symbol serta minimum stop distance broker. XAU/BTC dapat memiliki aturan yang berbeda.

### Account Demo/Live tertukar

Hentikan bridge, verifikasi login/server/terminal yang aktif, pisahkan proses Demo dan Live, lalu jalankan kembali. Jangan menyelesaikan masalah ini dengan mengubah mode di browser saja.

### Order duplicate setelah retry

Periksa idempotency store bridge berdasarkan `clientOrderId`, status ticket pada MT5, dan audit log server. Jangan mengirim order manual berulang sebelum status order sebelumnya direkonsiliasi.

---

## 10. Operasional dan kill switch

Bridge harus dipantau dari sisi proses, koneksi terminal, waktu tick terakhir, dan status trade permission. Sediakan cara untuk menghentikan order baru tanpa menghapus posisi, misalnya environment flag atau firewall rule pada bridge. Saat quote stale, terminal disconnect, server mismatch, margin tidak cukup, atau response bridge tidak valid, sistem harus menolak order baru.

Rotasi `MT5_BRIDGE_TOKEN` jika token pernah masuk log, screenshot, issue, atau environment yang salah. Setelah rotasi, restart bridge dan server lalu jalankan ulang Demo verification. Backup konfigurasi hanya dalam secret manager.

---

## 11. Backtest tetap tersedia

Buka `/backtest` untuk riset realtime/backtest. Backtest memakai engine deterministik dan data candle, bukan account broker. Strategi yang tersedia meliputi Order Flow, **Liquidity Sweep + MSS**, Liquidity Imbalance/FVG, SNR Break-Retest, EMA Cross, dan Price Action Breakout. Liquidity Sweep + MSS mendeteksi BSL di atas swing/equal high, SSL di bawah swing/equal low, high/low sesi, serta level psikologis; lalu menunggu rejection, MSS, displacement, dan retrace ke FVG/order block. SL ditempatkan di balik wick sweep dengan buffer ATR dan TP diarahkan ke liquidity lawan atau fallback RR. Entry langsung pada spike/sweep ditolak.

Strategi menggunakan candle tertutup. Timestamp candle diasumsikan UTC; data feed yang tidak memiliki timestamp valid atau belum cukup untuk bias H1/M15 menghasilkan neutral/no-trade, bukan bias yang dikarang. Bias memakai agregasi M15 untuk feed 1m/5m dan H1 untuk feed yang lebih tinggi; eksekusi dapat memakai 1m/5m. Session high/low dan level psikologis bukan jaminan liquidity aktual. London–New York overlap, berita makro AS, spread, slippage, dan noise XAU/USD tetap harus dibatasi melalui max spread, daily loss, max positions, dan risk per trade.

Alternatif akun trading yang sudah operasional adalah akun broker **MetaTrader 5** melalui `/live` dan MT5 bridge, selain akun perpetual direct Bybit melalui `/direct`. `/live` melakukan discovery simbol exact dari broker sehingga bisa memakai `XAUUSD`, `GOLD`, suffix, atau nama broker lain; jangan menebak nama simbol. Direct Exchange saat ini hanya mengklaim dukungan Bybit untuk `XAUTUSDT`, `PAXGUSDT`, dan `BTCUSDT`. Provider exchange tambahan belum diaktifkan karena credential/passphrase, bracket SL/TP, precision, demo/live base URL, rate-limit handling, dan reconciliation harus diuji end-to-end terlebih dahulu; jangan memasukkan API key provider lain ke UI yang masih berlabel Bybit.

Voice transcription tersedia melalui prosedur protected `voice.transcribe`. Audio URL diproses server-side dan `MANUS_API_URL`/`MANUS_API_KEY` tidak pernah dikirim ke browser.

---

## 12. Direct trading dari HP (tanpa MT5, tanpa VPS)

Halaman `/direct` mengeksekusi order langsung dari server web ke API Bybit. Tidak ada terminal MT5, bridge, atau komputer yang harus menyala: HP hanya membuka website, dan scheduler GitHub Actions memanggil tick auto-trade setiap 5 menit.

```text
HP / browser
    │ HTTPS + session Manus
    ▼
XAU//TERM server (Vercel/Node)
    │ API key terenkripsi AES-256-GCM
    ▼
Bybit v5 REST API (demo atau live)
```

Instrumen yang didukung: `XAUTUSDT` dan `PAXGUSDT` (emas token) serta `BTCUSDT`, semuanya perpetual USDT.

### 12.1 Environment yang dibutuhkan

```env
DATABASE_URL=mysql://user:password@host:3306/xauterminal
EXCHANGE_ENCRYPTION_KEY=<openssl rand -base64 32>
DIRECT_LIVE_ENABLED=false
DIRECT_MAX_NOTIONAL_USDT=100
AUTOMATION_SECRET=<random-panjang>
```

`EXCHANGE_ENCRYPTION_KEY` wajib tetap sama; jika hilang, API key tersimpan tidak dapat dibuka dan harus dihubungkan ulang. Jalankan migrasi terbaru dari repository database (`pnpm migrate`) sebelum memakai `/direct`.

### 12.2 Membuat API key Bybit

Buat API key dengan izin **Read + Trade** saja, **tanpa Withdraw**. Sebaiknya pakai sub-akun khusus bot. Buka `/direct`, pilih environment, lalu simpan key. Server memvalidasi key sebelum menyimpannya dan tidak pernah mengirim secret kembali ke browser.

### 12.3 Urutan uji yang aman

1. Hubungkan API key **Demo** pada environment Demo Bybit yang sesuai dengan endpoint aplikasi.
2. Kirim satu market order kecil dengan SL/TP, cek posisi dan riwayat.
3. Aktifkan auto-trade Demo, tekan **Tick sekarang**, lalu pastikan scheduler berjalan.
4. Baru setelah stabil, siapkan API key Live di sub-akun terpisah, set `DIRECT_LIVE_ENABLED=true`, dan hubungkan lewat `/direct`.

Order Live memakai nonce server 90 detik yang terikat ke symbol, side, qty, SL, dan TP, plus konfirmasi frasa di UI. Close Live juga memakai nonce.

### 12.4 Scheduler tanpa VPS

Workflow `.github/workflows/direct-tick.yml` memanggil endpoint `POST /api/automation/direct-tick` setiap 5 menit. Tambahkan repository secrets:

```text
APP_URL=https://domain-aplikasi-anda
AUTOMATION_SECRET=<sama dengan environment server>
```

GitHub cron memiliki interval minimum 5 menit dan bisa terlambat saat antrean padat; ini bukan eksekusi real-time dan tidak boleh dipakai untuk strategi scalping. Tick juga bisa dipicu manual lewat **Actions → Direct auto-trade tick → Run workflow**. Workflow dibatasi 5 menit dan endpoint harus selesai sebelum batas timeout platform deployment.

### 12.5 Batas risiko

- Auto-trade mengevaluasi candle tertutup dan melewati spread, max posisi, daily loss lock, serta batas notional.
- Kill switch tersedia per konfigurasi dan langsung menghentikan order baru.
- Semua order tercatat di `direct_order_logs`.
- Fitur ini bukan jaminan profit; gunakan dana risiko kecil dan pahami biaya funding/fee perpetual.

### 12.6 Batas teknis dan recovery

- Satu tick memproses paling banyak 25 konfigurasi running. Setiap konfigurasi memerlukan request candle, instrument/ticker, saldo, dan posisi; jangan membuat banyak konfigurasi tanpa mengukur timeout dan rate limit akun Bybit.
- Setiap konfigurasi memperoleh **database lease 180 detik** sebelum diproses. Lease mencegah scheduler GitHub, tombol **Tick sekarang**, atau dua instance server mengirim order yang sama secara bersamaan. Jika proses mati, lease kedaluwarsa dan dapat diambil worker berikutnya.
- Request `POST /v5/order/create` tidak di-retry otomatis. Ini disengaja: timeout tidak membuktikan order gagal dan retry buta dapat menggandakan posisi. Setelah timeout, cek posisi/riwayat Bybit dan audit log sebelum mengirim ulang.
- Request read-only dapat gagal karena timeout, maintenance, atau rate limit Bybit. Tick berikutnya akan mencoba lagi; tidak ada jaminan setiap candle diproses tepat waktu.
- Quantity memakai `qtyStep`, `minOrderQty`, dan `maxOrderQty` dari instrument Bybit; simbol harus berstatus `Trading`, quote harus tersedia, dan notional order tetap dibatasi `DIRECT_MAX_NOTIONAL_USDT`.
- `EXCHANGE_ENCRYPTION_KEY` adalah kunci data-at-rest. Rotasi kunci belum otomatis: rotasi memerlukan decrypt/re-encrypt terkontrol atau semua akun exchange harus dihubungkan ulang. Backup key di secret manager, bukan GitHub.
- Fitur yang belum didukung: withdraw, limit/conditional order umum, multi-exchange, trailing stop, auto-trade Live tanpa guard tambahan, dan jaminan eksekusi pada setiap candle.

---

## 13. Quality gates developer

Sebelum commit atau deploy:

```bash
pnpm check
pnpm test -- --run
pnpm build
npx tsx scripts/check-engine.ts
pnpm exec drizzle-kit check
git diff --check
```

---

## Referensi proyek

- [MT5 bridge contract](./mt5-bridge/bridge_contract.md)
- [MT5 bridge setup](./mt5-bridge/README.md)
- [Reference Python adapter](./mt5-bridge/example_adapter.py)
- [MetaTrader 5 Python integration](https://www.mql5.com/en/docs/python_metatrader5)

Maintainer: **rzzroza**. Lisensi: MIT, lihat [LICENSE](./LICENSE).
