# 🏠 KosKita — Sistem Manajemen Kos & Apartemen

Aplikasi web full-stack untuk mengelola kos-kosan / apartemen: data kamar & penghuni,
tagihan bulanan otomatis, pengingat pembayaran via WhatsApp, pencatatan meteran listrik & air
dengan tarif golongan PLN / zona PDAM, pembayaran cicilan, dan laporan pemasukan
siap export **PDF multi-halaman** & **Excel**.

![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-Axum_0.7-000000?logo=rust)
![SQLite](https://img.shields.io/badge/SQLite-SQLx_0.8-003B57?logo=sqlite)
![Vite](https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green)

---

## ✨ Fitur Utama

| Modul | Kemampuan |
|---|---|
| **Dashboard** | Okupansi, pemasukan bulan ini, penghuni aktif, piutang; grafik pemasukan 6 bulan; donut hunian; pembayaran terakhir; pengingat terdekat |
| **Kamar** | CRUD kamar, status otomatis (Tersedia / Penuh / Perawatan), fasilitas, kapasitas; **harga manual + rekomendasi otomatis** dari pola nomor kamar (A=Standard, B=Deluxe, C=Premium), lantai, kapasitas & fasilitas |
| **Penghuni** | CRUD, check-out dengan tanggal keluar, riwayat penghuni lama, validasi kapasitas kamar |
| **Tagihan** | Generate otomatis per periode (background job tiap jam + tombol manual), komponen sewa + listrik + air, jatuh tempo configurable, status **Belum / Nyicil / Lunas**, pembayaran penuh & **cicilan** dengan riwayat, batalkan lunas, filter & pencarian |
| **Listrik & Air** | Catat meter awal/akhir per kamar per periode; angka awal otomatis dari periode sebelumnya; tarif **blok progresif PLN** per golongan & **zona PDAM**; biaya tersinkron otomatis ke tagihan yang belum lunas |
| **Pengingat** | Hanya menampilkan tagihan belum lunas / nyicil yang jatuh tempo ≤ 7 hari atau lewat; **kirim pengingat WhatsApp** sekali klik (pesan sudah tersusun); tandai lunas cepat |
| **Laporan** | Rekap tahunan, grafik stacked (sewa/listrik/air), tabel + baris total; export **Excel (.xlsx)** dan **PDF** (potret / lanskap, kop surat, kartu ringkasan, header berulang, footer nomor halaman, blok tanda tangan) |
| **Pengaturan** | Nama kos, alamat, tarif default, tanggal jatuh tempo bulanan |
| **Keamanan** | Login JWT (bcrypt hash), middleware proteksi semua endpoint, CORS |
| **UI/UX** | Responsif (sidebar drawer di mobile), toast, modal, dialog konfirmasi, ErrorBoundary anti layar-putih, tema hijau-amber khas kos |

## 🧱 Teknologi

- **Frontend:** React 18, Vite 5, React Router 6, Recharts, jsPDF + jspdf-autotable, SheetJS (xlsx), Axios
- **Backend:** Rust, Axum 0.7, SQLx 0.8 (SQLite, mode WAL), jsonwebtoken 9, bcrypt, chrono, tower-http
- **Database:** SQLite single-file (`backend/kos.db`) — tanpa server database terpisah, migrasi idempotent saat startup

## 📁 Struktur Proyek

```text
koskita/
├── backend/
│   ├── Cargo.toml
│   └── src/
│       ├── main.rs        # bootstrap server, background job tagihan, serve static dist
│       ├── api.rs         # seluruh handler REST + engine tarif PLN/PDAM
│       ├── db.rs          # skema, migrasi idempotent, seed data contoh
│       └── models.rs      # struct FromRow/Serialize
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js     # proxy /api → localhost:8080
│   └── src/
│       ├── main.jsx · App.jsx · api.js · utils.js · index.css
│       ├── components/    # Layout.jsx, ui.jsx (Icon, Modal, Toast, Confirm, ErrorBoundary)
│       └── pages/         # Login, Dashboard, Kamar, Penghuni, Tagihan, Meteran,
│                          # Pengingat, Laporan, Pengaturan
├── .env.example
├── .gitignore
└── README.md