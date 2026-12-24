//! Ngẫu nhiên, băm mật khẩu Argon2id và mã hóa khóa TOTP.
use std::time::Duration;

use aes_gcm::{
    Aes256Gcm, KeyInit,
    aead::{Aead, Payload},
};
use argon2::{
    Argon2,
    password_hash::{PasswordHasher, PasswordVerifier},
};
use tokio::sync::Semaphore;
use uuid::Uuid;

use crate::Problem;

/// Mỗi lượt Argon2 tốn 19 MiB và một lõi; quá số này thì xếp hàng.
static HASHING: Semaphore = Semaphore::const_new(4);
const NONCE: usize = 12;

pub fn random<const N: usize>() -> Result<[u8; N], Problem> {
    let mut bytes = [0; N];
    getrandom::fill(&mut bytes).map_err(Problem::internal)?;
    Ok(bytes)
}

/// Token 32 byte dạng hex.
pub fn new_token() -> Result<String, Problem> {
    Ok(hex(&random::<32>()?))
}

pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

async fn hashing<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> Result<T, Problem> {
    let permit = tokio::time::timeout(Duration::from_secs(30), HASHING.acquire())
        .await
        .map_err(|_| Problem::unavailable())?
        .map_err(Problem::internal)?;
    // Giấy phép đi theo luồng chặn, kể cả khi request bị hủy.
    tokio::task::spawn_blocking(move || {
        let _permit = permit;
        work()
    })
    .await
    .map_err(Problem::internal)
}

/// Argon2id mặc định của thư viện: m = 19 MiB, t = 2, p = 1 (mức tối thiểu OWASP khuyến nghị).
pub async fn hash_password(password: String) -> Result<String, Problem> {
    hashing(move || Argon2::default().hash_password(password.as_bytes()).map(|h| h.to_string()))
        .await?
        .map_err(Problem::internal)
}

/// Không có băm (email lạ, chưa đặt mật khẩu) vẫn băm một lần để thời gian như nhau.
pub async fn verify_password(password: String, hash: Option<String>) -> Result<bool, Problem> {
    hashing(move || match hash {
        Some(hash) => Argon2::default().verify_password(password.as_bytes(), hash.as_str()).is_ok(),
        None => {
            let _ = std::hint::black_box(Argon2::default().hash_password(password.as_bytes()));
            false
        }
    })
    .await
}

/// `nonce || bản mã`. Gắn với người dùng nên chép sang dòng khác không giải được.
pub fn seal(key: &[u8; 32], user_id: Uuid, plain: &[u8]) -> Result<Vec<u8>, Problem> {
    let nonce = random::<NONCE>()?;
    let cipher = Aes256Gcm::new(&(*key).into());
    let sealed = cipher
        .encrypt(&nonce.into(), Payload { msg: plain, aad: user_id.as_bytes() })
        .map_err(Problem::internal)?;
    Ok([&nonce[..], &sealed].concat())
}

pub fn open(key: &[u8; 32], user_id: Uuid, stored: &[u8]) -> Result<Vec<u8>, Problem> {
    let broken = || Problem::internal("không giải mã được khóa xác thực hai lớp");
    let (nonce, sealed) = stored.split_first_chunk::<NONCE>().ok_or_else(broken)?;
    Aes256Gcm::new(&(*key).into())
        .decrypt(&(*nonce).into(), Payload { msg: sealed, aad: user_id.as_bytes() })
        .map_err(|_| broken())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sealed_secret_is_bound_to_its_user() {
        let (key, user) = ([3; 32], Uuid::new_v4());
        let sealed = seal(&key, user, b"secret").expect("mã hóa");
        assert_eq!(open(&key, user, &sealed).expect("giải mã"), b"secret");
        assert!(open(&key, Uuid::new_v4(), &sealed).is_err());
    }
}
