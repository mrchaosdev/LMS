//! Dùng chung cho test HTTP: database tạm cho mỗi test, người dùng, lớp và cách gửi request.
//! Cần PostgreSQL và các biến PG*; tài khoản phải có quyền tạo database.
#![allow(dead_code)]

use std::{path::PathBuf, sync::Arc};

use axum::{Router, body::Body, http::{HeaderMap, Method, Request, StatusCode, header}};
use http_body_util::BodyExt;
use lms_api::{AppConfig, AppState};
use serde_json::Value;
use sha2::{Digest, Sha256};
use sqlx::{AssertSqlSafe, Connection, PgConnection, PgPool, postgres::{PgConnectOptions, PgPoolOptions}};
use tower::ServiceExt;
use uuid::Uuid;

pub mod business;
pub mod catalog;
pub mod classroom;
pub mod coursework;
pub mod files;

pub const ORIGIN: &str = "https://app.test";

pub struct TestApp {
    pub pool: PgPool,
    pub state: AppState,
    router: Router,
    _database: TempDatabase,
}

pub struct TestUser {
    pub id: Uuid,
    pub cookie: String,
}

pub struct TestClass {
    pub course_id: Uuid,
    pub version_id: Uuid,
    pub class_id: Uuid,
}

/// Xóa database và thư mục tạm khi test kết thúc, kể cả khi test hỏng.
struct TempDatabase {
    name: String,
    dir: PathBuf,
}

