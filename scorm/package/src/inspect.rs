//! Kiểm toàn bộ gói trước khi bất kỳ byte nào được ghi vào kho.

use crate::{FileEntry, Limits, Package, Rejection, manifest, paths};
use std::collections::HashSet;
use std::io::{Read, Seek, SeekFrom};
use zip::{CompressionMethod, ZipArchive};

const MANIFEST: &str = "imsmanifest.xml";
const CENTRAL_HEADER: [u8; 4] = *b"PK\x01\x02";

/// Kiểm gói. Giải nén mọi tệp vào hư không để đếm byte thật và kiểm CRC.
pub fn inspect(mut reader: impl Read + Seek, limits: &Limits) -> Result<Package, Rejection> {
    let packed = reader
        .seek(SeekFrom::End(0))
        .map_err(|_| Rejection::NotZip)?;
    if packed > limits.max_packed_bytes {
        return Err(Rejection::PackedTooLarge);
    }
    reader.rewind().map_err(|_| Rejection::NotZip)?;

    let (dir_start, unique) = {
        let mut zip = ZipArchive::new(&mut reader).map_err(|_| Rejection::NotZip)?;
        if zip.len() > limits.max_files.saturating_mul(2) {
            return Err(Rejection::TooManyFiles);
        }
        // Hai mục dùng chung dữ liệu nén là dấu hiệu bom zip.
        if zip
            .has_overlapping_files()
            .map_err(|_| Rejection::Corrupt)?
        {
            return Err(Rejection::Corrupt);
        }
        (zip.central_directory_start(), zip.len())
    };
    // Thư viện zip gộp các mục cùng tên, nên phải tự đếm bản ghi trong thư mục trung tâm.
    if count_records(&mut reader, dir_start, unique)? != unique {
        return Err(Rejection::DuplicateName);
    }
    reader.rewind().map_err(|_| Rejection::NotZip)?;

    let mut zip = ZipArchive::new(&mut reader).map_err(|_| Rejection::NotZip)?;
    let (mut files, compressed) = list(&mut zip, limits)?;
    let manifest_index = files
        .iter()
        .find(|f| f.path == MANIFEST)
        .ok_or(Rejection::MissingManifest)?;
    if manifest_index.bytes > limits.max_manifest_bytes {
        return Err(Rejection::ManifestTooLarge);
    }
    let manifest_index = manifest_index.index;

    let mut xml = Vec::new();
    let mut unpacked = 0u64;
    let mut buffer = vec![0u8; 64 * 1024];
    for (file, &packed_size) in files.iter_mut().zip(&compressed) {
        let mut entry = zip.by_index(file.index).map_err(|_| Rejection::Corrupt)?;
        let mut size = 0u64;
        loop {
            let n = entry.read(&mut buffer).map_err(|_| Rejection::Corrupt)?;
            if n == 0 {
                break;
            }
            size += n as u64;
            unpacked += n as u64;
            if unpacked > limits.max_unpacked_bytes {
                return Err(Rejection::UnpackedTooLarge);
            }
            check_ratio(size, packed_size, limits)?;
            // Số ghi trong zip không khớp số byte thật.
            if size > file.bytes {
                return Err(Rejection::Corrupt);
            }
            if file.index == manifest_index {
                xml.extend_from_slice(buffer.get(..n).unwrap_or_default());
            }
        }
        if size != file.bytes {
            return Err(Rejection::Corrupt);
        }
    }

    let found = manifest::parse(&xml)?;
    let (launch_href, mut launch_suffix) = paths::resolve_href(&found.href)?;
    append_parameters(&mut launch_suffix, &found.parameters)?;
    if !files.iter().any(|f| f.path == launch_href) {
        return Err(Rejection::NoLaunchPage);
    }
    Ok(Package {
        title: found.title,
        launch_href,
        launch_suffix,
        unpacked_bytes: unpacked,
        files,
    })
}

