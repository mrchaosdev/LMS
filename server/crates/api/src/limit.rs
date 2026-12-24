//! Giới hạn tần suất dùng chung. Gọi `take` trước khi làm; `refund` khi lần thử đúng.
use std::{convert::Infallible, net::{IpAddr, Ipv4Addr, SocketAddr}};

use axum::{extract::{ConnectInfo, FromRequestParts}, http::request::Parts};
use lms_store::{PgPool, rate};

use crate::{AppState, Problem};

#[derive(Clone, Copy)]
pub struct Rule {
    pub purpose: &'static str,
    /// Số lượt được phép trong một cửa sổ.
    pub max: i32,
    pub window_seconds: i32,
}

impl Rule {
    pub const fn per_minute(purpose: &'static str, max: i32) -> Self {
        Self { purpose, max, window_seconds: 60 }
    }
    pub const fn per_15_minutes(purpose: &'static str, max: i32) -> Self {
        Self { purpose, max, window_seconds: 15 * 60 }
    }
    pub const fn per_hour(purpose: &'static str, max: i32) -> Self {
        Self { purpose, max, window_seconds: 60 * 60 }
    }
}

/// Giữ một lượt; quá giới hạn trả 429.
pub async fn take(pool: &PgPool, rule: Rule, subject: &str) -> Result<(), Problem> {
    let hits = rate::hit(pool, rule.purpose, subject, rule.window_seconds).await?;
    if hits > rule.max {
        return Err(match rule.window_seconds {
            ..=60 => Problem::rate_limited_briefly(),
            3600.. => Problem::rate_limited_for_an_hour(),
            _ => Problem::rate_limited(),
        });
    }
    Ok(())
}

pub async fn refund(pool: &PgPool, rule: Rule, subject: &str) -> Result<(), Problem> {
    Ok(rate::refund(pool, rule.purpose, subject).await?)
}

/// Địa chỉ người gọi. Chỉ tin `X-Forwarded-For` (phần tử cuối, do proxy của mình thêm) khi được bật.
pub struct ClientIp(pub IpAddr);

impl ClientIp {
    pub fn key(&self) -> String {
        self.0.to_string()
    }
}

impl FromRequestParts<AppState> for ClientIp {
    type Rejection = Infallible;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Infallible> {
        let forwarded = state
            .config
            .trust_proxy
            .then(|| parts.headers.get_all("x-forwarded-for").iter().next_back())
            .flatten()
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.rsplit(',').next())
            .and_then(|v| v.trim().parse().ok());
        let peer = parts.extensions.get::<ConnectInfo<SocketAddr>>().map(|c| c.0.ip());
        Ok(Self(forwarded.or(peer).unwrap_or(IpAddr::V4(Ipv4Addr::LOCALHOST))))
    }
}
