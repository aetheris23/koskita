use chrono::Datelike;
use sqlx::sqlite::{SqliteConnectOptions, SqlitePool, SqlitePoolOptions};
use sqlx::{query, query_as, query_scalar};
use std::str::FromStr;

const STMTS: &[&str] = &[
    "CREATE TABLE IF NOT EXISTS pengguna (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, nama TEXT NOT NULL, password_hash TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS pengaturan (kunci TEXT PRIMARY KEY, nilai TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS kamar (id INTEGER PRIMARY KEY AUTOINCREMENT, nomor TEXT UNIQUE NOT NULL, nama TEXT NOT NULL DEFAULT '', lantai INTEGER NOT NULL DEFAULT 1, kapasitas INTEGER NOT NULL DEFAULT 1, harga_sewa INTEGER NOT NULL DEFAULT 0, fasilitas TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'aktif', catatan TEXT NOT NULL DEFAULT '', golongan_listrik TEXT NOT NULL DEFAULT 'R1-1300', zona_air TEXT NOT NULL DEFAULT 'komersial')",
    "CREATE TABLE IF NOT EXISTS penghuni (id INTEGER PRIMARY KEY AUTOINCREMENT, kamar_id INTEGER NOT NULL REFERENCES kamar(id), nama TEXT NOT NULL, telepon TEXT NOT NULL DEFAULT '', pekerjaan TEXT NOT NULL DEFAULT '', tanggal_masuk TEXT NOT NULL, tanggal_keluar TEXT, aktif INTEGER NOT NULL DEFAULT 1)",
    "CREATE TABLE IF NOT EXISTS tagihan (id INTEGER PRIMARY KEY AUTOINCREMENT, penghuni_id INTEGER NOT NULL REFERENCES penghuni(id), kamar_id INTEGER NOT NULL, periode TEXT NOT NULL, biaya_sewa INTEGER NOT NULL DEFAULT 0, biaya_listrik INTEGER NOT NULL DEFAULT 0, biaya_air INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0, jatuh_tempo TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'belum', dibayar_pada TEXT, metode TEXT, UNIQUE(penghuni_id, periode))",
    "CREATE TABLE IF NOT EXISTS meteran (id INTEGER PRIMARY KEY AUTOINCREMENT, kamar_id INTEGER NOT NULL REFERENCES kamar(id), jenis TEXT NOT NULL, periode TEXT NOT NULL, angka_awal REAL NOT NULL DEFAULT 0, angka_akhir REAL NOT NULL DEFAULT 0, tarif REAL NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0, dicatat_pada TEXT NOT NULL, UNIQUE(kamar_id, jenis, periode))",
    "CREATE INDEX IF NOT EXISTS idx_tagihan_periode ON tagihan(periode)",
];

pub async fn init() -> anyhow::Result<SqlitePool> {
    let opts = SqliteConnectOptions::from_str("kos.db")?.create_if_missing(true);
    let pool = SqlitePoolOptions::new().max_connections(5).connect_with(opts).await?;
    let _ = query("PRAGMA journal_mode=WAL").execute(&pool).await;
    for s in STMTS {
        query(s).execute(&pool).await?;
    }
    migrate(&pool).await?;
    Ok(pool)
}

/// Migrasi idempotent: setiap ALTER TABLE dibungkus helper `add_column`
/// yang diam-diam mengabaikan error "duplicate column" / "already exists".
async fn add_column(pool: &SqlitePool, sql: &str, label: &str) {
    if let Err(e) = query(sql).execute(pool).await {
        let msg = e.to_string().to_lowercase();
        if msg.contains("duplicate column") || msg.contains("already exists") {
            // Sudah ada, tidak masalah
        } else {
            tracing::warn!("Migrasi '{label}' gagal: {e}");
        }
    } else {
        tracing::info!("Migrasi: {label}");
    }
}

async fn create_table_if_missing(pool: &SqlitePool, sql: &str, label: &str) {
    if let Err(e) = query(sql).execute(pool).await {
        tracing::warn!("Migrasi '{label}' gagal: {e}");
    } else {
        tracing::info!("Migrasi: {label}");
    }
}