/// Đọc tên và thông số khai báo của mọi mục, chưa giải nén gì.
fn list<R: Read + Seek>(
    zip: &mut ZipArchive<R>,
    limits: &Limits,
) -> Result<(Vec<FileEntry>, Vec<u64>), Rejection> {
    let mut files = Vec::new();
    let mut compressed = Vec::new();
    let mut file_keys = HashSet::new();
    let mut dir_keys = HashSet::new();
    let (mut declared, mut total_packed) = (0u64, 0u64);
    for index in 0..zip.len() {
        let entry = zip.by_index_raw(index).map_err(|_| Rejection::Corrupt)?;
        if entry.encrypted() {
            return Err(Rejection::Encrypted);
        }
        if entry
            .unix_mode()
            .is_some_and(|m| m & 0o170_000 == 0o120_000)
        {
            return Err(Rejection::Symlink);
        }
        let name = std::str::from_utf8(entry.name_raw()).unwrap_or(entry.name());
        let is_dir = name.ends_with('/');
        let path = name.strip_suffix('/').unwrap_or(name);
        paths::check_entry_name(path)?;
        let key = path.to_lowercase();
        for (at, _) in key.match_indices('/') {
            let parent = key.get(..at).unwrap_or_default();
            if file_keys.contains(parent) {
                return Err(Rejection::DuplicateName);
            }
            dir_keys.insert(parent.to_owned());
        }
        if is_dir {
            if entry.size() != 0 {
                return Err(Rejection::Corrupt);
            }
            if file_keys.contains(&key) {
                return Err(Rejection::DuplicateName);
            }
            dir_keys.insert(key);
            continue;
        }
        if dir_keys.contains(&key) || !file_keys.insert(key) {
            return Err(Rejection::DuplicateName);
        }
        if !matches!(
            entry.compression(),
            CompressionMethod::Stored | CompressionMethod::Deflated
        ) {
            return Err(Rejection::UnsupportedCompression);
        }
        if files.len() >= limits.max_files {
            return Err(Rejection::TooManyFiles);
        }
        declared = declared.saturating_add(entry.size());
        total_packed = total_packed.saturating_add(entry.compressed_size());
        if declared > limits.max_unpacked_bytes {
            return Err(Rejection::UnpackedTooLarge);
        }
        check_ratio(entry.size(), entry.compressed_size(), limits)?;
        compressed.push(entry.compressed_size());
        files.push(FileEntry {
            path: path.to_owned(),
            bytes: entry.size(),
            index,
        });
    }
    check_ratio(declared, total_packed, limits)?;
    Ok((files, compressed))
}

fn check_ratio(unpacked: u64, packed: u64, limits: &Limits) -> Result<(), Rejection> {
    if unpacked > limits.ratio_floor_bytes
        && unpacked > packed.max(1).saturating_mul(limits.max_ratio)
    {
        return Err(Rejection::RatioTooHigh);
    }
    Ok(())
}

/// Đếm bản ghi thư mục trung tâm, dừng ngay khi vượt `unique`.
fn count_records(
    reader: &mut (impl Read + Seek),
    start: u64,
    unique: usize,
) -> Result<usize, Rejection> {
    let corrupt = |_| Rejection::Corrupt;
    reader.seek(SeekFrom::Start(start)).map_err(corrupt)?;
    let mut count = 0;
    let mut header = [0u8; 46];
    while count <= unique {
        if reader.read_exact(&mut header).is_err() || !header.starts_with(&CENTRAL_HEADER) {
            break;
        }
        count += 1;
        // Độ dài tên, trường phụ và chú thích nằm ở byte 28..34.
        let skip: i64 = [28, 30, 32]
            .into_iter()
            .map(|at| i64::from(u16::from_le_bytes([header[at], header[at + 1]])))
            .sum();
        reader.seek(SeekFrom::Current(skip)).map_err(corrupt)?;
    }
    Ok(count)
}

/// Nối thuộc tính `parameters` của `item` vào trang chạy theo quy tắc SCORM.
fn append_parameters(suffix: &mut String, parameters: &str) -> Result<(), Rejection> {
    if parameters.chars().any(char::is_control) {
        return Err(Rejection::NoLaunchPage);
    }
    if parameters.starts_with('#') {
        if !suffix.contains('#') {
            suffix.push_str(parameters);
        }
        return Ok(());
    }
    let parameters = parameters.trim_start_matches(['?', '&']);
    if parameters.is_empty() {
        return Ok(());
    }
    let at = suffix.find('#').unwrap_or(suffix.len());
    let joiner = if suffix.starts_with('?') { '&' } else { '?' };
    suffix.insert_str(at, &format!("{joiner}{parameters}"));
    Ok(())
}
