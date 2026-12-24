//! Chuẩn hóa và kiểm đường dẫn trong gói.

use crate::Rejection;
use percent_encoding::percent_decode_str;

const MAX_PATH_BYTES: usize = 1024;
const MAX_SEGMENT_BYTES: usize = 255;

/// Kiểm tên một mục zip (đã bỏ `/` cuối của thư mục).
pub(crate) fn check_entry_name(name: &str) -> Result<(), Rejection> {
    if name.chars().any(char::is_control) || name.contains('\\') {
        return Err(Rejection::UnsafeName);
    }
    let drive = matches!(name.as_bytes(), [d, b':', ..] if d.is_ascii_alphabetic());
    if name.starts_with('/') || drive {
        return Err(Rejection::AbsolutePath);
    }
    if name.split('/').any(|s| s == "..") {
        return Err(Rejection::PathTraversal);
    }
    // Dấu chấm hoặc khoảng trắng cuối đoạn bị Windows cắt bỏ, dễ thành tên trùng.
    let bad = |s: &str| {
        s.is_empty() || s.ends_with('.') || s.ends_with(' ') || s.len() > MAX_SEGMENT_BYTES
    };
    if name.len() > MAX_PATH_BYTES || name.contains(':') || name.split('/').any(bad) {
        return Err(Rejection::UnsafeName);
    }
    Ok(())
}

/// Tách `href` của manifest thành đường dẫn đã giải mã và phần `?...#...`.
pub(crate) fn resolve_href(href: &str) -> Result<(String, String), Rejection> {
    let cut = href.find(['?', '#']).unwrap_or(href.len());
    let (raw, suffix) = href.split_at(cut);
    let decoded = percent_decode_str(raw)
        .decode_utf8()
        .map_err(|_| Rejection::NoLaunchPage)?;
    let mut segments: Vec<&str> = Vec::new();
    for (i, segment) in decoded.split('/').enumerate() {
        match segment {
            "." => {}
            "" if i == 0 => return Err(Rejection::NoLaunchPage),
            s => segments.push(s),
        }
    }
    let path = segments.join("/");
    check_entry_name(&path).map_err(|_| Rejection::NoLaunchPage)?;
    if suffix.chars().any(char::is_control) {
        return Err(Rejection::NoLaunchPage);
    }
    Ok((path, suffix.to_owned()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_and_normalizes_href() {
        let (path, suffix) = resolve_href("./a/b%20c.html?x=1#y").unwrap();
        assert_eq!(path, "a/b c.html");
        assert_eq!(suffix, "?x=1#y");
    }

    #[test]
    fn rejects_escaping_href() {
        for href in [
            "%2e%2e/x.html",
            "/x.html",
            "http://a/x.html",
            "a%5Cb.html",
            "",
        ] {
            assert_eq!(resolve_href(href), Err(Rejection::NoLaunchPage), "{href}");
        }
    }
}
