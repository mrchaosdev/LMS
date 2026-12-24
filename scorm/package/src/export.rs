//! Xuất bài tự soạn thành gói SCORM 1.2, mỗi bài một SCO. Mọi chữ được mã hóa khi vào HTML.
use std::{
    collections::HashMap,
    io::{self, Read, Seek, Write},
};

use quick_xml::escape::escape;
use serde_json::Value;
use zip::{CompressionMethod, ZipWriter, result::ZipError, write::SimpleFileOptions};

const SHARED: &[(&str, &[u8])] = &[
    ("shared/lesson.css", include_bytes!("../lesson/lesson.css")),
    ("shared/lesson.js", include_bytes!("../lesson/lesson.js")),
    ("shared/lexend-latin-wght-normal.woff2", include_bytes!("../lesson/lexend-latin-wght-normal.woff2")),
    ("shared/lexend-vietnamese-wght-normal.woff2", include_bytes!("../lesson/lexend-vietnamese-wght-normal.woff2")),
    ("shared/LICENSE.txt", include_bytes!("../lesson/LICENSE.txt")),
];

/// Bài tự soạn. `blocks` đã qua kiểm khi lưu.
pub struct LessonSource {
    pub title: String,
    pub chapter: String,
    pub blocks: Vec<Value>,
}

/// Tệp của bài. Đuôi tệp trong gói lấy theo `mime`, không theo tên người dùng đặt.
pub struct AssetSource {
    pub file_name: String,
    pub mime: String,
}

#[derive(Debug, thiserror::Error)]
pub enum ExportError {
    #[error("không đọc hoặc ghi được tệp: {0}")]
    Io(#[from] io::Error),
    #[error("không tạo được gói: {0}")]
    Zip(#[from] ZipError),
}

type Assets = HashMap<String, AssetSource>;

fn extension(mime: &str) -> &'static str {
    // Phụ đề lưu kèm bảng mã: `text/vtt; charset=utf-8`.
    match mime.split(';').next().unwrap_or_default() {
        "image/png" => "png",
        "image/jpeg" => "jpg",
        "image/webp" => "webp",
        "image/gif" => "gif",
        "video/mp4" => "mp4",
        "video/webm" => "webm",
        "text/vtt" => "vtt",
        "application/pdf" => "pdf",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document" => "docx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" => "xlsx",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation" => "pptx",
        _ => "bin",
    }
}

/// Ghi gói vào `out`. `open` mở nội dung một tệp theo mã. Tệp bài trỏ tới mà không có trong `assets` thì bỏ khối đó.
pub fn export<W: Write + Seek, R: Read>(
    out: W,
    title: &str,
    lessons: &[LessonSource],
    assets: &Assets,
    mut open: impl FnMut(&str) -> io::Result<R>,
) -> Result<W, ExportError> {
    let mut zip = ZipWriter::new(out);
    let packed = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    // Ảnh và video đã nén sẵn; tệp lớn cần zip64.
    let stored = SimpleFileOptions::default().compression_method(CompressionMethod::Stored).large_file(true);
    let pages: Vec<(String, Vec<String>)> = lessons.iter().map(|l| page(l, assets)).collect();

    zip.start_file("imsmanifest.xml", packed)?;
    zip.write_all(manifest(title, lessons, &pages, assets).as_bytes())?;
    for (name, bytes) in SHARED {
        zip.start_file(*name, packed)?;
        zip.write_all(bytes)?;
    }
    for (index, (html, _)) in pages.iter().enumerate() {
        zip.start_file(format!("lesson-{}.html", index + 1), packed)?;
        zip.write_all(html.as_bytes())?;
    }
    let mut written: Vec<&String> = pages.iter().flat_map(|(_, used)| used).collect();
    written.sort();
    written.dedup();
    for id in written {
        let Some(asset) = assets.get(id) else { continue };
        zip.start_file(path(id, asset), stored)?;
        io::copy(&mut open(id)?, &mut zip)?;
    }
    Ok(zip.finish()?)
}

/// `id` là UUID do máy chủ sinh nên an toàn làm tên tệp.
fn path(id: &str, asset: &AssetSource) -> String {
    format!("files/{id}.{}", extension(&asset.mime))
}

fn manifest(title: &str, lessons: &[LessonSource], pages: &[(String, Vec<String>)], assets: &Assets) -> String {
    let mut items = String::new();
    let mut resources = String::new();
    for (index, (lesson, (_, used))) in lessons.iter().zip(pages).enumerate() {
        let n = index + 1;
        items += &format!(
            "<item identifier=\"ITEM-{n}\" identifierref=\"RES-{n}\"><title>{}</title></item>",
            escape(lesson.title.as_str())
        );
        resources += &format!(
            "<resource identifier=\"RES-{n}\" type=\"webcontent\" adlcp:scormtype=\"sco\" href=\"lesson-{n}.html\"><file href=\"lesson-{n}.html\"/>"
        );
        for (id, asset) in used.iter().filter_map(|id| Some((id, assets.get(id)?))) {
            resources += &format!("<file href=\"{}\"/>", path(id, asset));
        }
        resources += "<dependency identifierref=\"SHARED\"/></resource>";
    }
    let shared: String = SHARED.iter().map(|(name, _)| format!("<file href=\"{name}\"/>")).collect();
    format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n\
         <manifest identifier=\"LMS-EXPORT\" version=\"1.0\" xmlns=\"http://www.imsproject.org/xsd/imscp_rootv1p1p2\" \
         xmlns:adlcp=\"http://www.adlnet.org/xsd/adlcp_rootv1p2\">\
         <metadata><schema>ADL SCORM</schema><schemaversion>1.2</schemaversion></metadata>\
         <organizations default=\"ORG\"><organization identifier=\"ORG\"><title>{}</title>{items}</organization></organizations>\
         <resources>{resources}<resource identifier=\"SHARED\" type=\"webcontent\" adlcp:scormtype=\"asset\">{shared}</resource></resources>\
         </manifest>",
        escape(title)
    )
}

