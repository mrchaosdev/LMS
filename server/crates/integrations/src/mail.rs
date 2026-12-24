//! Thư ra tệp `.eml`, dùng tới khi chọn nhà cung cấp. Đổi nhà cung cấp chỉ đổi module này.
use std::{fs, io::{self, Write}, path::Path};

pub struct Mail<'a> {
    pub to: &'a str,
    pub subject: &'a str,
    pub body: &'a str,
}

/// Ghi một thư thành `{dir}/{name}.eml`. Hàm chặn, gọi trong `spawn_blocking`.
pub fn send(dir: &Path, name: &str, mail: &Mail<'_>) -> io::Result<()> {
    // Xuống dòng trong tiêu đề sẽ chèn được tiêu đề khác.
    if [mail.to, mail.subject].iter().any(|v| v.chars().any(char::is_control)) {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    fs::create_dir_all(dir)?;
    let mut file = fs::File::create(dir.join(format!("{name}.eml")))?;
    write!(
        file,
        "To: {}\r\nSubject: {}\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\n\
         Content-Transfer-Encoding: 8bit\r\n\r\n{}\r\n",
        mail.to,
        mail.subject,
        mail.body.replace('\n', "\r\n"),
    )
}
