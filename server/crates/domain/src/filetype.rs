//! Nhận loại tệp tải lên bằng chữ ký ở đầu tệp. Không tin tên hay `Content-Type`.

/// (mime, phần mở rộng do máy chủ đặt).
pub type Kind = (&'static str, &'static str);

pub const PDF: Kind = ("application/pdf", "pdf");
pub const DOCX: Kind = ("application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx");
pub const XLSX: Kind = ("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx");
pub const PPTX: Kind = ("application/vnd.openxmlformats-officedocument.presentationml.presentation", "pptx");
pub const VTT: Kind = ("text/vtt; charset=utf-8", "vtt");
const PNG: Kind = ("image/png", "png");
const JPEG: Kind = ("image/jpeg", "jpg");
const GIF: Kind = ("image/gif", "gif");
const WEBP: Kind = ("image/webp", "webp");
const MP4: Kind = ("video/mp4", "mp4");
const WEBM: Kind = ("video/webm", "webm");
/// Nhãn chính của hộp `ftyp`. HEIC, AVIF cũng dùng hộp này nên phải kể tên.
const MP4_BRANDS: &[&[u8]] = &[b"isom", b"iso2", b"iso4", b"iso5", b"iso6", b"mp41", b"mp42", b"avc1", b"M4V ", b"dash", b"mmp4", b"MSNV"];

pub fn mime_extension(mime: &str) -> Option<&'static str> {
    [PDF, DOCX, XLSX, PPTX, VTT, PNG, JPEG, GIF, WEBP, MP4, WEBM].iter().find(|k| k.0 == mime).map(|k| k.1)
}

pub fn image(head: &[u8]) -> Option<Kind> {
    if head.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some(PNG)
    } else if head.starts_with(b"\xff\xd8\xff") {
        Some(JPEG)
    } else if head.starts_with(b"GIF87a") || head.starts_with(b"GIF89a") {
        Some(GIF)
    } else {
        (head.starts_with(b"RIFF") && head.get(8..12) == Some(b"WEBP")).then_some(WEBP)
    }
}

pub fn video(head: &[u8]) -> Option<Kind> {
    if head.get(4..8) == Some(b"ftyp") {
        return head.get(8..12).filter(|brand| MP4_BRANDS.contains(brand)).map(|_| MP4);
    }
    // EBML có DocType "webm"; Matroska thường thì không.
    let webm = head.starts_with(b"\x1a\x45\xdf\xa3") && head.iter().take(64).collect::<Vec<_>>().windows(4).any(|w| w.iter().copied().eq(b"webm"));
    webm.then_some(WEBM)
}

/// Cả tệp phải là UTF-8, mở đầu bằng `WEBVTT` đứng riêng.
pub fn captions(content: &[u8]) -> Option<Kind> {
    let text = std::str::from_utf8(content).ok()?;
    let rest = text.strip_prefix('\u{feff}').unwrap_or(text).strip_prefix("WEBVTT")?;
    (rest.is_empty() || rest.starts_with([' ', '\t', '\r', '\n'])).then_some(VTT)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn signatures_decide_the_type() {
        assert_eq!(image(b"\x89PNG\r\n\x1a\n...."), Some(PNG));
        assert_eq!(image(b"<svg xmlns='x'>"), None);
        assert_eq!(video(b"\0\0\0\x18ftypmp42...."), Some(MP4));
        assert_eq!(video(b"\0\0\0\x18ftypheic...."), None);
        assert_eq!(video(b"\x1a\x45\xdf\xa3\x42\x82\x84webm"), Some(WEBM));
        assert_eq!(video(b"\x1a\x45\xdf\xa3\x42\x82\x88matroska"), None);
        assert_eq!(captions("\u{feff}WEBVTT\n\n".as_bytes()), Some(VTT));
        assert_eq!(captions(b"WEBVTTX"), None);
        assert_eq!(captions(b"WEBVTT\n\xff"), None);
    }
}