async fn migrate(pool: &SqlitePool) -> anyhow::Result<()> {
    // Kamar: tambah kolom jika belum ada
    add_column(pool,
        "ALTER TABLE kamar ADD COLUMN golongan_listrik TEXT NOT NULL DEFAULT 'R1-1300'",
        "kamar.golongan_listrik").await;
    add_column(pool,
        "ALTER TABLE kamar ADD COLUMN zona_air TEXT NOT NULL DEFAULT 'komersial'",
        "kamar.zona_air").await;

    // Tagihan: kolom tambahan untuk fitur nyicil
    add_column(pool,
        "ALTER TABLE tagihan ADD COLUMN dibayar_sebagian INTEGER",
        "tagihan.dibayar_sebagian").await;

    // Tabel pembayaran (history cicilan)
    create_table_if_missing(pool,
        "CREATE TABLE IF NOT EXISTS pembayaran (id INTEGER PRIMARY KEY AUTOINCREMENT, tagihan_id INTEGER NOT NULL REFERENCES tagihan(id), jumlah INTEGER NOT NULL, metode TEXT NOT NULL DEFAULT 'Tunai', tanggal TEXT NOT NULL)",
        "tabel pembayaran").await;

    Ok(())
}

/// Seed hanya jalan sekali (saat database masih kosong).
pub async fn seed(pool: &SqlitePool) -> anyhow::Result<()> {
    let ada: i64 = query_scalar("SELECT COUNT(*) FROM pengguna").fetch_one(pool).await?;
    if ada > 0 {
        return Ok(());
    }
    tracing::info!("Database kosong — menyiapkan data contoh...");

    let hash = bcrypt::hash("kos123", bcrypt::DEFAULT_COST)?;
    query("INSERT INTO pengguna (username, nama, password_hash) VALUES ('pemilik', 'Pak Kosasih', ?)")
        .bind(&hash).execute(pool).await?;

    for (k, v) in [
        ("nama_kos", "KosKita Melati"),
        ("alamat", "Jl. Melati No. 12, Bandung"),
        ("tarif_listrik", "1500"),
        ("tarif_air", "8000"),
        ("jatuh_tempo", "10"),
    ] {
        query("INSERT INTO pengaturan (kunci, nilai) VALUES (?, ?)").bind(k).bind(v).execute(pool).await?;
    }

    let kamars: [(&str, &str, i64, i64, i64, &str, &str, &str, &str); 10] = [
        ("A1", "Anggrek", 1, 1, 950_000, "Kasur, Lemari, Kipas", "aktif", "R1-1300", "komersial"),
        ("A2", "Asoka", 1, 1, 1_100_000, "Kasur, Lemari, AC", "aktif", "R1-1300", "komersial"),
        ("A3", "Amarylis", 1, 2, 1_500_000, "AC, KM Dalam", "aktif", "R2-3500", "komersial"),
        ("A4", "Azalea", 1, 1, 900_000, "Kasur, Lemari, Kipas", "aktif", "R1-900", "rumah"),
        ("A5", "Anyelir", 1, 1, 1_000_000, "Kasur, Lemari, AC", "perawatan", "R1-1300", "komersial"),
        ("B1", "Bougenville", 2, 1, 1_200_000, "AC, KM Dalam", "aktif", "R1-1300", "komersial"),
        ("B2", "Belladonna", 2, 1, 1_150_000, "AC, Balkon", "aktif", "R1-1300", "komersial"),
        ("B3", "Cempaka", 2, 2, 1_600_000, "AC, KM Dalam, Balkon", "aktif", "R2-3500", "komersial"),
        ("B4", "Dahlia", 2, 1, 1_050_000, "AC", "aktif", "R1-1300", "komersial"),
        ("B5", "Edelweiss", 2, 1, 1_250_000, "AC, KM Dalam", "aktif", "R1-1300", "komersial"),
    ];
    for (nomor, nama, lantai, kap, harga, fas, status, gol_pln, zona_air) in kamars {
        query("INSERT INTO kamar (nomor,nama,lantai,kapasitas,harga_sewa,fasilitas,status,catatan,golongan_listrik,zona_air) VALUES (?,?,?,?,?,?,?,?,?,?)")
            .bind(nomor).bind(nama).bind(lantai).bind(kap).bind(harga).bind(fas).bind(status)
            .bind("").bind(gol_pln).bind(zona_air)
            .execute(pool).await?;
    }

    let now = chrono::Local::now().date_naive();
    let (y, m) = (now.year(), now.month());
    let cur = format!("{y}-{m:02}");
    let (py, pm) = if m == 1 { (y - 1, 12) } else { (y, m - 1) };
    let prev = format!("{py}-{pm:02}");
    let today = chrono::Local::now().format("%Y-%m-%d").to_string();

    let penghuni: [(i64, &str, &str, &str, &str, Option<&str>); 7] = [
        (1, "Rizky Pratama", "081211112201", "Karyawan Swasta", "2026-03-01", None),
        (2, "Siti Rahmawati", "081211112202", "Mahasiswa", "2026-05-15", None),
        (3, "Budi Santoso", "081211112203", "Wiraswasta", "2026-01-10", None),
        (6, "Dewi Lestari", "081211112204", "Perawat", "2026-07-01", None),
        (7, "Andi Wijaya", "081211112205", "Programmer", "2026-08-20", None),
        (9, "Maya Anggraini", "081211112206", "Guru", "2026-10-05", None),
        (4, "Fajar Hidayat", "081211112207", "Freelancer", "2026-02-01", Some("2026-11-20")),
    ];
    for (kid, nama, telp, kerja, masuk, keluar) in penghuni {
        let aktif = keluar.is_none();
        query("INSERT INTO penghuni (kamar_id,nama,telepon,pekerjaan,tanggal_masuk,tanggal_keluar,aktif) VALUES (?,?,?,?,?,?,?)")
            .bind(kid).bind(nama).bind(telp).bind(kerja).bind(masuk).bind(keluar).bind(aktif)
            .execute(pool).await?;
    }

    let listrik: [(i64, f64, f64, f64); 7] = [
        (1, 1240.0, 1372.0, 1495.0), (2, 860.0, 968.0, 1071.0), (3, 2105.0, 2272.0, 2405.0),
        (4, 540.0, 648.0, 757.0), (6, 1710.0, 1815.0, 1928.0), (7, 990.0, 1096.0, 1189.0),
        (9, 1300.0, 1408.0, 1501.0),
    ];
    for (kid, a0, a1, a2) in listrik {
        let t1 = ((a1 - a0) * 1444.0).round() as i64;
        let t2 = ((a2 - a1) * 1444.0).round() as i64;
        query("INSERT INTO meteran (kamar_id,jenis,periode,angka_awal,angka_akhir,tarif,total,dicatat_pada) VALUES (?,?,?,?,?,?,?,?)")
            .bind(kid).bind("listrik").bind(&prev).bind(a0).bind(a1).bind(1444.0).bind(t1).bind(format!("{prev}-27")).execute(pool).await?;
        query("INSERT INTO meteran (kamar_id,jenis,periode,angka_awal,angka_akhir,tarif,total,dicatat_pada) VALUES (?,?,?,?,?,?,?,?)")
            .bind(kid).bind("listrik").bind(&cur).bind(a1).bind(a2).bind(1444.0).bind(t2).bind(&today).execute(pool).await?;
    }
    let air: [(i64, f64, f64, f64); 7] = [
        (1, 112.0, 119.0, 126.0), (2, 85.0, 91.0, 97.0), (3, 240.0, 252.0, 263.0),
        (4, 66.0, 72.0, 78.0), (6, 154.0, 161.0, 168.0), (7, 98.0, 104.0, 110.0),
        (9, 120.0, 127.0, 133.0),
    ];
    for (kid, a0, a1, a2) in air {
        let t1 = ((a1 - a0) * 12500.0).round() as i64;
        let t2 = ((a2 - a1) * 12500.0).round() as i64;
        query("INSERT INTO meteran (kamar_id,jenis,periode,angka_awal,angka_akhir,tarif,total,dicatat_pada) VALUES (?,?,?,?,?,?,?,?)")
            .bind(kid).bind("air").bind(&prev).bind(a0).bind(a1).bind(12500.0).bind(t1).bind(format!("{prev}-27")).execute(pool).await?;
        query("INSERT INTO meteran (kamar_id,jenis,periode,angka_awal,angka_akhir,tarif,total,dicatat_pada) VALUES (?,?,?,?,?,?,?,?)")
            .bind(kid).bind("air").bind(&cur).bind(a1).bind(a2).bind(12500.0).bind(t2).bind(&today).execute(pool).await?;
    }

    crate::api::generate_for_period(pool, &prev).await.map_err(|_| anyhow::anyhow!("seed tagihan gagal"))?;
    crate::api::generate_for_period(pool, &cur).await.map_err(|_| anyhow::anyhow!("seed tagihan gagal"))?;

    query("UPDATE tagihan SET status='lunas', dibayar_pada=?, metode='Transfer' WHERE periode=? AND penghuni_id != 3")
        .bind(format!("{prev}-05")).bind(&prev).execute(pool).await?;
    query("UPDATE tagihan SET status='lunas', dibayar_pada=?, metode='QRIS' WHERE periode=? AND penghuni_id IN (1,2,6)")
        .bind(&today).bind(&cur).execute(pool).await?;

    tracing::info!("Data contoh siap. Login: pemilik / kos123");
    Ok(())
}