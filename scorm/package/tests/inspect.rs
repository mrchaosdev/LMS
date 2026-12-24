use lms_scorm::{Limits, Package, Rejection, Unpacker, inspect};
use std::io::{Cursor, Read, Write};
use zip::CompressionMethod;
use zip::write::{SimpleFileOptions, ZipWriter};

fn manifest_with(version: &str, items: &str, resources: &str) -> String {
    format!(
        r#"<?xml version="1.0"?>
<manifest identifier="m" xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2">
 <metadata><schema>ADL SCORM</schema><schemaversion>{version}</schemaversion></metadata>
 <organizations default="o"><organization identifier="o"><title>An toàn &amp; sức khỏe</title>{items}</organization></organizations>
 <resources>{resources}</resources>
</manifest>"#
    )
}

const ITEM: &str = r#"<item identifier="i" identifierref="r" parameters="?p=1"/>"#;
const RESOURCE: &str =
    r#"<resource identifier="r" adlcp:scormtype="sco" href="sco/index%20a.html"/>"#;

fn manifest() -> String {
    manifest_with("1.2", ITEM, RESOURCE)
}

fn options() -> SimpleFileOptions {
    SimpleFileOptions::default().compression_method(CompressionMethod::Deflated)
}

fn zip(files: &[(&str, &[u8])]) -> Vec<u8> {
    let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
    for (name, data) in files {
        writer.start_file(*name, options()).unwrap();
        writer.write_all(data).unwrap();
    }
    writer.finish().unwrap().into_inner()
}

fn package_with(extra: &[(&str, &[u8])]) -> Vec<u8> {
    let manifest = manifest();
    let mut files: Vec<(&str, &[u8])> = vec![
        ("imsmanifest.xml", manifest.as_bytes()),
        ("sco/index a.html", b"<html></html>"),
    ];
    files.extend_from_slice(extra);
    zip(&files)
}

fn with_manifest(manifest: &str) -> Vec<u8> {
    zip(&[
        ("imsmanifest.xml", manifest.as_bytes()),
        ("sco/index a.html", b"x"),
    ])
}

fn check(bytes: &[u8], limits: &Limits) -> Result<Package, Rejection> {
    inspect(Cursor::new(bytes), limits)
}

fn rejected(bytes: &[u8]) -> Rejection {
    check(bytes, &Limits::default()).unwrap_err()
}

/// Thay mọi chỗ xuất hiện của `from` bằng `to` cùng độ dài.
fn patch(mut bytes: Vec<u8>, from: &[u8], to: &[u8]) -> Vec<u8> {
    for at in 0..=bytes.len() - from.len() {
        if &bytes[at..at + from.len()] == from {
            bytes[at..at + to.len()].copy_from_slice(to);
        }
    }
    bytes
}

#[test]
fn accepts_valid_package_and_streams_content() {
    let bytes = package_with(&[]);
    let package = check(&bytes, &Limits::default()).unwrap();
    assert_eq!(package.title, "An toàn & sức khỏe");
    assert_eq!(package.launch_href, "sco/index a.html");
    assert_eq!(package.launch_suffix, "?p=1");
    assert_eq!(package.files.len(), 2);
    let total: u64 = package.files.iter().map(|f| f.bytes).sum();
    assert_eq!(package.unpacked_bytes, total);

    let mut unpacker = Unpacker::new(Cursor::new(&bytes)).unwrap();
    let mut content = Vec::new();
    unpacker
        .open(&package.files[1])
        .unwrap()
        .read_to_end(&mut content)
        .unwrap();
    assert_eq!(content, b"<html></html>");
}

#[test]
fn reader_stops_when_content_exceeds_inspected_size() {
    let bytes = package_with(&[]);
    let mut package = check(&bytes, &Limits::default()).unwrap();
    package.files[1].bytes -= 1;
    let mut unpacker = Unpacker::new(Cursor::new(&bytes)).unwrap();
    let mut content = Vec::new();
    let result = unpacker
        .open(&package.files[1])
        .unwrap()
        .read_to_end(&mut content);
    assert!(result.is_err());
}

#[test]
fn rejects_unsafe_names() {
    for (name, reason) in [
        ("/etc/x", Rejection::AbsolutePath),
        ("C:x", Rejection::AbsolutePath),
        ("a/../x", Rejection::PathTraversal),
        ("a\\x", Rejection::UnsafeName),
        ("a\u{1}x", Rejection::UnsafeName),
    ] {
        // Trình ghi zip có thể tự sửa tên, nên ghi tên giữ chỗ cùng độ dài rồi vá byte.
        let holder = "q".repeat(name.len());
        let bytes = patch(
            package_with(&[(holder.as_str(), b"x")]),
            holder.as_bytes(),
            name.as_bytes(),
        );
        assert_eq!(rejected(&bytes), reason, "{name:?}");
    }
}

