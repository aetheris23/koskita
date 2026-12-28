mod api;
mod db;
mod models;

use axum::routing::post;
use axum::Router;
use std::net::SocketAddr;
use tower_http::cors::CorsLayer;
use tower_http::services::ServeDir;

#[derive(Clone)]
pub struct AppState {
    pub pool: sqlx::SqlitePool,
    pub secret: String,
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt::init();

    let pool = db::init().await?;
    db::seed(&pool).await?;

    let state = AppState {
        pool: pool.clone(),
        secret: std::env::var("KOSIN_SECRET").unwrap_or_else(|_| "koskita-rahasia-2026".into()),
    };

    // Job tagihan bulanan otomatis (jalan tiap jam, tanpa cron eksternal)
    let s2 = state.clone();
    tokio::spawn(async move { api::auto_loop(s2).await });

    let app = Router::new()
        .route("/api/auth/login", post(api::login))
        .nest("/api", api::routes(state.clone()))
        .with_state(state)
        // Mode produksi: menyajikan hasil build React dari frontend/dist
        .fallback_service(ServeDir::new("../frontend/dist"))
        .layer(CorsLayer::permissive());

    let addr = SocketAddr::from(([0, 0, 0, 0], 8080));
    tracing::info!("🏠 KosKita API jalan di http://localhost:8080");
    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, app).await?;
    Ok(())
}