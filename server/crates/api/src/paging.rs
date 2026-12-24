//! Phân trang chung: đọc `page`, `pageSize` và dựng `{items, total, page, pageSize}`.
use axum::{
    Json,
    extract::{FromRequestParts, Query},
    http::request::Parts,
};
use lms_store::Paging;
use serde::Deserialize;
use serde_json::Value;

use crate::Problem;

const SIZES: [u32; 3] = [20, 50, 100];
const MAX_PAGE: u32 = 100_000;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Params {
    page: Option<String>,
    page_size: Option<String>,
}

#[derive(Clone, Copy)]
pub struct Page {
    number: u32,
    size: u32,
}

impl Page {
    pub fn window(self) -> Paging {
        Paging { limit: i64::from(self.size), offset: i64::from(self.number - 1) * i64::from(self.size) }
    }

    /// `listing` là `{items, total}` từ store.
    pub fn respond(self, mut listing: Value) -> Json<Value> {
        listing["page"] = self.number.into();
        listing["pageSize"] = self.size.into();
        Json(listing)
    }
}

impl<S: Send + Sync> FromRequestParts<S> for Page {
    type Rejection = Problem;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, Problem> {
        let Query(params) = Query::<Params>::from_request_parts(parts, state).await.map_err(|_| Problem::invalid())?;
        let read = |raw: Option<String>, default| raw.map_or(Some(default), |v| v.parse().ok());
        let number = read(params.page, 1)
            .filter(|n| (1..=MAX_PAGE).contains(n))
            .ok_or_else(|| Problem::invalid().with_field("page", "Số trang từ 1 đến 100000."))?;
        let size = read(params.page_size, SIZES[0])
            .filter(|n| SIZES.contains(n))
            .ok_or_else(|| Problem::invalid().with_field("pageSize", "Mỗi trang 20, 50 hoặc 100 dòng."))?;
        Ok(Self { number, size })
    }
}