/// Trang HTML của bài và mã các tệp nó dùng.
fn page(lesson: &LessonSource, assets: &Assets) -> (String, Vec<String>) {
    let mut used = Vec::new();
    let mut body = String::new();
    for (index, block) in lesson.blocks.iter().enumerate() {
        let html = section(index, block, assets, &mut used);
        if !html.is_empty() {
            body += &format!("<section id=\"b{index}\">{html}</section>");
        }
    }
    let title = escape(lesson.title.as_str());
    let html = format!(
        "<!doctype html><html lang=\"vi\"><head><meta charset=\"utf-8\">\
         <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>{title}</title>\
         <link rel=\"stylesheet\" href=\"shared/lesson.css\"></head><body>\
         <header><p>{}</p><h1>{title}</h1></header><main>{body}</main>\
         <footer><div><p id=\"note\" role=\"status\" data-left=\"Còn {{n}} câu cần trả lời trước khi hoàn thành.\" \
         data-done=\"Bạn đã hoàn thành bài này.\"></p><button id=\"done\" type=\"button\">Hoàn thành bài</button></div></footer>\
         <script src=\"shared/lesson.js\"></script></body></html>",
        escape(lesson.chapter.as_str())
    );
    (html, used)
}

fn text<'a>(data: &'a Value, name: &str) -> std::borrow::Cow<'a, str> {
    escape(data[name].as_str().unwrap_or_default())
}

fn list<'a>(data: &'a Value, name: &str) -> &'a [Value] {
    data[name].as_array().map_or(&[], Vec::as_slice)
}

/// Đường dẫn trong gói của tệp mà `field` trỏ tới, và ghi nhận là có dùng.
fn file<'a>(data: &Value, field: &str, assets: &'a Assets, used: &mut Vec<String>) -> Option<(String, &'a AssetSource)> {
    let id = data[field].as_str()?;
    let asset = assets.get(id)?;
    used.push(id.to_owned());
    Some((path(id, asset), asset))
}

