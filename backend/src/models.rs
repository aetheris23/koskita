use serde::Serialize;
use sqlx::FromRow;

#[derive(FromRow, Serialize)]
pub struct Pengguna {
    pub id: i64,
    pub username: String,
    pub nama: String,
    pub password_hash: String,
}

#[derive(FromRow, Serialize, Clone)]
pub struct Kamar {
    pub id: i64,
    pub nomor: String,
    pub nama: String,
    pub lantai: i64,
    pub kapasitas: i64,
    pub harga_sewa: i64,
    pub fasilitas: String,
    pub status: String,
    pub catatan: String,
    pub golongan_listrik: String,  // <-- BARU
    pub zona_air: String,          // <-- BARU
}

#[derive(FromRow, Serialize)]
pub struct Penghuni {
    pub id: i64,
    pub kamar_id: i64,
    pub nama: String,
    pub telepon: String,
    pub pekerjaan: String,
    pub tanggal_masuk: String,
    pub tanggal_keluar: Option<String>,
    pub aktif: bool,
    pub kamar_nomor: String,
}

#[derive(FromRow, Serialize)]
pub struct Tagihan {
    pub id: i64, pub penghuni_id: i64, pub kamar_id: i64, pub periode: String,
    pub biaya_sewa: i64, pub biaya_listrik: i64, pub biaya_air: i64, pub total: i64,
    pub jatuh_tempo: String, pub status: String, pub dibayar_pada: Option<String>,
    pub metode: Option<String>,
    pub dibayar_sebagian: Option<i64>,  // <-- BARU
    pub nama: String, pub telepon: String, pub kamar_nomor: String,
}

#[derive(FromRow, Serialize)]
pub struct Meteran {
    pub id: i64,
    pub kamar_id: i64,
    pub jenis: String, // listrik | air
    pub periode: String,
    pub angka_awal: f64,
    pub angka_akhir: f64,
    pub tarif: f64,
    pub total: i64,
    pub dicatat_pada: String,
}