#[test]
fn rejects_symlink() {
    let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
    writer
        .add_symlink("link", "/etc/passwd", options())
        .unwrap();
    let bytes = writer.finish().unwrap().into_inner();
    assert_eq!(rejected(&bytes), Rejection::Symlink);
}

#[test]
fn rejects_duplicate_names() {
    let same = patch(package_with(&[("qa", b"1"), ("qb", b"2")]), b"qb", b"qa");
    assert_eq!(rejected(&same), Rejection::DuplicateName);
    let case = package_with(&[("qa", b"1"), ("QA", b"2")]);
    assert_eq!(rejected(&case), Rejection::DuplicateName);
    let file_and_dir = package_with(&[("qa", b"1"), ("qa/b", b"2")]);
    assert_eq!(rejected(&file_and_dir), Rejection::DuplicateName);
}

#[test]
fn rejects_encrypted_entry() {
    let mut bytes = package_with(&[]);
    // Bật bit mã hóa trong mọi đầu mục cục bộ và trung tâm.
    for at in 0..bytes.len() - 10 {
        if &bytes[at..at + 4] == b"PK\x03\x04" {
            bytes[at + 6] |= 1;
        } else if &bytes[at..at + 4] == b"PK\x01\x02" {
            bytes[at + 8] |= 1;
        }
    }
    assert_eq!(rejected(&bytes), Rejection::Encrypted);
}

#[test]
fn rejects_over_limits() {
    let bytes = package_with(&[]);
    let base = Limits::default();
    let cases = [
        (
            Limits {
                max_packed_bytes: 10,
                ..base.clone()
            },
            Rejection::PackedTooLarge,
        ),
        (
            Limits {
                max_files: 1,
                ..base.clone()
            },
            Rejection::TooManyFiles,
        ),
        (
            Limits {
                max_unpacked_bytes: 10,
                ..base.clone()
            },
            Rejection::UnpackedTooLarge,
        ),
        (
            Limits {
                max_manifest_bytes: 10,
                ..base
            },
            Rejection::ManifestTooLarge,
        ),
    ];
    for (limits, reason) in cases {
        assert_eq!(check(&bytes, &limits).unwrap_err(), reason);
    }
}

#[test]
fn rejects_compression_bomb() {
    let zeros = vec![0u8; 4 << 20];
    assert_eq!(
        rejected(&package_with(&[("z", &zeros)])),
        Rejection::RatioTooHigh
    );
}

#[test]
fn rejects_broken_archives() {
    assert_eq!(rejected(b"not a zip"), Rejection::NotZip);
    let manifest = manifest();
    assert_eq!(
        rejected(&zip(&[("sub/imsmanifest.xml", manifest.as_bytes())])),
        Rejection::MissingManifest
    );
    // Lưu không nén để sửa được nội dung mà CRC giữ nguyên.
    let mut writer = ZipWriter::new_append(Cursor::new(package_with(&[]))).unwrap();
    let stored = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
    writer.start_file("a", stored).unwrap();
    writer.write_all(b"original-content").unwrap();
    let bytes = writer.finish().unwrap().into_inner();
    let bytes = patch(bytes, b"original-content", b"tampered-content");
    assert_eq!(rejected(&bytes), Rejection::Corrupt);
}

#[test]
fn rejects_bad_manifests() {
    let dtd = manifest().replace(
        "<manifest ",
        r#"<!DOCTYPE manifest [<!ENTITY e SYSTEM "file:///etc/passwd">]><manifest "#,
    );
    let two = format!("{ITEM}{ITEM}");
    let cases = [
        (dtd, Rejection::DtdNotAllowed),
        ("<manifest>".to_owned(), Rejection::BadManifest),
        (
            manifest_with("2004 3rd Edition", ITEM, RESOURCE),
            Rejection::NotScorm12,
        ),
        (manifest_with("1.2", &two, RESOURCE), Rejection::MultipleSco),
        (manifest_with("1.2", "", RESOURCE), Rejection::NoLaunchPage),
        (
            manifest_with(
                "1.2",
                ITEM,
                r#"<resource identifier="r" href="missing.html"/>"#,
            ),
            Rejection::NoLaunchPage,
        ),
    ];
    for (manifest, reason) in cases {
        assert_eq!(rejected(&with_manifest(&manifest)), reason, "{manifest}");
    }
}
