//! Sáu loại khối của bài tự soạn. `check` chặn dữ liệu sai lúc lưu; `gaps` nêu chỗ còn trống trước khi gửi duyệt.
use std::collections::HashSet;

use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::Value;
use uuid::Uuid;

use crate::{richdoc, video::Cue};

const MAX_BLOCKS: usize = 100;
const MAX_BYTES: usize = 1024 * 1024;

/// Lỗi của một khối; `key` là `blocks`, `blocks.<vị trí>` hoặc `blocks.<vị trí>.<trường>`.
#[derive(Debug, PartialEq, Eq)]
pub struct BlockError {
    pub key: String,
    pub message: &'static str,
}

/// Một tệp mà khối trỏ tới, kèm loại tệp khối đó cần.
#[derive(Debug, PartialEq, Eq)]
pub struct AssetRef {
    pub block: usize,
    pub field: &'static str,
    pub id: Uuid,
    pub kind: &'static str,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Raw {
    id: String,
    #[serde(rename = "type")]
    kind: String,
    data: Value,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Text {
    doc: Value,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub(crate) struct Image {
    #[serde(deserialize_with = "Option::deserialize")]
    asset_id: Option<Uuid>,
    alt: String,
    #[serde(default)]
    decorative: bool,
    caption: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub(crate) struct Video {
    #[serde(deserialize_with = "Option::deserialize")]
    asset_id: Option<Uuid>,
    title: String,
    #[serde(deserialize_with = "Option::deserialize")]
    captions_id: Option<Uuid>,
    transcript: String,
    #[serde(default)]
    pub(crate) duration_seconds: Option<u32>,
    #[serde(default)]
    pub(crate) min_percent: Option<u8>,
    #[serde(default)]
    pub(crate) cues: Vec<Cue>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub(crate) struct File {
    #[serde(deserialize_with = "Option::deserialize")]
    asset_id: Option<Uuid>,
    label: String,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Answer {
    pub(crate) id: String,
    pub(crate) text: String,
    pub(crate) correct: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub(crate) struct Quiz {
    pub(crate) prompt: String,
    pub(crate) multiple: bool,
    pub(crate) options: Vec<Answer>,
    pub(crate) explanation: String,
    #[serde(rename = "mustPass")]
    pub(crate) must_pass: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Choice {
    pub(crate) id: String,
    pub(crate) text: String,
    pub(crate) feedback: String,
    pub(crate) best: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Scenario {
    pub(crate) situation: String,
    pub(crate) question: String,
    pub(crate) choices: Vec<Choice>,
}

pub(crate) enum Data {
    Text(Text),
    Image(Image),
    Video(Video),
    File(File),
    Quiz(Quiz),
    Scenario(Scenario),
}

/// Lỗi trong một khối: (trường, câu lỗi); trường rỗng là cả khối.
pub(crate) type Fault = (&'static str, &'static str);

fn parse<T: DeserializeOwned>(data: Value) -> Result<T, Fault> {
    serde_json::from_value(data).map_err(|_| ("data", "Khối sai cấu trúc hoặc có trường lạ."))
}

pub(crate) fn read(value: &Value) -> Result<(String, Data), Fault> {
    let raw: Raw = serde_json::from_value(value.clone()).map_err(|_| ("", "Khối sai cấu trúc hoặc có trường lạ."))?;
    let data = match raw.kind.as_str() {
        "text" => Data::Text(parse(raw.data)?),
        "image" => Data::Image(parse(raw.data)?),
        "video" => Data::Video(parse(raw.data)?),
        "file" => Data::File(parse(raw.data)?),
        "quiz" => Data::Quiz(parse(raw.data)?),
        "scenario" => Data::Scenario(parse(raw.data)?),
        _ => return Err(("type", "Loại khối không tồn tại.")),
    };
    Ok((raw.id, data))
}

fn is_id(id: &str) -> bool {
    (1..=40).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

fn short(value: &str, max: usize, field: &'static str) -> Result<(), Fault> {
    if value.chars().count() > max {
        return Err((field, "Chữ quá dài."));
    }
    if value.chars().any(|c| c.is_control() && !"\r\n\t".contains(c)) {
        return Err((field, "Có ký tự không được dùng."));
    }
    Ok(())
}

fn unique_ids<'a>(ids: impl Iterator<Item = &'a str>, field: &'static str) -> Result<(), Fault> {
    let mut seen = HashSet::new();
    for id in ids {
        if !is_id(id) || !seen.insert(id) {
            return Err((field, "Mã lựa chọn sai dạng hoặc trùng."));
        }
    }
    Ok(())
}

fn limits(data: &Data) -> Result<(), Fault> {
    match data {
        Data::Text(t) => richdoc::check(&t.doc).map_err(|message| ("doc", message)),
        Data::Image(i) => short(&i.alt, 500, "alt").and_then(|()| short(&i.caption, 500, "caption")),
        Data::Video(v) => video(v),
        Data::File(f) => short(&f.label, 200, "label"),
        Data::Quiz(q) => {
            short(&q.prompt, 2000, "prompt")?;
            short(&q.explanation, 2000, "explanation")?;
            if q.options.len() > 10 {
                return Err(("options", "Tối đa 10 lựa chọn."));
            }
            unique_ids(q.options.iter().map(|o| o.id.as_str()), "options")?;
            if !q.multiple && q.options.iter().filter(|o| o.correct).count() > 1 {
                return Err(("options", "Câu một đáp án chỉ có một lựa chọn đúng."));
            }
            q.options.iter().try_for_each(|o| short(&o.text, 500, "options"))
        }
        Data::Scenario(s) => {
            short(&s.situation, 5000, "situation")?;
            short(&s.question, 1000, "question")?;
            if s.choices.len() > 6 {
                return Err(("choices", "Tối đa 6 lựa chọn."));
            }
            unique_ids(s.choices.iter().map(|c| c.id.as_str()), "choices")?;
            s.choices.iter().try_for_each(|c| short(&c.text, 500, "choices").and_then(|()| short(&c.feedback, 1000, "choices")))
        }
    }
}

fn video(v: &Video) -> Result<(), Fault> {
    short(&v.title, 200, "title")?;
    short(&v.transcript, 50_000, "transcript")?;
    if v.duration_seconds.is_some_and(|d| !(1..=36_000).contains(&d)) {
        return Err(("durationSeconds", "Độ dài từ 1 đến 36000 giây."));
    }
    if v.min_percent.is_some_and(|p| !(1..=100).contains(&p)) {
        return Err(("minPercent", "Phần trăm từ 1 đến 100."));
    }
    if v.cues.len() > 20 {
        return Err(("cues", "Tối đa 20 câu hỏi."));
    }
    for cue in &v.cues {
        short(&cue.prompt, 2000, "cues")?;
        short(&cue.explanation, 2000, "cues")?;
        if cue.at > 36_000 || cue.options.len() > 10 {
            return Err(("cues", "Câu hỏi chen giữa vượt giới hạn."));
        }
        unique_ids(cue.options.iter().map(|o| o.id.as_str()), "cues")?;
        if !cue.multiple && cue.options.iter().filter(|o| o.correct).count() > 1 {
            return Err(("cues", "Câu một đáp án chỉ có một lựa chọn đúng."));
        }
        cue.options.iter().try_for_each(|o| short(&o.text, 500, "cues"))?;
    }
    Ok(())
}

fn assets(data: &Data) -> Vec<(&'static str, Uuid, &'static str)> {
    let found = match data {
        Data::Image(i) => [("assetId", i.asset_id, "image"), ("", None, "")],
        Data::Video(v) => [("assetId", v.asset_id, "video"), ("captionsId", v.captions_id, "captions")],
        Data::File(f) => [("assetId", f.asset_id, "document"), ("", None, "")],
        _ => [("", None, ""), ("", None, "")],
    };
    found.into_iter().filter_map(|(field, id, kind)| id.map(|id| (field, id, kind))).collect()
}

/// Kiểm cả bài. Chỗ còn trống vẫn qua. Trả các tệp mà khối trỏ tới.
pub fn check(blocks: &[Value]) -> Result<Vec<AssetRef>, BlockError> {
    let whole = |message| BlockError { key: "blocks".into(), message };
    if blocks.len() > MAX_BLOCKS {
        return Err(whole("Bài tối đa 100 khối."));
    }
    if serde_json::to_vec(blocks).map_or(true, |v| v.len() > MAX_BYTES) {
        return Err(whole("Cả bài tối đa 1 MB."));
    }
    let mut ids = HashSet::new();
    let mut refs = Vec::new();
    for (index, value) in blocks.iter().enumerate() {
        let fail = |(field, message): Fault| {
            let key = if field.is_empty() { format!("blocks.{index}") } else { format!("blocks.{index}.{field}") };
            BlockError { key, message }
        };
        let (id, data) = read(value).map_err(fail)?;
        if !is_id(&id) || !ids.insert(id) {
            return Err(fail(("id", "Mã khối sai dạng hoặc trùng.")));
        }
        limits(&data).map_err(fail)?;
        if let Data::Video(v) = &data
            && v.cues.iter().any(|cue| !is_id(&cue.id) || !ids.insert(cue.id.clone()))
        {
            return Err(fail(("cues", "Mã câu hỏi sai dạng hoặc trùng.")));
        }
        refs.extend(assets(&data).into_iter().map(|(field, id, kind)| AssetRef { block: index, field, id, kind }));
    }
    Ok(refs)
}

fn blank(value: &str) -> bool {
    value.trim().is_empty()
}

fn missing(data: &Data) -> Vec<&'static str> {
    let empty = |is: bool| if is { vec!["block_empty"] } else { Vec::new() };
    match data {
        Data::Text(t) => empty(!richdoc::has_text(&t.doc)),
        Data::Image(i) if i.asset_id.is_none() => empty(true),
        Data::Image(i) if blank(&i.alt) && !i.decorative => vec!["image_no_alt"],
        Data::Image(_) => Vec::new(),
        Data::Video(v) => {
            let mut found = empty(v.asset_id.is_none() || blank(&v.title));
            if v.asset_id.is_some() && v.captions_id.is_none() {
                found.push("video_no_captions");
            }
            if v.min_percent.is_some() && v.duration_seconds.is_none() {
                found.push("video_no_duration");
            }
            let unfinished = |c: &Cue| {
                blank(&c.prompt)
                    || c.options.len() < 2
                    || c.options.iter().any(|o| blank(&o.text))
                    || !c.options.iter().any(|o| o.correct)
                    || v.duration_seconds.is_some_and(|d| c.at > d)
            };
            if v.cues.iter().any(unfinished) {
                found.push("cue_incomplete");
            }
            found
        }
        Data::File(f) => empty(f.asset_id.is_none() || blank(&f.label)),
        Data::Quiz(q) => {
            let mut found = empty(blank(&q.prompt) || q.options.iter().any(|o| blank(&o.text)));
            if q.options.len() < 2 {
                found.push("quiz_few_options");
            }
            if !q.options.iter().any(|o| o.correct) {
                found.push("quiz_no_correct");
            }
            found
        }
        Data::Scenario(s) => {
            let unfinished = blank(&s.situation) || blank(&s.question) || s.choices.len() < 2;
            let mut found = empty(unfinished || s.choices.iter().any(|c| blank(&c.text) || blank(&c.feedback)));
            if !s.choices.iter().any(|c| c.best) {
                found.push("scenario_no_best");
            }
            found
        }
    }
}

/// Chỗ còn thiếu của từng khối: (mã lỗi theo `VersionProblem`, mã khối). `linked` là tệp bài đang giữ.
pub fn gaps(blocks: &[Value], linked: &HashSet<Uuid>) -> Vec<(&'static str, Option<String>)> {
    let mut found = Vec::new();
    for value in blocks {
        let Ok((id, data)) = read(value) else {
            found.push(("block_empty", value.get("id").and_then(Value::as_str).map(str::to_owned)));
            continue;
        };
        let mut codes = missing(&data);
        if assets(&data).iter().any(|(_, asset, _)| !linked.contains(asset)) {
            codes.push("asset_missing");
        }
        found.extend(codes.into_iter().map(|code| (code, Some(id.clone()))));
    }
    found
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn quiz(id: &str, options: Value) -> Value {
        json!({ "id": id, "type": "quiz", "data":
            { "prompt": "?", "multiple": false, "options": options, "explanation": "", "mustPass": true } })
    }

    fn key(blocks: &[Value]) -> String {
        check(blocks).err().map(|e| e.key).unwrap_or_default()
    }

    #[test]
    fn unknown_type_field_and_repeated_ids_are_rejected() {
        let ok = quiz("a", json!([]));
        assert!(check(std::slice::from_ref(&ok)).is_ok());
        assert_eq!(key(&[ok.clone(), ok.clone()]), "blocks.1.id");
        assert_eq!(key(&[json!({ "id": "a", "type": "html", "data": {} })]), "blocks.0.type");
        assert_eq!(key(&[json!({ "id": "a", "type": "file", "data": { "assetId": null, "label": "", "x": 1 } })]), "blocks.0.data");
        assert_eq!(key(&[json!({ "id": "a", "type": "file", "data": { "label": "" } })]), "blocks.0.data");
        let option = json!({ "id": "o", "text": "", "correct": false });
        assert_eq!(key(&[quiz("a", json!([option, option]))]), "blocks.0.options");
        assert_eq!(key(&[quiz("A b", json!([]))]), "blocks.0.id");
    }

    #[test]
    fn lengths_and_size_are_limited() {
        let file = |n: usize| json!({ "id": "a", "type": "file", "data": { "assetId": null, "label": "x".repeat(n) } });
        assert!(check(&[file(200)]).is_ok());
        assert_eq!(key(&[file(201)]), "blocks.0.label");
        let many: Vec<Value> = (0..101).map(|i| quiz(&i.to_string(), json!([]))).collect();
        assert_eq!(key(&many), "blocks");
    }

    #[test]
    fn empty_places_save_but_are_reported() {
        let blocks = [
            quiz("q", json!([])),
            json!({ "id": "i", "type": "image", "data": { "assetId": Uuid::nil(), "alt": " ", "caption": "" } }),
        ];
        assert_eq!(check(&blocks).map(|r| r.len()).unwrap_or_default(), 1);
        let codes: Vec<_> = gaps(&blocks, &HashSet::new()).into_iter().map(|(c, _)| c).collect();
        assert_eq!(codes, ["quiz_few_options", "quiz_no_correct", "image_no_alt", "asset_missing"]);
    }
}
