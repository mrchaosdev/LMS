//! Cây chữ kiểu ProseMirror: chỉ nhận đúng các nút, dấu và thuộc tính trong hợp đồng.
use serde_json::{Map, Value};

const MAX_DEPTH: usize = 12;
const MAX_BYTES: usize = 200 * 1024;
const NODES: &[&str] = &[
    "paragraph", "heading", "bulletList", "orderedList", "listItem", "blockquote", "hardBreak", "table", "tableRow",
    "tableHeader", "tableCell", "text",
];

/// Kiểm cả cây. Trả câu lỗi đầu tiên gặp.
pub fn check(doc: &Value) -> Result<(), &'static str> {
    if serde_json::to_vec(doc).map_or(true, |v| v.len() > MAX_BYTES) {
        return Err("Đoạn chữ quá 200 KB.");
    }
    let root = doc.as_object().ok_or("Đoạn chữ sai cấu trúc.")?;
    if root.get("type").and_then(Value::as_str) != Some("doc") || root.keys().any(|k| k != "type" && k != "content") {
        return Err("Đoạn chữ sai cấu trúc.");
    }
    children(root, 1)
}

/// Có ít nhất một chữ nhìn thấy được.
pub fn has_text(node: &Value) -> bool {
    node.get("text").and_then(Value::as_str).is_some_and(|t| !t.trim().is_empty())
        || node.get("content").and_then(Value::as_array).is_some_and(|c| c.iter().any(has_text))
}

fn children(node: &Map<String, Value>, depth: usize) -> Result<(), &'static str> {
    let Some(content) = node.get("content") else { return Ok(()) };
    let content = content.as_array().ok_or("Đoạn chữ sai cấu trúc.")?;
    content.iter().try_for_each(|child| check_node(child, depth + 1))
}

fn check_node(node: &Value, depth: usize) -> Result<(), &'static str> {
    if depth > MAX_DEPTH {
        return Err("Đoạn chữ lồng quá 12 cấp.");
    }
    let node = node.as_object().ok_or("Đoạn chữ sai cấu trúc.")?;
    let kind = node.get("type").and_then(Value::as_str).unwrap_or_default();
    if !NODES.contains(&kind) {
        return Err("Có loại nội dung không được dùng.");
    }
    let allowed: &[&str] = match kind {
        "text" => &["type", "text", "marks"],
        "hardBreak" => &["type", "marks"],
        "heading" => &["type", "attrs", "content"],
        _ => &["type", "content"],
    };
    if node.keys().any(|k| !allowed.contains(&k.as_str())) {
        return Err("Có thuộc tính không được dùng.");
    }
    if kind == "heading" {
        let attrs = node.get("attrs").and_then(Value::as_object).ok_or("Tiêu đề thiếu cấp.")?;
        if attrs.len() != 1 || !matches!(attrs.get("level").and_then(Value::as_i64), Some(2 | 3)) {
            return Err("Tiêu đề chỉ có cấp 2 hoặc 3.");
        }
    }
    if kind == "text" {
        let text = node.get("text").and_then(Value::as_str).ok_or("Đoạn chữ sai cấu trúc.")?;
        if text.is_empty() || text.chars().any(|c| c.is_control() && !"\r\n\t".contains(c)) {
            return Err("Có ký tự không được dùng.");
        }
    }
    if let Some(marks) = node.get("marks") {
        marks.as_array().ok_or("Đoạn chữ sai cấu trúc.")?.iter().try_for_each(check_mark)?;
    }
    children(node, depth)
}

fn check_mark(mark: &Value) -> Result<(), &'static str> {
    const BAD: &str = "Có định dạng không được dùng.";
    let mark = mark.as_object().ok_or(BAD)?;
    match mark.get("type").and_then(Value::as_str) {
        Some("bold" | "italic" | "underline") if mark.len() == 1 => Ok(()),
        Some("link") => {
            let attrs = mark.get("attrs").and_then(Value::as_object).ok_or(BAD)?;
            if mark.len() != 2 || attrs.len() != 1 {
                return Err(BAD);
            }
            let href = attrs.get("href").and_then(Value::as_str).ok_or(BAD)?;
            safe_href(href).then_some(()).ok_or("Liên kết chỉ nhận https hoặc mailto.")
        }
        _ => Err(BAD),
    }
}

fn safe_href(href: &str) -> bool {
    href.len() <= 2000
        && !href.chars().any(|c| c.is_whitespace() || c.is_control())
        && (href.strip_prefix("https://").is_some_and(|rest| !rest.is_empty())
            || href.strip_prefix("mailto:").is_some_and(|rest| !rest.is_empty()))
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn doc(content: Value) -> Value {
        json!({ "type": "doc", "content": [content] })
    }

    fn linked(href: &str) -> Value {
        let mark = json!({ "type": "link", "attrs": { "href": href } });
        doc(json!({ "type": "paragraph", "content": [{ "type": "text", "text": "a", "marks": [mark] }] }))
    }

    #[test]
    fn only_listed_nodes_marks_and_links() {
        assert!(check(&linked("https://example.test/a")).is_ok());
        assert!(check(&linked("mailto:a@example.test")).is_ok());
        for href in ["http://example.test", "javascript:alert(1)", "data:text/html,x", "HTTPS://x", "https://"] {
            assert!(check(&linked(href)).is_err(), "{href}");
        }
        assert!(check(&doc(json!({ "type": "image" }))).is_err());
        assert!(check(&doc(json!({ "type": "paragraph", "attrs": { "style": "x" } }))).is_err());
        assert!(check(&doc(json!({ "type": "heading", "attrs": { "level": 1 } }))).is_err());
        assert!(check(&json!({ "type": "doc", "html": "<b>" })).is_err());
    }

    #[test]
    fn depth_is_limited() {
        let nest = |levels: usize| {
            let mut node = json!({ "type": "paragraph" });
            for _ in 0..levels {
                node = json!({ "type": "blockquote", "content": [node] });
            }
            doc(node)
        };
        assert!(check(&nest(10)).is_ok());
        assert!(check(&nest(11)).is_err());
    }
}
