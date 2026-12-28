use crate::models::*;
use crate::AppState;
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::middleware::{self, Next};
use axum::response::Response;
use axum::routing::{get, post, put};
use axum::{Json, Router};
use axum::extract::Request;
use chrono::{Datelike, Local};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::{query, query_as, query_scalar, SqlitePool};
use std::collections::HashMap;

pub type ApiError = (StatusCode, Json<Value>);

fn err(s: StatusCode, m: &str) -> ApiError {
    (s, Json(json!({ "error": m })))
}
fn dberr(e: sqlx::Error) -> ApiError {
    (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "error": e.to_string() })))
}

pub fn periode_now() -> String { Local::now().format("%Y-%m").to_string() }

// === TAMBAHKAN DI SINI ===
/// Hitung biaya listrik berdasarkan golongan PLN (tarif blok progresif resmi 2024-2026).
/// Pemakaian dalam kWh. Mengembalikan total rupiah.
pub fn hitung_listrik_pln(golongan: &str, kwh: f64) -> i64 {
    if kwh <= 0.0 { return 0; }
    
    // Tarif blok sesuai Permen ESDM (Rupiah per kWh)
    let tarif_blok: &[(f64, f64)] = match golongan {
        "R1M-450"  => &[(20.0, 415.0), (40.0, 605.0), (f64::INFINITY, 1114.0)],   // Subsidi
        "R1-900S"  => &[(20.0, 605.0), (40.0, 605.0), (f64::INFINITY, 1352.0)],   // Subsidi
        "R1-900"   => &[(f64::INFINITY, 1352.0)],                                 // Non-Subsidi (flat)
        "R1-1300"  => &[(f64::INFINITY, 1444.0)],                                 // Paling umum di kos
        "R2-3500"  => &[(f64::INFINITY, 1699.0)],
        "R3-5500"  => &[(f64::INFINITY, 1699.0)],
        _          => &[(f64::INFINITY, 1444.0)],                                 // Default R1/1300
    };
    
    let mut sisa = kwh;
    let mut total = 0.0;
    let mut prev = 0.0;
    for (limit, harga) in tarif_blok {
        let batas = *limit;
        if sisa <= 0.0 { break; }
        let ambil = if batas.is_infinite() { sisa } else { (batas - prev).min(sisa) };
        total += ambil * harga;
        sisa -= ambil;
        prev = batas;
    }
    total.round() as i64
}

/// Hitung biaya air PDAM per zona (tarif flat per m³, mengacu rata-rata nasional 2024).
pub fn hitung_air_pdam(zona: &str, m3: f64) -> i64 {
    if m3 <= 0.0 { return 0; }
    let tarif = match zona {
        "rumah"      => 6_500.0,  // Rumah tangga (subsidi)
        "komersial"  => 12_500.0, // Kos, ruko, bisnis kecil
        "industri"   => 18_000.0, // Industri
        _            => 8_000.0,  // Default
    };
    (m3 * tarif).round() as i64
}

pub const GOLONGAN_LISTRIK: &[(&str, &str)] = &[
    ("R1M-450", "R1M / 450 VA (Subsidi)"),
    ("R1-900S", "R1 / 900 VA (Subsidi)"),
    ("R1-900",  "R1 / 900 VA (Non-Subsidi)"),
    ("R1-1300", "R1 / 1300 VA ⭐"),
    ("R2-3500", "R2 / 3500 VA"),
    ("R3-5500", "R3 / 5500 VA+"),
];
pub const ZONA_AIR: &[(&str, &str)] = &[
    ("rumah",     "Rumah Tangga"),
    ("komersial", "Komersial / Bisnis ⭐"),
    ("industri",  "Industri"),
];
pub fn today() -> String { Local::now().format("%Y-%m-%d").to_string() }

fn shift_period(p: &str, delta: i32) -> String {
    let y: i32 = p[0..4].parse().unwrap_or(2026);
    let m: i32 = p[5..7].parse().unwrap_or(1);
    let t = y * 12 + (m - 1) + delta;
    format!("{}-{:02}", t / 12, t % 12 + 1)
}

async fn setting(pool: &SqlitePool, key: &str, def: &str) -> String {
    query_scalar::<_, String>("SELECT nilai FROM pengaturan WHERE kunci=?")
        .bind(key).fetch_optional(pool).await.ok().flatten().unwrap_or_else(|| def.into())
}

const TAGIHAN_JOIN: &str = "SELECT t.id, t.penghuni_id, t.kamar_id, t.periode, t.biaya_sewa, t.biaya_listrik, t.biaya_air, t.total, t.jatuh_tempo, t.status, t.dibayar_pada, t.metode, t.dibayar_sebagian, p.nama, p.telepon, k.nomor kamar_nomor FROM tagihan t JOIN penghuni p ON p.id=t.penghuni_id JOIN kamar k ON k.id=t.kamar_id";

// ---------- AUTH ----------
#[derive(serde::Serialize, serde::Deserialize, Clone)]
pub struct Claims { pub sub: String, pub nama: String, pub exp: usize }