impl Drop for TempDatabase {
    fn drop(&mut self) {
        let name = self.name.clone();
        let cleanup = std::thread::spawn(move || {
            let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build();
            let Ok(runtime) = runtime else { return };
            runtime.block_on(async {
                let sql = AssertSqlSafe(format!("drop database if exists {name} with (force)"));
                let done = async { sqlx::raw_sql(sql).execute(&mut admin().await?).await };
                if let Err(e) = done.await {
                    eprintln!("không xóa được database tạm {name}: {e}");
                }
            });
        });
        let _ = cleanup.join();
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

async fn admin() -> Result<PgConnection, sqlx::Error> {
    PgConnection::connect_with(&PgConnectOptions::new().database("postgres")).await
}

impl TestApp {
    pub async fn new() -> Self {
        Self::with_mfa(true).await
    }

    /// `required` là cấu hình bắt mã 6 số khi đăng nhập.
    pub async fn with_mfa(required: bool) -> Self {
        let name = format!("lms_test_{}", Uuid::new_v4().simple());
        let mut admin = admin().await.expect("kết nối PostgreSQL bằng biến PG*");
        sqlx::raw_sql(AssertSqlSafe(format!("create database {name}")))
            .execute(&mut admin)
            .await
            .expect("tạo database tạm");
        let database = TempDatabase { dir: std::env::temp_dir().join(&name), name };
        let pool = PgPoolOptions::new()
            .max_connections(8)
            .connect_with(PgConnectOptions::new().database(&database.name))
            .await
            .expect("kết nối database tạm");
        migrate(&pool).await;
        let config = AppConfig {
            app_origin: ORIGIN.into(),
            content_origin: "https://content.test".into(),
            link_key: [7; 32],
            storage_dir: database.dir.join("storage"),
            player_dir: database.dir.join("player"),
            secret_key: [9; 32],
            mail_dir: database.dir.join("mail"),
            trust_proxy: false,
            require_mfa: required,
        };
        std::fs::create_dir_all(&config.storage_dir).expect("thư mục lưu tạm");
        std::fs::create_dir_all(&config.player_dir).expect("thư mục trình chạy tạm");
        let state = AppState { pool: pool.clone(), config: Arc::new(config) };
        let router = lms_api::router(state.clone());
        Self { pool, state, router, _database: database }
    }

    /// Người dùng mới kèm một phiên còn hạn.
    pub async fn user(&self) -> TestUser {
        let tag = Uuid::new_v4().simple().to_string();
        let id: Uuid = sqlx::query_scalar("insert into users (email, full_name) values ($1, 'Người thử') returning id")
            .bind(format!("{tag}@example.test"))
            .fetch_one(&self.pool)
            .await
            .expect("tạo người dùng");
        let token = format!("test-{tag}");
        sqlx::query("insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '1 hour')")
            .bind(&Sha256::digest(token.as_bytes())[..])
            .bind(id)
            .execute(&self.pool)
            .await
            .expect("tạo phiên");
        TestUser { id, cookie: format!("__Host-lms={token}") }
    }

    /// Khóa học, phiên bản đã xuất bản và một lớp.
    pub async fn class(&self) -> TestClass {
        let (course_id, version_id) = self.draft_course().await;
        self.publish_class(course_id, version_id).await
    }

    /// Khóa học và bản nháp số 1. Bài, đề và điều kiện phải thêm trước `publish_class`.
    pub async fn draft_course(&self) -> (Uuid, Uuid) {
        let tag = Uuid::new_v4().simple().to_string();
        let course_id: Uuid = sqlx::query_scalar("insert into courses (code, title) values ($1, 'Khóa thử') returning id")
            .bind(&tag)
            .fetch_one(&self.pool)
            .await
            .expect("tạo khóa học");
        let version_id: Uuid =
            sqlx::query_scalar("insert into course_versions (course_id, number) values ($1, 1) returning id")
                .bind(course_id)
                .fetch_one(&self.pool)
                .await
                .expect("tạo phiên bản");
        (course_id, version_id)
    }

    /// Xuất bản bản nháp và mở một lớp.
    pub async fn publish_class(&self, course_id: Uuid, version_id: Uuid) -> TestClass {
        sqlx::query("update course_versions set status = 'published', published_at = now() where id = $1")
            .bind(version_id)
            .execute(&self.pool)
            .await
            .expect("xuất bản");
        let class_id: Uuid = sqlx::query_scalar(
            "insert into classes (version_id, code, title, capacity, starts_on, ends_on)
             values ($1, $2, 'Lớp thử', 100, current_date, current_date + 30) returning id",
        )
        .bind(version_id)
        .bind(Uuid::new_v4().simple().to_string())
        .fetch_one(&self.pool)
        .await
        .expect("tạo lớp");
        TestClass { course_id, version_id, class_id }
    }

    pub async fn enroll_in(&self, class_id: Uuid, user_id: Uuid) -> Uuid {
        sqlx::query_scalar("insert into enrollments (class_id, user_id) values ($1, $2) returning id")
            .bind(class_id)
            .bind(user_id)
            .fetch_one(&self.pool)
            .await
            .expect("ghi danh")
    }

    pub async fn enroll(&self, class: &TestClass, user: &TestUser) -> Uuid {
        sqlx::query_scalar("insert into enrollments (class_id, user_id) values ($1, $2) returning id")
            .bind(class.class_id)
            .bind(user.id)
            .fetch_one(&self.pool)
            .await
            .expect("ghi danh")
    }

    /// Gửi một request qua router. Thân không phải JSON thì trả `Value::Null`.
    pub async fn send(
        &self,
        method: Method,
        path: &str,
        cookie: Option<&str>,
        origin: Option<&str>,
        body: Option<Value>,
    ) -> (StatusCode, Value) {
        let (status, _, value) = self.send_raw(method, path, cookie, origin, body).await;
        (status, value)
    }

    /// Như `send`, trả thêm header để đọc `Set-Cookie`.
    pub async fn send_raw(
        &self,
        method: Method,
        path: &str,
        cookie: Option<&str>,
        origin: Option<&str>,
        body: Option<Value>,
    ) -> (StatusCode, HeaderMap, Value) {
        let request = Request::builder().method(method).uri(path);
        self.dispatch(request, cookie, origin, body).await
    }

    /// Gửi đăng ký giữ chỗ như khách: không phiên, kèm `Idempotency-Key`.
    pub async fn register(&self, key: Uuid, body: Value) -> (StatusCode, Value) {
        let request = Request::builder()
            .method(Method::POST)
            .uri("/api/catalog/registrations")
            .header("idempotency-key", key.to_string());
        let (status, _, value) = self.dispatch(request, None, Some(ORIGIN), Some(body)).await;
        (status, value)
    }

    /// Như `post`, kèm `Idempotency-Key`.
    pub async fn post_keyed(&self, user: &TestUser, path: &str, key: Uuid, body: Value) -> (StatusCode, Value) {
        let request = Request::builder().method(Method::POST).uri(path).header("idempotency-key", key.to_string());
        let (status, _, value) = self.dispatch(request, Some(&user.cookie), Some(ORIGIN), Some(body)).await;
        (status, value)
    }

    async fn dispatch(
        &self,
        mut request: axum::http::request::Builder,
        cookie: Option<&str>,
        origin: Option<&str>,
        body: Option<Value>,
    ) -> (StatusCode, HeaderMap, Value) {
        if let Some(cookie) = cookie {
            request = request.header(header::COOKIE, cookie);
        }
        if let Some(origin) = origin {
            request = request.header(header::ORIGIN, origin);
        }
        let body = match body {
            Some(json) => {
                request = request.header(header::CONTENT_TYPE, "application/json");
                Body::from(json.to_string())
            }
            None => Body::empty(),
        };
        let response = self.router.clone().oneshot(request.body(body).expect("request")).await.expect("router");
        let status = response.status();
        let headers = response.headers().clone();
        let bytes = response.into_body().collect().await.expect("thân phản hồi").to_bytes();
        (status, headers, serde_json::from_slice(&bytes).unwrap_or(Value::Null))
    }

    pub async fn get(&self, user: &TestUser, path: &str) -> (StatusCode, Value) {
        self.send(Method::GET, path, Some(&user.cookie), None, None).await
    }

    pub async fn post(&self, user: &TestUser, path: &str, body: Option<Value>) -> (StatusCode, Value) {
        self.send(Method::POST, path, Some(&user.cookie), Some(ORIGIN), body).await
    }

    pub async fn put(&self, user: &TestUser, path: &str, body: Value) -> (StatusCode, Value) {
        self.send(Method::PUT, path, Some(&user.cookie), Some(ORIGIN), Some(body)).await
    }
}

async fn migrate(pool: &PgPool) {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../migrations");
    let mut files: Vec<PathBuf> = std::fs::read_dir(dir)
        .expect("thư mục migrations")
        .map(|entry| entry.expect("migration").path())
        .filter(|path| path.extension().is_some_and(|e| e == "sql"))
        .collect();
    files.sort();
    for file in files {
        let sql = std::fs::read_to_string(&file).expect("đọc migration");
        sqlx::raw_sql(AssertSqlSafe(sql)).execute(pool).await.expect("chạy migration");
    }
}