fn section(index: usize, block: &Value, assets: &Assets, used: &mut Vec<String>) -> String {
    let data = &block["data"];
    match block["type"].as_str().unwrap_or_default() {
        "text" => rich(&data["doc"]),
        "image" => {
            let Some((src, _)) = file(data, "assetId", assets, used) else { return String::new() };
            let alt = if data["decorative"] == true { "".into() } else { text(data, "alt") };
            let caption = text(data, "caption");
            let caption = if caption.is_empty() { String::new() } else { format!("<figcaption>{caption}</figcaption>") };
            format!("<figure><img src=\"{src}\" alt=\"{alt}\">{caption}</figure>")
        }
        "video" => {
            let Some((src, _)) = file(data, "assetId", assets, used) else { return String::new() };
            let title = text(data, "title");
            let track = file(data, "captionsId", assets, used).map_or_else(String::new, |(vtt, _)| {
                format!("<track kind=\"captions\" src=\"{vtt}\" srclang=\"vi\" label=\"Phụ đề\" default>")
            });
            let transcript = text(data, "transcript");
            let transcript = if transcript.is_empty() {
                String::new()
            } else {
                format!("<details><summary>Lời thoại</summary><p class=\"plain\">{transcript}</p></details>")
            };
            format!("<h3>{title}</h3><video controls preload=\"metadata\" src=\"{src}\" aria-label=\"{title}\">{track}</video>{transcript}")
        }
        "file" => {
            let Some((src, asset)) = file(data, "assetId", assets, used) else { return String::new() };
            let name = escape(asset.file_name.as_str());
            let label = text(data, "label");
            let label = if label.is_empty() { name.clone() } else { label };
            format!("<a class=\"file\" href=\"{src}\" download=\"{name}\">{label}</a>")
        }
        "quiz" => {
            let multiple = data["multiple"] == true;
            let must = if data["mustPass"] == true { " data-must" } else { "" };
            let hint = if multiple { "<p class=\"hint\">Có thể chọn nhiều câu trả lời.</p>" } else { "" };
            let why = text(data, "explanation");
            let why = if why.is_empty() { String::new() } else { format!("<p class=\"why plain\" hidden>{why}</p>") };
            let picks = picks(index, if multiple { "checkbox" } else { "radio" }, list(data, "options"), "correct");
            question(must, &text(data, "prompt"), &format!("{hint}{picks}"), &why, "Đúng.", "Chưa đúng, thử lại.")
        }
        "scenario" => {
            let choices = list(data, "choices");
            let feedback: String = choices
                .iter()
                .enumerate()
                .map(|(i, c)| format!("<p class=\"plain\" data-feedback=\"{i}\" hidden>{}</p>", text(c, "feedback")))
                .collect();
            let form = question(
                "",
                &text(data, "question"),
                &picks(index, "radio", choices, "best"),
                &feedback,
                "Cách xử lý tốt nhất.",
                "Có cách tốt hơn.",
            );
            format!("<p class=\"plain\">{}</p>{form}", text(data, "situation"))
        }
        _ => String::new(),
    }
}

fn picks(index: usize, kind: &str, options: &[Value], right: &str) -> String {
    options
        .iter()
        .map(|o| {
            let mark = if o[right] == true { " data-right" } else { "" };
            format!("<label class=\"pick\"><input type=\"{kind}\" name=\"q{index}\"{mark}><span>{}</span></label>", text(o, "text"))
        })
        .collect()
}

fn question(attributes: &str, prompt: &str, picks: &str, after: &str, right: &str, wrong: &str) -> String {
    format!(
        "<form{attributes}><fieldset><legend class=\"plain\">{prompt}</legend>{picks}</fieldset>\
         <button>Trả lời</button><p class=\"verdict\" role=\"status\" data-right=\"{right}\" data-wrong=\"{wrong}\"></p>{after}</form>"
    )
}

/// Cây chữ sang HTML. Nút lạ thì chỉ giữ phần chữ bên trong.
fn rich(node: &Value) -> String {
    let inner = || list(node, "content").iter().map(rich).collect::<String>();
    let wrap = |tag: &str| format!("<{tag}>{}</{tag}>", inner());
    match node["type"].as_str().unwrap_or_default() {
        "text" => marked(node),
        "hardBreak" => "<br>".into(),
        "paragraph" => wrap("p"),
        "heading" => wrap(if node["attrs"]["level"] == 3 { "h3" } else { "h2" }),
        "bulletList" => wrap("ul"),
        "orderedList" => wrap("ol"),
        "listItem" => wrap("li"),
        "blockquote" => wrap("blockquote"),
        "table" => format!("<div class=\"wide\">{}</div>", wrap("table")),
        "tableRow" => wrap("tr"),
        "tableHeader" => wrap("th"),
        "tableCell" => wrap("td"),
        _ => inner(),
    }
}

fn marked(node: &Value) -> String {
    list(node, "marks").iter().fold(text(node, "text").into_owned(), |inner, mark| {
        match mark["type"].as_str().unwrap_or_default() {
            "bold" => format!("<strong>{inner}</strong>"),
            "italic" => format!("<em>{inner}</em>"),
            "underline" => format!("<u>{inner}</u>"),
            "link" => {
                let href = mark["attrs"]["href"].as_str().unwrap_or_default();
                // Kiểm lại dù lúc lưu đã kiểm: gói đi ra ngoài hệ thống.
                if href.starts_with("https://") || href.starts_with("mailto:") {
                    format!("<a href=\"{}\" target=\"_blank\" rel=\"noopener noreferrer\">{inner}</a>", escape(href))
                } else {
                    inner
                }
            }
            _ => inner,
        }
    })
}
