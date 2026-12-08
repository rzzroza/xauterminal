export type WorkflowStep = {
  slug: string;
  step: number;
  shortLabel: string;
  title: string;
  subtitle: string;
  src: string;
  alt: string;
  body: string[];
  checks: string[];
  cta: { href: string; label: string };
};

export const WORKFLOW_STEPS: WorkflowStep[] = [
  {
    slug: "market-feed",
    step: 1,
    shortLabel: "FEED",
    title: "Market Feed",
    subtitle: "Pantau spot XAU/USD dan candle XAUT_USDT secara real-time",
    src: "/dashboard/references/workflow-01-market-feed.svg",
    alt: "Diagram langkah 1: chart candle XAU/USD naik dengan panel spot gold, candle XAUT_USDT, dan sumber feed gold-api + Binance.",
    body: [
      "Langkah pertama selalu melihat pasar dulu. Dashboard menampilkan spot XAU/USD beserta bid, ask, dan spread, sedangkan candle XAUT_USDT, BTC_USDT, dan PAXG_USDT dipakai untuk chart dan uji strategi.",
      "Feed harga berasal dari gold-api untuk spot emas dan Binance untuk data candle. Kalau feed macet, halaman akan menandainya stale agar kamu tidak mengambil keputusan dari harga basi.",
    ],
    checks: [
      "Quote tidak ditandai stale",
      "Spread masuk akal, tidak melebar ekstrem",
      "Chart candle bergerak mengikuti harga terbaru",
    ],
    cta: { href: "/", label: "Lihat market pulse" },
  },
  {
    slug: "backtest",
    step: 2,
    shortLabel: "BACKTEST",
    title: "Backtest",
    subtitle: "Uji Liquidity Sweep + MSS secara deterministik sebelum live",
    src: "/dashboard/references/workflow-02-backtest.svg",
    alt: "Diagram langkah 2: replay chart backtest dengan label SWEEP pada spike bawah, MSS saat struktur berubah, penanda BUY, serta garis SL dan TP.",
    body: [
      "Di halaman Backtest kamu memilih strategi (misalnya Liquidity Sweep + MSS: sweep BSL/SSL, penolakan, market structure shift, displacement, lalu retrace), mengatur risiko per trade, spread, saldo awal, dan komisi.",
      "Simulasi berjalan bar demi bar dengan hasil yang deterministik — data dan parameter yang sama selalu menghasilkan uji yang sama — sehingga kamu bisa membandingkan perubahan parameter secara adil sebelum uang sungguhan dipertaruhkan.",
    ],
    checks: [
      "Mulai dari timeframe dan jumlah bar yang cukup",
      "Risk per trade kecil dulu, misalnya ≤1%",
      "Perhatikan SL/TP yang terpasang di tiap entry",
    ],
    cta: { href: "/backtest", label: "Buka Backtest" },
  },
  {
    slug: "tinjau-hasil",
    step: 3,
    shortLabel: "TINJAU",
    title: "Tinjau Hasil & Risiko",
    subtitle: "Periksa equity dan risiko, lalu simpan run ke vault",
    src: "/dashboard/references/workflow-03-review-risk.svg",
    alt: "Diagram langkah 3: equity curve hasil backtest dengan kartu metrik equity, win rate, drawdown, total trades, dan tombol simpan run ke vault.",
    body: [
      "Setelah simulasi selesai, periksa ringkasannya: net profit, win rate, profit factor, drawdown maksimum, Sharpe, jumlah trade, dan expectancy. Equity curve menunjukkan perjalanan saldo, sedangkan trade log merinci tiap posisi beserta alasannya (SL/TP).",
      "Run yang bagus bisa disimpan ke Trade Vault (per akun) untuk dibandingkan dengan run lain, atau konfigurasinya dipakai di halaman Live. Expectancy negatif atau drawdown besar artinya strategi belum layak live, meskipun beberapa trade terlihat profitable.",
    ],
    checks: [
      "Expectancy positif setelah spread & komisi",
      "Drawdown masih nyaman di saldo nyata",
      "Jumlah trade cukup, bukan hasil kebetulan",
    ],
    cta: { href: "/backtest", label: "Tinjau hasil di Backtest" },
  },
  {
    slug: "risk-gate",
    step: 4,
    shortLabel: "RISK GATE",
    title: "Risk Gate Server",
    subtitle: "Live hanya jalan bila semua syarat server terpenuhi",
    src: "/dashboard/references/workflow-04-risk-gate.svg",
    alt: "Diagram langkah 4: checklist syarat server — live enabled, API key MEXC Read+Trade tanpa withdraw, encryption key, automation secret — dengan perisai gembok.",
    body: [
      "Live tidak dibuka dari browser. Server memeriksa syarat satu per satu: live diaktifkan di konfigurasi server (DIRECT_LIVE_ENABLED), kunci enkripsi kredensial terpasang, secret penjadwal cocok, dan API key MEXC kamu hanya punya izin Read + Trade tanpa withdraw.",
      "Satu syarat saja gagal, auto-trade tetap terkunci dan tidak ada order yang dikirim. Inilah pengaman agar akun dan dana tidak bisa digerakkan dari sisi client semata.",
    ],
    checks: [
      "Status live di halaman Live menunjukkan diizinkan server",
      "API key MEXC: Read + Trade, withdraw OFF",
      "Setelah mengubah env di Vercel, lakukan redeploy",
    ],
    cta: { href: "/live", label: "Cek status Live" },
  },
  {
    slug: "auto-trade-mexc",
    step: 5,
    shortLabel: "AUTO-TRADE",
    title: "Auto-Trade MEXC",
    subtitle: "Scheduler tick → strategi → risk gate → order + SL/TP",
    src: "/dashboard/references/workflow-05-auto-trade.svg",
    alt: "Diagram langkah 5: alur scheduler, strategi, risk gate, lalu order MEXC XAUT_USDT dengan SL/TP, monitoring posisi, dan tombol STOP.",
    body: [
      "Penjadwal eksternal memanggil endpoint tick server secara berkala dengan tanda tangan rahasia. Setiap tick menjalankan strategi pada data terbaru, melewati risk gate, lalu mengirim order XAUT_USDT ke MEXC Futures lengkap dengan stop loss dan take profit.",
      "Semua percobaan order tercatat di order log untuk direkonsiliasi dengan posisi di MEXC. Tombol STOP mencegah tick baru, tetapi order yang sedang diproses mungkin masih terkirim — tunggu worker selesai dan cek posisi sebelum menyalakan lagi.",
    ],
    checks: [
      "Pantau order pertama: SL/TP benar-benar terpasang",
      "Bandingkan posisi & PnL dengan aplikasi MEXC",
      "Tekan STOP sekarang juga bila ada keanehan harga atau order",
    ],
    cta: { href: "/live", label: "Buka Auto-Trade" },
  },
];

export function workflowStepBySlug(slug: string | undefined) {
  return WORKFLOW_STEPS.find(s => s.slug === slug);
}

export function workflowHref(step: WorkflowStep) {
  return `/alur/${step.slug}`;
}
