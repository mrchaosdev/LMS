use std::{env, error::Error, net::SocketAddr, path::PathBuf, sync::Arc, time::Duration};

use lms_api::{AppConfig, AppState};
use sqlx::postgres::PgPoolOptions;
use tokio::net::TcpListener;

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    tracing_subscriber::fmt::init();
    let url = required("DATABASE_URL")?;
    let config = AppConfig {
        app_origin: required("LMS_APP_ORIGIN")?,
        content_origin: required("LMS_CONTENT_ORIGIN")?,
        link_key: parse_key(&required("LMS_LINK_KEY")?).ok_or("LMS_LINK_KEY phải là 64 ký tự hex")?,
        storage_dir: PathBuf::from(required("LMS_STORAGE_DIR")?),
        player_dir: PathBuf::from(required("LMS_PLAYER_DIR")?),
        secret_key: parse_key(&required("LMS_SECRET_KEY")?).ok_or("LMS_SECRET_KEY phải là 64 ký tự hex")?,
        mail_dir: PathBuf::from(required("LMS_MAIL_DIR")?),
        trust_proxy: env::var("LMS_TRUST_PROXY").is_ok_and(|v| v == "1"),
        require_mfa: env::var("LMS_REQUIRE_MFA").is_ok_and(|v| v == "1"),
    };
    if config.app_origin == config.content_origin {
        return Err("LMS_CONTENT_ORIGIN phải khác LMS_APP_ORIGIN".into());
    }
    let addr = env::var("LMS_LISTEN").unwrap_or_else(|_| "127.0.0.1:8080".into());
    let content_addr = env::var("LMS_CONTENT_LISTEN").unwrap_or_else(|_| "127.0.0.1:8081".into());
    let pool = PgPoolOptions::new()
        .max_connections(env::var("LMS_DB_CONNECTIONS").ok().and_then(|v| v.parse().ok()).unwrap_or(20))
        .acquire_timeout(Duration::from_secs(5))
        .connect(&url)
        .await?;
    let state = AppState { pool, config: Arc::new(config) };
    let listener = TcpListener::bind(&addr).await?;
    let content = TcpListener::bind(&content_addr).await?;
    lms_api::spawn_background(state.clone());
    let content_app = lms_api::content_router(state.clone());
    tokio::spawn(async move {
        if let Err(e) = axum::serve(content, content_app).await {
            tracing::error!(error = %e, "máy chủ nội dung dừng");
        }
    });
    tracing::info!(%addr, "đã sẵn sàng");
    let app = lms_api::router(state).into_make_service_with_connect_info::<SocketAddr>();
    axum::serve(listener, app)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}

fn required(name: &str) -> Result<String, String> {
    env::var(name).ok().filter(|v| !v.is_empty()).ok_or_else(|| format!("thiếu biến môi trường {name}"))
}

fn parse_key(hex: &str) -> Option<[u8; 32]> {
    if hex.len() != 64 || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let mut key = [0; 32];
    for (i, byte) in key.iter_mut().enumerate() {
        *byte = u8::from_str_radix(&hex[i * 2..i * 2 + 2], 16).ok()?;
    }
    Some(key)
}