pub async fn guard(State(s): State<AppState>, mut req: Request, next: Next) -> Result<Response, ApiError> {
    let h = req.headers().get("authorization").and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
    let token = h.strip_prefix("Bearer ").ok_or_else(|| err(StatusCode::UNAUTHORIZED, "Token tidak ada"))?;
    let data = decode::<Claims>(token, &DecodingKey::from_secret(s.secret.as_bytes()), &Validation::default())
        .map_err(|_| err(StatusCode::UNAUTHORIZED, "Sesi berakhir, silakan login ulang"))?;
    req.extensions_mut().insert(data.claims);
    Ok(next.run(req).await)
}

#[derive(Deserialize)]
pub struct LoginBody { username: String, password: String }

pub async fn login(State(s): State<AppState>, Json(b): Json<LoginBody>) -> Result<Json<Value>, ApiError> {
    let u = query_as::<_, Pengguna>("SELECT id, username, nama, password_hash FROM pengguna WHERE username=?")
        .bind(&b.username).fetch_optional(&s.pool).await.map_err(dberr)?
        .ok_or_else(|| err(StatusCode::UNAUTHORIZED, "Username atau password salah"))?;
    if !bcrypt::verify(&b.password, &u.password_hash).unwrap_or(false) {
        return Err(err(StatusCode::UNAUTHORIZED, "Username atau password salah"));
    }
    let exp = (chrono::Utc::now().timestamp() + 86_400) as usize;
    let token = encode(&Header::default(), &Claims { sub: u.username, nama: u.nama.clone(), exp },
        &EncodingKey::from_secret(s.secret.as_bytes()))
        .map_err(|e| err(StatusCode::INTERNAL_SERVER_ERROR, &e.to_string()))?;
    Ok(Json(json!({ "token": token, "nama": u.nama })))
}

// ---------- ROUTES ----------
pub fn routes(state: AppState) -> Router<AppState> {
    Router::new()
        .route("/dashboard", get(dashboard))
        .route("/kamar", get(list_kamar).post(create_kamar))
        .route("/kamar/:id", put(update_kamar).delete(delete_kamar))
        .route("/kamar/rekomendasi", get(rekomendasi_harga))
        .route("/penghuni", get(list_penghuni).post(create_penghuni))
        .route("/penghuni/:id", put(update_penghuni).delete(delete_penghuni))
        .route("/penghuni/:id/keluar", post(keluar_penghuni))
        .route("/tagihan", get(list_tagihan))
        .route("/tagihan/generate", post(generate_tagihan))
        .route("/tagihan/:id/bayar", put(bayar_tagihan))
        .route("/tagihan/:id/batal", put(batal_tagihan))
        .route("/meteran", get(list_meteran).post(upsert_meteran))
        .route("/pengingat", get(pengingat))
        .route("/laporan", get(laporan))
        .route("/pengaturan", get(get_pengaturan).put(put_pengaturan))
        .route("/pilihan-tarif", get(pilihan_tarif))
        .layer(middleware::from_fn_with_state(state.clone(), guard))
        .with_state(state)
}

// ---------- DASHBOARD ----------
pub async fn dashboard(State(s): State<AppState>) -> Result<Json<Value>, ApiError> {
    let p = &s.pool;
    let periode = periode_now();
    let tdy = today();
    let nama_kos = setting(p, "nama_kos", "KosKita").await;

    let total_kamar: i64 = query_scalar("SELECT COUNT(*) FROM kamar").fetch_one(p).await.map_err(dberr)?;
    let perawatan: i64 = query_scalar("SELECT COUNT(*) FROM kamar WHERE status='perawatan'").fetch_one(p).await.map_err(dberr)?;
    let kapasitas: i64 = query_scalar("SELECT COALESCE(SUM(kapasitas),0) FROM kamar WHERE status='aktif'").fetch_one(p).await.map_err(dberr)?;
    let penghuni_aktif: i64 = query_scalar("SELECT COUNT(*) FROM penghuni WHERE aktif=1").fetch_one(p).await.map_err(dberr)?;
    let kamar_terisi: i64 = query_scalar("SELECT COUNT(DISTINCT kamar_id) FROM penghuni WHERE aktif=1").fetch_one(p).await.map_err(dberr)?;
    let pemasukan: i64 = query_scalar("SELECT COALESCE(SUM(total),0) FROM tagihan WHERE status='lunas' AND substr(dibayar_pada,1,7)=?").bind(&periode).fetch_one(p).await.map_err(dberr)?;
    let lunas_bulan_ini: i64 = query_scalar("SELECT COUNT(*) FROM tagihan WHERE status='lunas' AND substr(dibayar_pada,1,7)=?").bind(&periode).fetch_one(p).await.map_err(dberr)?;
    let piutang: i64 = query_scalar("SELECT COALESCE(SUM(total),0) FROM tagihan WHERE status='belum'").fetch_one(p).await.map_err(dberr)?;
    let belum: i64 = query_scalar("SELECT COUNT(*) FROM tagihan WHERE status='belum'").fetch_one(p).await.map_err(dberr)?;
    let terlambat: i64 = query_scalar("SELECT COUNT(*) FROM tagihan WHERE status='belum' AND jatuh_tempo < ?").bind(&tdy).fetch_one(p).await.map_err(dberr)?;

    let bln = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"];
    let mut grafik = Vec::new();
    for i in 0..6 {
        let per = shift_period(&periode, i - 5);
        let total: i64 = query_scalar("SELECT COALESCE(SUM(total),0) FROM tagihan WHERE status='lunas' AND substr(dibayar_pada,1,7)=?").bind(&per).fetch_one(p).await.map_err(dberr)?;
        let m: usize = per[5..7].parse().unwrap_or(1);
        grafik.push(json!({ "periode": per, "label": bln[m - 1], "total": total }));
    }

    let recent: Vec<Tagihan> = query_as(&format!("{TAGIHAN_JOIN} WHERE t.status='lunas' ORDER BY t.dibayar_pada DESC LIMIT 6"))
        .fetch_all(p).await.map_err(dberr)?;
    let ingatkan: Vec<Tagihan> = query_as(&format!("{TAGIHAN_JOIN} WHERE t.status='belum' AND t.jatuh_tempo <= date('now','+7 days') ORDER BY t.jatuh_tempo LIMIT 3"))
        .fetch_all(p).await.map_err(dberr)?;

    let okupansi = if kapasitas > 0 { penghuni_aktif * 100 / kapasitas } else { 0 };
    Ok(Json(json!({
        "nama_kos": nama_kos,
        "total_kamar": total_kamar,
        "kamar_terisi": kamar_terisi,
        "kamar_tersedia": total_kamar - kamar_terisi - perawatan,
        "perawatan": perawatan,
        "kapasitas": kapasitas,
        "penghuni_aktif": penghuni_aktif,
        "okupansi": okupansi,
        "pemasukan_bulan_ini": pemasukan,
        "lunas_bulan_ini": lunas_bulan_ini,
        "piutang": piutang,
        "tagihan_belum": belum,
        "tagihan_terlambat": terlambat,
        "grafik": grafik,
        "recent": recent,
        "pengingat": ingatkan,
        "today": tdy
    })))
}

