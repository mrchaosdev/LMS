//! Gói xuất ra phải nhập lại được, và chữ người soạn gõ không thành mã chạy.
use std::{
    collections::HashMap,
    io::{Cursor, Read},
};

use lms_scorm::{AssetSource, LessonSource, Limits, Rejection, export, inspect};
use serde_json::{Value, json};

const IMAGE: &str = "00000000-0000-4000-8000-0000000000a1";

fn lesson(title: &str, blocks: Value) -> LessonSource {
    let blocks = blocks.as_array().cloned().unwrap_or_default();
    LessonSource { title: title.into(), chapter: "Chương 1".into(), blocks }
}

fn pack(title: &str, lessons: &[LessonSource]) -> Vec<u8> {
    let asset = AssetSource { file_name: "\"><script>.png".into(), mime: "image/png".into() };
    let assets = HashMap::from([(IMAGE.to_owned(), asset)]);
    export(Cursor::new(Vec::new()), title, lessons, &assets, |_| Ok(Cursor::new(b"anh".to_vec()))).expect("xuất gói").into_inner()
}

fn read(zip: &[u8], name: &str) -> String {
    let mut archive = zip::ZipArchive::new(Cursor::new(zip)).expect("mở gói");
    let mut out = String::new();
    archive.by_name(name).expect("có tệp").read_to_string(&mut out).expect("đọc tệp");
    out
}

#[test]
fn exported_lesson_can_be_imported_again() {
    let zip = pack(
        "Khóa & \"mẫu\" <1>",
        &[lesson("Bài một", json!([{ "id": "a", "type": "image", "data": { "assetId": IMAGE, "alt": "Ảnh", "caption": "" } }]))],
    );
    let package = inspect(Cursor::new(&zip), &Limits::default()).expect("nhập lại được");
    assert_eq!(package.title, "Khóa & \"mẫu\" <1>");
    assert_eq!(package.launch_href, "lesson-1.html");
    assert!(package.files.iter().any(|f| f.path == format!("files/{IMAGE}.png") && f.bytes == 3));
}

#[test]
fn captions_keep_their_extension() {
    let clip = "00000000-0000-4000-8000-0000000000b1";
    let captions = "00000000-0000-4000-8000-0000000000b2";
    let asset = |name: &str, mime: &str| AssetSource { file_name: name.into(), mime: mime.into() };
    let assets = HashMap::from([
        (clip.to_owned(), asset("a.mp4", "video/mp4")),
        (captions.to_owned(), asset("a.vtt", "text/vtt; charset=utf-8")),
    ]);
    let data = json!({ "assetId": clip, "title": "Cách móc dây", "captionsId": captions, "transcript": "" });
    let lessons = [lesson("Video", json!([{ "id": "a", "type": "video", "data": data }]))];
    let zip = export(Cursor::new(Vec::new()), "Khóa", &lessons, &assets, |_| Ok(Cursor::new(b"x".to_vec()))).expect("xuất gói").into_inner();
    assert!(read(&zip, "lesson-1.html").contains(&format!("src=\"files/{captions}.vtt\"")));
    assert_eq!(read(&zip, &format!("files/{captions}.vtt")), "x");
}

#[test]
fn every_lesson_is_its_own_sco() {
    let zip = pack("Khóa", &[lesson("Một", json!([])), lesson("Hai", json!([]))]);
    assert_eq!(inspect(Cursor::new(&zip), &Limits::default()).err(), Some(Rejection::MultipleSco));
    assert!(read(&zip, "lesson-2.html").contains("<h1>Hai</h1>"));
}

#[test]
fn author_text_never_becomes_markup() {
    let evil = "</script><img src=x onerror=alert(1)>\"'";
    let link = |href: &str| json!({ "type": "text", "text": "bấm", "marks": [{ "type": "link", "attrs": { "href": href } }] });
    let doc = json!({ "type": "doc", "content": [{ "type": "paragraph", "content": [
        { "type": "text", "text": evil }, link("javascript:alert(1)"), link("https://a.test/\"onclick=\"x") ] },
        { "type": evil, "content": [{ "type": "text", "text": "còn chữ" }] }] });
    let zip = pack(evil, &[lesson(evil, json!([
        { "id": "a", "type": "text", "data": { "doc": doc } },
        { "id": "b", "type": "image", "data": { "assetId": IMAGE, "alt": evil, "caption": evil } },
        { "id": "c", "type": "file", "data": { "assetId": IMAGE, "label": evil } },
        { "id": "d", "type": "quiz", "data": { "prompt": evil, "multiple": true, "explanation": evil, "mustPass": true,
            "options": [{ "id": "x", "text": evil, "correct": true }] } },
        { "id": "e", "type": "scenario", "data": { "situation": evil, "question": evil,
            "choices": [{ "id": "x", "text": evil, "feedback": evil, "best": true }] } },
    ]))]);
    let html = read(&zip, "lesson-1.html");
    assert!(!html.contains("<img src=x"), "{html}");
    assert!(!html.contains("javascript:") && !html.contains("\"onclick"));
    assert_eq!(html.matches("<script").count(), 1);
    assert!(html.contains("còn chữ"));
    assert_eq!(html.matches(" data-right>").count(), 2);
}
