# XAU//TERM: arah visual

Reading this as: terminal trading dan backtest XAU/USD untuk operator yang memantau feed market dan menguji strategi, dengan bahasa visual retro pixel dari PDF pengguna. Dial ENERGY 2 / RHYTHM 2 / MOTION 1.

## Sistem visual

- **Permukaan:** krem hangat sebagai latar, mint pucat untuk kepala panel, dan bidang panel terang agar angka serta tabel tetap mudah dipindai.
- **Palet:** charcoal untuk teks dan bingkai, mustard untuk fokus/seleksi, hijau gelap untuk status positif, dan merah gelap untuk status risiko. Hijau dan merah hanya menandai data atau state yang sesuai.
- **Motif:** checker 32 px berkontras rendah mengulang identitas pixel pada PDF; permukaan kartu dan chart tetap solid supaya pola tidak mengganggu data.
- **Tipografi:** Press Start 2P untuk wordmark dan judul pendek; Space Mono untuk teks, angka, tabel, dan kontrol agar nilai pasar mudah dibandingkan. [Sumber font resmi Google Fonts](https://fonts.googleapis.com/css2?family=Press+Start+2P&family=Space+Mono:wght@400;700&display=swap).
- **Geometri:** sudut siku dan bingkai charcoal tegas mengikuti referensi. Bayangan offset hanya dipakai selektif untuk menandai panel market utama.
- **Ikon dan navigasi:** Radio menandai feed/auto-trade, BarChart3 menandai Backtest, dan Activity menandai pesan status. ArrowUpRight hanya ada di kartu workspace yang benar-benar bernavigasi, sebagai petunjuk tujuan route.
- **Komposisi:** shell terminal ringkas. Kartu Auto-trade dan Backtest setara ukurannya karena keduanya adalah tujuan utama yang nyata. Ruang kosong menjaga canvas untuk data market, chart, dan tabel saat tersedia, bukan diisi metrik promosi.
- **Gerak:** ticker dan indikator live tidak berdenyut, sesuai MOTION 1. Hover dan state aktif tetap memberi umpan balik; playback Backtest tetap bergerak karena merupakan kontrol inti.

## Alasan keputusan implementasi

| Keputusan | Alasan |
|---|---|
| Tema terang mint dan krem | PDF adalah arahan visual yang disetujui, dan bidang cerah memisahkan permukaan dari pola latar. |
| Motif checker 32 px berkontras rendah | Mengulang identitas pixel yang teramati pada PDF, sementara kartu dan chart tetap memakai bidang solid untuk menjaga fokus data. |
| Press Start 2P hanya pada wordmark dan judul pendek | Memberi suara retro tanpa mengorbankan keterbacaan angka, label, dan teks yang lebih panjang. |
| Space Mono untuk teks, angka, tabel, dan kontrol | Lebar karakter tetap memudahkan pemindaian nilai pasar dan data kolom. |
| Garis tegas dan sudut siku | Mengikuti bingkai charcoal dan sudut dominan siku yang teramati pada PDF. |
| Satu bayangan offset pada panel market utama | Menandai focal point dashboard tanpa membuat semua permukaan terasa melayang. |
| Mustard, hijau, dan merah dibuat lebih gelap untuk pemakaian teks | Memenuhi kontras pada tema terang sambil mempertahankan arti status untung/rugi dan peringatan. |
| Label status hanya untuk umur feed, koneksi, dan gate server | Setiap label menyatakan state nyata dan memakai teks, bukan warna saja. |
| Ikon relevan serta panah terbatas pada kartu route | Radio, chart, dan activity mengidentifikasi fungsi/data nyata; panah kecil hanya membantu menemukan tujuan tautan workspace. |
| Kartu Auto-trade dan Backtest memiliki bobot setara | Keduanya adalah workspace yang tersedia, bukan klaim fitur promosi dengan prioritas berbeda. |
| Tiap route punya satu focal point operasional | Overview dimulai dari market pulse, Backtest dari konfigurasi strategi, dan Live dari gate server. |
| Ticker dibuat statis dan dot live tidak berdenyut | Sesuai dial MOTION 1; nilai dan status tetap tampil, sedangkan playback backtest tetap berjalan karena itu interaksi inti. |
| Ruang kosong tidak diisi dengan metrik rekaan | Dashboard menunggu data market atau hasil simulasi sungguhan, jadi canvas tetap tenang tanpa statistik dekoratif. |
| Jendela candle menyusut pada layar sempit | Membatasi chart Backtest ke 48 bar pada layar ponsel, 120 pada tablet, dan 240 pada desktop agar badan candle tetap mudah dibaca saat simulasi berjalan. |
| Warna candle memakai token status situs | Hijau evergreen `#2f6b4f` dan merah bata `#a3443a` memberi kontras kuat di atas panel terang; nilai yang sama dipakai pada status untung/rugi dan chart. |
| Kontrol sentuh minimum 44 px dan susunan mobile yang bertumpuk | Menjaga aksi tetap terjangkau pada layar ponsel dan saat lebar efektif menyusut karena zoom. |
