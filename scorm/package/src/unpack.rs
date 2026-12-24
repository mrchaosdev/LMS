//! Đọc nội dung từng tệp theo luồng, sau khi `inspect` đã chấp nhận gói.

use crate::{FileEntry, Rejection};
use std::io::{self, Read, Seek};
use zip::ZipArchive;
use zip::read::ZipFile;

/// Mở lại đúng tệp zip đã qua `inspect` để đọc nội dung.
pub struct Unpacker<R: Read + Seek> {
    zip: ZipArchive<R>,
}

impl<R: Read + Seek> Unpacker<R> {
    pub fn new(mut reader: R) -> Result<Self, Rejection> {
        reader.rewind().map_err(|_| Rejection::NotZip)?;
        let zip = ZipArchive::new(reader).map_err(|_| Rejection::NotZip)?;
        Ok(Self { zip })
    }

    /// Luồng nội dung của một tệp. Đọc lỗi nếu số byte thật khác số đã kiểm.
    pub fn open(&mut self, file: &FileEntry) -> Result<EntryReader<'_, R>, Rejection> {
        let inner = self
            .zip
            .by_index(file.index)
            .map_err(|_| Rejection::Corrupt)?;
        Ok(EntryReader {
            inner,
            remaining: file.bytes,
        })
    }
}

pub struct EntryReader<'a, R: Read> {
    inner: ZipFile<'a, R>,
    remaining: u64,
}

impl<R: Read> Read for EntryReader<'_, R> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        if buf.is_empty() {
            return Ok(0);
        }
        let n = self.inner.read(buf)?;
        let short = n == 0 && self.remaining != 0;
        match self.remaining.checked_sub(n as u64) {
            Some(left) if !short => {
                self.remaining = left;
                Ok(n)
            }
            _ => Err(io::Error::new(
                io::ErrorKind::InvalidData,
                "entry size differs from the inspected size",
            )),
        }
    }
}