// ---------- KAMAR ----------
#[derive(Deserialize)]
pub struct KamarInput {
    nomor: String,
    nama: Option<String>,
    lantai: Option<i64>,
    kapasitas: Option<i64>,
    harga_sewa: i64,
    fasilitas: Option<String>,
    status: Option<String>,
    catatan: Option<String>,
    golongan_listrik: Option<String>,  // <-- BARU
    zona_air: Option<String>,          // <-- BARU
}

pub async fn list_kamar(State(s): State<AppState>) -> Result<Json<Value>, ApiError> {
    let kamars = query_as::<_, Kamar>("SELECT * FROM kamar ORDER BY nomor").fetch_all(&s.pool).await.map_err(dberr)?;
    let ph: Vec<(i64, String)> = query_as("SELECT kamar_id, nama FROM penghuni WHERE aktif=1").fetch_all(&s.pool).await.map_err(dberr)?;
    let mut map: HashMap<i64, Vec<String>> = HashMap::new();
    for (k, n) in ph { map.entry(k).or_default().push(n); }
    let items: Vec<Value> = kamars.iter().map(|k| {
        let penghuni = map.get(&k.id).cloned().unwrap_or_default();
        let nph = penghuni.len() as i64;
        let okupansi = if k.status == "perawatan" { "perawatan" } else if nph >= k.kapasitas { "penuh" } else { "tersedia" };
        json!({
            "id": k.id, "nomor": k.nomor, "nama": k.nama, "lantai": k.lantai,
            "kapasitas": k.kapasitas, "harga_sewa": k.harga_sewa, "fasilitas": k.fasilitas,
            "status": k.status, "catatan": k.catatan,
            "penghuni": penghuni, "terisi": nph, "status_okupansi": okupansi,
            "golongan_listrik": k.golongan_listrik, "zona_air": k.zona_air,
        })
    }).collect();
    Ok(Json(json!({ "items": items })))
}

/// Rekomendasi harga otomatis berdasarkan pola nomor kamar.
/// Kategori: A1-A5=Standard (900rb-1jt), B1-B5=Deluxe (1.2jt-1.5jt), C1-C5=Premium (1.7jt+)
pub async fn rekomendasi_harga(Query(q): Query<HashMap<String, String>>) -> Json<Value> {
    let nomor = q.get("nomor").map(|s| s.as_str()).unwrap_or("").to_uppercase();
    let lantai: i64 = q.get("lantai").and_then(|s| s.parse().ok()).unwrap_or(1);
    let kapasitas: i64 = q.get("kapasitas").and_then(|s| s.parse().ok()).unwrap_or(1);
    let fasilitas = q.get("fasilitas").map(|s| s.as_str()).unwrap_or("");
    
    let prefix = nomor.chars().next().unwrap_or('A');
    let base = match prefix {
        'A' => 950_000, 'B' => 1_250_000, 'C' => 1_700_000,
        'D' | 'E' | 'F' => 1_500_000, _ => 1_000_000,
    };
    let mut harga = base;
    if lantai >= 2 { harga += 100_000; }
    if kapasitas > 1 { harga += 200_000 * (kapasitas - 1); }
    let fas_lower = fasilitas.to_lowercase();
    if fas_lower.contains("ac") { harga += 150_000; }
    if fas_lower.contains("km dalam") || fas_lower.contains("kamar mandi") { harga += 200_000; }
    if fas_lower.contains("balkon") { harga += 100_000; }
    
    let kategori = match prefix {
        'A' => "Standard", 'B' => "Deluxe", 'C' => "Premium",
        _ => "Reguler",
    };
    Json(json!({ "harga": harga, "kategori": kategori }))
}

