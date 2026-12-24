//! Kho tệp trên ổ đĩa, dùng cho dev và staging. Bản S3 giữ nguyên các hàm này.
use std::{fs, io::{self, Read}, path::{Path, PathBuf}};

#[derive(Debug, Clone)]
pub struct Storage {
    root: PathBuf,
}

impl Storage {
    pub fn new(root: impl Into<PathBuf>) -> Self {
        Self { root: root.into() }
    }

    /// Đường dẫn thật của một tệp. `None` khi tên có thể thoát khỏi thư mục của `prefix`.
    pub fn locate(&self, prefix: &str, path: &str) -> Option<PathBuf> {
        let prefix_ok = !prefix.is_empty() && prefix.bytes().all(|b| b.is_ascii_alphanumeric());
        (prefix_ok && path.split('/').all(safe_segment)).then(|| self.root.join(prefix).join(path))
    }

    /// Ghi một tệp mới. Hàm chặn, gọi trong `spawn_blocking`.
    pub fn put(&self, prefix: &str, path: &str, content: &mut dyn Read) -> io::Result<()> {
        let target = self.locate(prefix, path).ok_or_else(|| io::Error::from(io::ErrorKind::InvalidInput))?;
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)?;
        }
        io::copy(content, &mut fs::File::create_new(target)?)?;
        Ok(())
    }

    /// Xóa mọi tệp của một tiền tố. Không có thì bỏ qua.
    pub fn remove(&self, prefix: &str) -> io::Result<()> {
        let Some(dir) = self.locate(prefix, "x").as_deref().and_then(Path::parent).map(Path::to_owned) else {
            return Ok(());
        };
        match fs::remove_dir_all(dir) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
            _ => Ok(()),
        }
    }

    pub fn root(&self) -> &Path {
        &self.root
    }
}

fn safe_segment(s: &str) -> bool {
    !s.is_empty() && !s.ends_with(['.', ' ']) && !s.contains(['\\', ':']) && !s.chars().any(char::is_control)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn never_leaves_the_prefix() {
        let s = Storage::new("kho");
        assert!(s.locate("abc", "a/b c.html").is_some());
        for path in ["", "../x", "a/../../x", "/x", "a//b", "a\\..\\x", "C:/x", "a/."] {
            assert!(s.locate("abc", path).is_none(), "{path}");
        }
        for prefix in ["", "..", "a/b"] {
            assert!(s.locate(prefix, "x").is_none(), "{prefix}");
        }
    }
}