pub async fn create_kamar(State(s): State<AppState>, Json(b): Json<KamarInput>) -> Result<Json<Value>, ApiError> {
    // DI DALAM create_kamar:
    let r = query("INSERT INTO kamar (nomor,nama,lantai,kapasitas,harga_sewa,fasilitas,status,catatan,golongan_listrik,zona_air) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .bind(&b.nomor).bind(b.nama.unwrap_or_default()).bind(b.lantai.unwrap_or(1))
        .bind(b.kapasitas.unwrap_or(1)).bind(b.harga_sewa).bind(b.fasilitas.unwrap_or_default())
        .bind(b.status.unwrap_or_else(|| "aktif".into())).bind(b.catatan.unwrap_or_default())
        .bind(b.golongan_listrik.unwrap_or_else(|| "R1-1300".into()))
        .bind(b.zona_air.unwrap_or_else(|| "komersial".into()))
        .execute(&s.pool).await;
    if let Err(e) = r {
        return Err(if e.to_string().contains("UNIQUE") { err(StatusCode::CONFLICT, "Nomor kamar sudah dipakai") } else { dberr(e) });
    }
    Ok(Json(json!({ "ok": true })))
}

pub async fn update_kamar(State(s): State<AppState>, Path(id): Path<i64>, Json(b): Json<KamarInput>) -> Result<Json<Value>, ApiError> {
    // DI DALAM update_kamar:
    let r = query("UPDATE kamar SET nomor=?, nama=?, lantai=?, kapasitas=?, harga_sewa=?, fasilitas=?, status=?, catatan=?, golongan_listrik=?, zona_air=? WHERE id=?")
        .bind(&b.nomor).bind(b.nama.unwrap_or_default()).bind(b.lantai.unwrap_or(1))
        .bind(b.kapasitas.unwrap_or(1)).bind(b.harga_sewa).bind(b.fasilitas.unwrap_or_default())
        .bind(b.status.unwrap_or_else(|| "aktif".into())).bind(b.catatan.unwrap_or_default())
        .bind(b.golongan_listrik.unwrap_or_else(|| "R1-1300".into()))
        .bind(b.zona_air.unwrap_or_else(|| "komersial".into()))
        .bind(id)
        .execute(&s.pool).await;
    if let Err(e) = r {
        return Err(if e.to_string().contains("UNIQUE") { err(StatusCode::CONFLICT, "Nomor kamar sudah dipakai") } else { dberr(e) });
    }
    Ok(Json(json!({ "ok": true })))
}

pub async fn delete_kamar(State(s): State<AppState>, Path(id): Path<i64>) -> Result<Json<Value>, ApiError> {
    let n: i64 = query_scalar("SELECT COUNT(*) FROM penghuni WHERE kamar_id=?")
        .bind(id).fetch_one(&s.pool).await.map_err(dberr)?;
    if n > 0 {
        return Err(err(StatusCode::CONFLICT, "Masih ada data penghuni di kamar ini"));
    }
    // 1) Riwayat pembayaran → 2) tagihan & meteran → 3) kamar
    query("DELETE FROM pembayaran WHERE tagihan_id IN (SELECT id FROM tagihan WHERE kamar_id=?)")
        .bind(id).execute(&s.pool).await.map_err(dberr)?;
    query("DELETE FROM meteran WHERE kamar_id=?")
        .bind(id).execute(&s.pool).await.map_err(dberr)?;
    query("DELETE FROM tagihan WHERE kamar_id=?")
        .bind(id).execute(&s.pool).await.map_err(dberr)?;
    query("DELETE FROM kamar WHERE id=?")
        .bind(id).execute(&s.pool).await.map_err(dberr)?;
    Ok(Json(json!({ "ok": true })))
}

// ---------- PENGHUNI ----------
#[derive(Deserialize)]
pub struct PenghuniQuery { #[serde(default)] aktif: Option<i64> }

pub async fn list_penghuni(State(s): State<AppState>, Query(q): Query<PenghuniQuery>) -> Result<Json<Value>, ApiError> {
    let base = "SELECT p.id, p.kamar_id, p.nama, p.telepon, p.pekerjaan, p.tanggal_masuk, p.tanggal_keluar, p.aktif, k.nomor kamar_nomor FROM penghuni p JOIN kamar k ON k.id=p.kamar_id";
    let rows: Vec<Penghuni> = match q.aktif {
        Some(a) => query_as::<_, Penghuni>(&format!("{base} WHERE p.aktif=? ORDER BY p.nama")).bind(a).fetch_all(&s.pool).await.map_err(dberr)?,
        None => query_as::<_, Penghuni>(&format!("{base} ORDER BY p.aktif DESC, p.nama")).fetch_all(&s.pool).await.map_err(dberr)?,
    };
    Ok(Json(json!({ "items": rows })))
}

#[derive(Deserialize)]
pub struct PenghuniInput {
    kamar_id: i64,
    nama: String,
    telepon: Option<String>,
    pekerjaan: Option<String>,
    tanggal_masuk: Option<String>,
}

async fn cek_kapasitas(pool: &SqlitePool, kamar_id: i64, kecuali_id: i64) -> Result<(), ApiError> {
    let kamar = query_as::<_, Kamar>("SELECT * FROM kamar WHERE id=?").bind(kamar_id)
        .fetch_optional(pool).await.map_err(dberr)?
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Kamar tidak ditemukan"))?;
    if kamar.status == "perawatan" { return Err(err(StatusCode::BAD_REQUEST, "Kamar sedang dalam perawatan")); }
    let terisi: i64 = query_scalar("SELECT COUNT(*) FROM penghuni WHERE kamar_id=? AND aktif=1 AND id != ?")
        .bind(kamar_id).bind(kecuali_id).fetch_one(pool).await.map_err(dberr)?;
    if terisi >= kamar.kapasitas { return Err(err(StatusCode::BAD_REQUEST, "Kamar sudah penuh")); }
    Ok(())
}

pub async fn create_penghuni(State(s): State<AppState>, Json(b): Json<PenghuniInput>) -> Result<Json<Value>, ApiError> {
    cek_kapasitas(&s.pool, b.kamar_id, -1).await?;
    query("INSERT INTO penghuni (kamar_id,nama,telepon,pekerjaan,tanggal_masuk,aktif) VALUES (?,?,?,?,?,1)")
        .bind(b.kamar_id).bind(&b.nama).bind(b.telepon.unwrap_or_default())
        .bind(b.pekerjaan.unwrap_or_default()).bind(b.tanggal_masuk.unwrap_or_else(today))
        .execute(&s.pool).await.map_err(dberr)?;
    Ok(Json(json!({ "ok": true })))
}

pub async fn update_penghuni(State(s): State<AppState>, Path(id): Path<i64>, Json(b): Json<PenghuniInput>) -> Result<Json<Value>, ApiError> {
    cek_kapasitas(&s.pool, b.kamar_id, id).await?;
    query("UPDATE penghuni SET kamar_id=?, nama=?, telepon=?, pekerjaan=?, tanggal_masuk=? WHERE id=?")
        .bind(b.kamar_id).bind(&b.nama).bind(b.telepon.unwrap_or_default())
        .bind(b.pekerjaan.unwrap_or_default()).bind(b.tanggal_masuk.unwrap_or_else(today)).bind(id)
        .execute(&s.pool).await.map_err(dberr)?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct KeluarBody { tanggal_keluar: Option<String> }

pub async fn keluar_penghuni(State(s): State<AppState>, Path(id): Path<i64>, Json(b): Json<KeluarBody>) -> Result<Json<Value>, ApiError> {
    query("UPDATE penghuni SET aktif=0, tanggal_keluar=? WHERE id=?")
        .bind(b.tanggal_keluar.unwrap_or_else(today)).bind(id)
        .execute(&s.pool).await.map_err(dberr)?;
    Ok(Json(json!({ "ok": true })))
}

pub async fn delete_penghuni(State(s): State<AppState>, Path(id): Path<i64>) -> Result<Json<Value>, ApiError> {
    // 1) Hapus riwayat pembayaran yang menempel pada tagihan penghuni ini
    query("DELETE FROM pembayaran WHERE tagihan_id IN (SELECT id FROM tagihan WHERE penghuni_id=?)")
        .bind(id).execute(&s.pool).await.map_err(dberr)?;
    // 2) Hapus tagihan
    query("DELETE FROM tagihan WHERE penghuni_id=?")
        .bind(id).execute(&s.pool).await.map_err(dberr)?;
    // 3) Hapus penghuni
    query("DELETE FROM penghuni WHERE id=?")
        .bind(id).execute(&s.pool).await.map_err(dberr)?;
    Ok(Json(json!({ "ok": true })))
}

// ---------- TAGIHAN ----------
#[derive(Deserialize)]
pub struct TagihanQuery { #[serde(default)] periode: Option<String> }

pub async fn list_tagihan(State(s): State<AppState>, Query(q): Query<TagihanQuery>) -> Result<Json<Value>, ApiError> {
    let rows: Vec<Tagihan> = match q.periode {
        Some(p) => query_as::<_, Tagihan>(&format!("{TAGIHAN_JOIN} WHERE t.periode=? ORDER BY k.nomor")).bind(&p).fetch_all(&s.pool).await.map_err(dberr)?,
        None => query_as::<_, Tagihan>(&format!("{TAGIHAN_JOIN} ORDER BY t.periode DESC, k.nomor")).fetch_all(&s.pool).await.map_err(dberr)?,
    };
    Ok(Json(json!({ "items": rows })))
}

/// Inti pembuatan tagihan otomatis: sewa diambil dari kamar,
/// listrik & air diambil dari meteran periode tersebut (jika sudah dicatat).
pub async fn generate_for_period(pool: &SqlitePool, periode: &str) -> Result<usize, ApiError> {
    let hari: i64 = setting(pool, "jatuh_tempo", "10").await.parse().unwrap_or(10);
    let jt = format!("{periode}-{hari:02}");
    let rows: Vec<(i64, i64, i64)> = query_as(
        "SELECT p.id, k.id, k.harga_sewa FROM penghuni p JOIN kamar k ON k.id=p.kamar_id WHERE p.aktif=1 AND (p.tanggal_keluar IS NULL OR substr(p.tanggal_keluar,1,7) >= ?)")
        .bind(periode).fetch_all(pool).await.map_err(dberr)?;
    let mut dibuat = 0usize;
    for (pid, kid, sewa) in rows {
        let listrik: i64 = query_scalar("SELECT COALESCE(total,0) FROM meteran WHERE kamar_id=? AND jenis='listrik' AND periode=?")
            .bind(kid).bind(periode).fetch_optional(pool).await.map_err(dberr)?.unwrap_or(0);
        let air: i64 = query_scalar("SELECT COALESCE(total,0) FROM meteran WHERE kamar_id=? AND jenis='air' AND periode=?")
            .bind(kid).bind(periode).fetch_optional(pool).await.map_err(dberr)?.unwrap_or(0);
        let total = sewa + listrik + air;
        let r = query("INSERT OR IGNORE INTO tagihan (penghuni_id,kamar_id,periode,biaya_sewa,biaya_listrik,biaya_air,total,jatuh_tempo,status) VALUES (?,?,?,?,?,?,?,?, 'belum')")
            .bind(pid).bind(kid).bind(periode).bind(sewa).bind(listrik).bind(air).bind(total).bind(&jt)
            .execute(pool).await.map_err(dberr)?;
        dibuat += r.rows_affected() as usize;
    }
    Ok(dibuat)
}

#[derive(Deserialize)]
pub struct GenBody { #[serde(default)] periode: Option<String> }

pub async fn generate_tagihan(State(s): State<AppState>, Json(b): Json<GenBody>) -> Result<Json<Value>, ApiError> {
    let p = b.periode.unwrap_or_else(periode_now);
    let n = generate_for_period(&s.pool, &p).await?;
    Ok(Json(json!({ "dibuat": n, "periode": p })))
}

#[derive(Deserialize)]
pub struct BayarBody { metode: Option<String>, jumlah: Option<i64> }

pub async fn bayar_tagihan(State(s): State<AppState>, Path(id): Path<i64>, Json(b): Json<BayarBody>) -> Result<Json<Value>, ApiError> {
    // Ambil total langsung sebagai scalar — JANGAN pakai struct Tagihan
    // (struct itu memuat field join: nama/telepon/kamar_nomor yang bukan kolom tabel)
    let total: i64 = query_scalar("SELECT total FROM tagihan WHERE id=?")
        .bind(id).fetch_optional(&s.pool).await.map_err(dberr)?
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Tagihan tidak ditemukan"))?;

    let jumlah = b.jumlah.filter(|j| *j > 0).unwrap_or(total).min(total);
    let dibayar: i64 = query_scalar("SELECT COALESCE(SUM(jumlah),0) FROM pembayaran WHERE tagihan_id=?")
        .bind(id).fetch_optional(&s.pool).await.map_err(dberr)?.unwrap_or(0);
    let total_dibayar = dibayar + jumlah;
    let status_baru = if total_dibayar >= total { "lunas" } else { "nyicil" };

    query("INSERT INTO pembayaran (tagihan_id,jumlah,metode,tanggal) VALUES (?,?,?,?)")
        .bind(id).bind(jumlah).bind(b.metode.as_deref().unwrap_or("Tunai")).bind(today())
        .execute(&s.pool).await.map_err(dberr)?;
    query("UPDATE tagihan SET status=?, dibayar_pada=?, metode=?, dibayar_sebagian=? WHERE id=?")
        .bind(status_baru).bind(today()).bind(b.metode.as_deref().unwrap_or("Tunai"))
        .bind(total_dibayar).bind(id)
        .execute(&s.pool).await.map_err(dberr)?;

    Ok(Json(json!({ "ok": true, "status": status_baru, "total_dibayar": total_dibayar, "sisa": total - total_dibayar })))
}

pub async fn batal_tagihan(State(s): State<AppState>, Path(id): Path<i64>) -> Result<Json<Value>, ApiError> {
    query("UPDATE tagihan SET status='belum', dibayar_pada=NULL, metode=NULL WHERE id=?")
        .bind(id).execute(&s.pool).await.map_err(dberr)?;
    Ok(Json(json!({ "ok": true })))
}

// ---------- METERAN LISTRIK & AIR ----------
#[derive(Deserialize)]
pub struct MeteranQuery { #[serde(default)] periode: Option<String> }

pub async fn list_meteran(State(s): State<AppState>, Query(q): Query<MeteranQuery>) -> Result<Json<Value>, ApiError> {
    let periode = q.periode.unwrap_or_else(periode_now);
    let kamars = query_as::<_, Kamar>("SELECT * FROM kamar WHERE status='aktif' ORDER BY nomor").fetch_all(&s.pool).await.map_err(dberr)?;
    let mts = query_as::<_, Meteran>("SELECT * FROM meteran WHERE periode=?").bind(&periode).fetch_all(&s.pool).await.map_err(dberr)?;
    let mut map: HashMap<(i64, String), Meteran> = HashMap::new();
    for m in mts { map.insert((m.kamar_id, m.jenis.clone()), m); }
    let ph: Vec<(i64, String)> = query_as("SELECT kamar_id, nama FROM penghuni WHERE aktif=1").fetch_all(&s.pool).await.map_err(dberr)?;
    let mut nm: HashMap<i64, Vec<String>> = HashMap::new();
    for (k, n) in ph { nm.entry(k).or_default().push(n); }

    let items: Vec<Value> = kamars.iter().map(|k| {
        let list = map.get(&(k.id, "listrik".to_string())).map(|m| json!({ "angka_awal": m.angka_awal, "angka_akhir": m.angka_akhir, "tarif": m.tarif, "pemakaian": m.angka_akhir - m.angka_awal, "total": m.total }));
        let air = map.get(&(k.id, "air".to_string())).map(|m| json!({ "angka_awal": m.angka_awal, "angka_akhir": m.angka_akhir, "tarif": m.tarif, "pemakaian": m.angka_akhir - m.angka_awal, "total": m.total }));
        json!({
            "kamar_id": k.id, "nomor": k.nomor, "nama": k.nama,
            "golongan_listrik": k.golongan_listrik, "zona_air": k.zona_air,
            "penghuni": nm.get(&k.id).cloned().unwrap_or_default(),
            "listrik": list, "air": air
        })
    }).collect();
    Ok(Json(json!({ "items": items, "periode": periode })))
}

#[derive(Deserialize)]
pub struct MeteranInput {
    kamar_id: i64,
    jenis: String,
    periode: String,
    angka_awal: Option<f64>,
    angka_akhir: f64,
    tarif: Option<f64>,
}

pub async fn upsert_meteran(State(s): State<AppState>, Json(b): Json<MeteranInput>) -> Result<Json<Value>, ApiError> {
    if b.jenis != "listrik" && b.jenis != "air" { 
        return Err(err(StatusCode::BAD_REQUEST, "Jenis meteran tidak valid")); 
    }
    
    // Ambil golongan PLN & zona PDAM dari kamar
    let kamar = query_as::<_, Kamar>("SELECT * FROM kamar WHERE id=?")
        .bind(b.kamar_id).fetch_optional(&s.pool).await.map_err(dberr)?
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Kamar tidak ditemukan"))?;
    
    let mut awal = b.angka_awal.filter(|a| *a >= 0.0).unwrap_or(-1.0);
    if awal < 0.0 {
        let prev = shift_period(&b.periode, -1);
        awal = query_scalar::<_, f64>("SELECT angka_akhir FROM meteran WHERE kamar_id=? AND jenis=? AND periode=?")
            .bind(b.kamar_id).bind(&b.jenis).bind(&prev)
            .fetch_optional(&s.pool).await.map_err(dberr)?.unwrap_or(0.0);
    }
    if b.angka_akhir < awal { 
        return Err(err(StatusCode::BAD_REQUEST, "Angka akhir tidak boleh lebih kecil dari angka awal")); 
    }
    
    // === PERHITUNGAN OTOMATIS PLN/PDAM ===
    let pemakaian = b.angka_akhir - awal;
    let total = if b.jenis == "listrik" {
        hitung_listrik_pln(&kamar.golongan_listrik, pemakaian)
    } else {
        hitung_air_pdam(&kamar.zona_air, pemakaian)
    };
    let tarif_efektif = if pemakaian > 0.0 { (total as f64 / pemakaian) } else { 0.0 };

    query("INSERT INTO meteran (kamar_id,jenis,periode,angka_awal,angka_akhir,tarif,total,dicatat_pada) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(kamar_id,jenis,periode) DO UPDATE SET angka_awal=excluded.angka_awal, angka_akhir=excluded.angka_akhir, tarif=excluded.tarif, total=excluded.total, dicatat_pada=excluded.dicatat_pada")
        .bind(b.kamar_id).bind(&b.jenis).bind(&b.periode).bind(awal).bind(b.angka_akhir)
        .bind(tarif_efektif).bind(total).bind(today())
        .execute(&s.pool).await.map_err(dberr)?;

    // Sinkronkan otomatis ke tagihan periode tersebut
    let col = if b.jenis == "listrik" { "biaya_listrik" } else { "biaya_air" };
    query(&format!("UPDATE tagihan SET {col}=? WHERE kamar_id=? AND periode=? AND status='belum'"))
        .bind(total).bind(b.kamar_id).bind(&b.periode).execute(&s.pool).await.map_err(dberr)?;
    query("UPDATE tagihan SET total = biaya_sewa + biaya_listrik + biaya_air WHERE kamar_id=? AND periode=? AND status='belum'")
        .bind(b.kamar_id).bind(&b.periode).execute(&s.pool).await.map_err(dberr)?;

    Ok(Json(json!({ "ok": true, "total": total, "pemakaian": pemakaian, "golongan": kamar.golongan_listrik, "zona": kamar.zona_air })))
}

fn setting_sync_fallback(def: &f64) -> f64 { *def }

// ---------- PENGINGAT ----------
pub async fn pengingat(State(s): State<AppState>) -> Result<Json<Value>, ApiError> {
    // Hanya tampilkan yang belum lunas (termasuk yang nyicil), jatuh tempo dalam 7 hari ATAU sudah lewat
    let rows: Vec<Tagihan> = query_as(&format!(
        "{TAGIHAN_JOIN} WHERE t.status IN ('belum','nyicil') \
         AND (t.jatuh_tempo <= date('now','+7 days') OR t.status='nyicil') \
         ORDER BY t.jatuh_tempo"))
        .fetch_all(&s.pool).await.map_err(dberr)?;
    let tdy = today();
    let nama_kos = setting(&s.pool, "nama_kos", "KosKita").await;
    let items: Vec<Value> = rows.into_iter().map(|t| {
        let kategori = if t.status == "nyicil" { "nyicil" }
            else if t.jatuh_tempo < tdy { "terlambat" } else { "segera" };
        let dibayar = t.dibayar_sebagian.unwrap_or(0);
        json!({
            "id": t.id, "penghuni_id": t.penghuni_id, "periode": t.periode, "total": t.total,
            "jatuh_tempo": t.jatuh_tempo, "kategori": kategori, "status": t.status,
            "dibayar": dibayar, "sisa": t.total - dibayar,
            "nama": t.nama, "telepon": t.telepon, "kamar_nomor": t.kamar_nomor
        })
    }).collect();
    Ok(Json(json!({ "items": items, "today": tdy, "nama_kos": nama_kos })))
}

// ---------- LAPORAN ----------
#[derive(Deserialize)]
pub struct LaporanQuery { #[serde(default)] tahun: Option<i32> }

pub async fn laporan(State(s): State<AppState>, Query(q): Query<LaporanQuery>) -> Result<Json<Value>, ApiError> {
    let tahun = q.tahun.unwrap_or_else(|| Local::now().year());
    let mut bulan = Vec::new();
    let mut t_total: i64 = 0; let t_sewa: i64; let mut s_sewa = 0; let mut s_lis = 0; let mut s_air = 0; let mut s_lunas = 0;
    for m in 1..=12 {
        let p = format!("{tahun}-{m:02}");
        let (sewa, lis, air, total, lunas): (i64, i64, i64, i64, i64) = query_as(
            "SELECT COALESCE(SUM(biaya_sewa),0), COALESCE(SUM(biaya_listrik),0), COALESCE(SUM(biaya_air),0), COALESCE(SUM(total),0), COUNT(*) FROM tagihan WHERE status='lunas' AND substr(dibayar_pada,1,7)=?")
            .bind(&p).fetch_one(&s.pool).await.map_err(dberr)?;
        let jumlah: i64 = query_scalar("SELECT COUNT(*) FROM tagihan WHERE periode=?").bind(&p).fetch_one(&s.pool).await.map_err(dberr)?;
        t_total += total; s_sewa += sewa; s_lis += lis; s_air += air; s_lunas += lunas;
        bulan.push(json!({ "periode": p, "label": format!("{m:02}"), "pemasukan": total, "sewa": sewa, "listrik": lis, "air": air, "lunas": lunas, "tagihan": jumlah }));
    }
    let tunggakan: i64 = query_scalar("SELECT COALESCE(SUM(total),0) FROM tagihan WHERE status='belum'").fetch_one(&s.pool).await.map_err(dberr)?;
    t_sewa = s_sewa;
    Ok(Json(json!({
        "tahun": tahun, "bulan": bulan,
        "total": { "pemasukan": t_total, "sewa": t_sewa, "listrik": s_lis, "air": s_air, "lunas": s_lunas },
        "tunggakan": tunggakan
    })))
}

// ---------- PENGATURAN ----------
pub async fn get_pengaturan(State(s): State<AppState>) -> Result<Json<Value>, ApiError> {
    let rows: Vec<(String, String)> = query_as("SELECT kunci, nilai FROM pengaturan").fetch_all(&s.pool).await.map_err(dberr)?;
    let mut map: HashMap<String, String> = rows.into_iter().collect();
    for (k, v) in [("nama_kos","KosKita"),("alamat",""),("tarif_listrik","1500"),("tarif_air","8000"),("jatuh_tempo","10")] {
        map.entry(k.into()).or_insert_with(|| v.into());
    }
    Ok(Json(json!(map)))
}

#[derive(Deserialize)]
pub struct PengaturanInput(HashMap<String, String>);

pub async fn put_pengaturan(State(s): State<AppState>, Json(b): Json<PengaturanInput>) -> Result<Json<Value>, ApiError> {
    for (k, v) in b.0 {
        if !["nama_kos","alamat","tarif_listrik","tarif_air","jatuh_tempo"].contains(&k.as_str()) { continue; }
        query("INSERT INTO pengaturan (kunci,nilai) VALUES (?,?) ON CONFLICT(kunci) DO UPDATE SET nilai=excluded.nilai")
            .bind(&k).bind(&v).execute(&s.pool).await.map_err(dberr)?;
    }
    Ok(Json(json!({ "ok": true })))
}

// ---------- TAGIHAN OTOMATIS (background job) ----------
pub async fn auto_loop(state: AppState) {
    loop {
        let periode = periode_now();
        match query_scalar::<_, i64>("SELECT COUNT(*) FROM tagihan WHERE periode=?")
            .bind(&periode).fetch_one(&state.pool).await
        {
            Ok(0) => {
                match generate_for_period(&state.pool, &periode).await {
                    Ok(n) if n > 0 => tracing::info!("Tagihan otomatis dibuat: {n} untuk periode {periode}"),
                    Err(e) => tracing::warn!("Gagal generate tagihan: {e:?}"),
                    _ => {}
                }
            }
            Err(e) => tracing::warn!("Cek tagihan gagal: {e}"),
            _ => {}
        }
        tokio::time::sleep(std::time::Duration::from_secs(3600)).await;
    }
}

pub async fn pilihan_tarif() -> Json<Value> {
    Json(json!({
        "listrik": GOLONGAN_LISTRIK.iter().map(|(k,v)| json!({"kode": k, "label": v})).collect::<Vec<_>>(),
        "air": ZONA_AIR.iter().map(|(k,v)| json!({"kode": k, "label": v})).collect::<Vec<_>>()
    }))
}