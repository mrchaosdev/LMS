//! So hai bản theo `lineageId`.
use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

/// Một bài, bài thi hoặc điều kiện. `parts` là các phần so được, tên theo `Change.fields`.
/// Danh sách đưa vào phải theo đúng thứ tự trong bản.
#[derive(Deserialize)]
pub struct Item {
    pub lineage: String,
    pub id: String,
    pub title: String,
    pub parts: Map<String, Value>,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Change {
    pub change: &'static str,
    pub title: String,
    pub before: Option<String>,
    pub id: Option<String>,
    pub fields: Vec<String>,
}

/// Thứ tự của từng mục chung giữa hai bản, để thêm hay bỏ một mục không làm cả danh sách thành "đã chuyển".
fn ranks<'a>(items: &'a [Item], other: &HashMap<&str, &Item>) -> HashMap<&'a str, usize> {
    items.iter().filter(|i| other.contains_key(i.lineage.as_str())).enumerate().map(|(n, i)| (i.lineage.as_str(), n)).collect()
}

pub fn changes(old: &[Item], new: &[Item]) -> Vec<Change> {
    let before: HashMap<&str, &Item> = old.iter().map(|i| (i.lineage.as_str(), i)).collect();
    let after: HashMap<&str, &Item> = new.iter().map(|i| (i.lineage.as_str(), i)).collect();
    let (old_rank, new_rank) = (ranks(old, &after), ranks(new, &before));
    let mut found = Vec::new();
    for item in new {
        let entry = |change, previous: Option<String>, fields| Change {
            change,
            title: item.title.clone(),
            before: previous,
            id: Some(item.id.clone()),
            fields,
        };
        let Some(was) = before.get(item.lineage.as_str()) else {
            found.push(entry("added", None, Vec::new()));
            continue;
        };
        let renamed = was.title != item.title;
        let mut fields: Vec<String> = renamed.then(|| "title".to_owned()).into_iter().collect();
        fields.extend(item.parts.iter().filter(|(k, v)| was.parts.get(*k) != Some(*v)).map(|(k, _)| k.clone()));
        let reordered = old_rank.get(item.lineage.as_str()) != new_rank.get(item.lineage.as_str());
        if fields.iter().any(|f| f != "chapter") {
            found.push(entry("changed", renamed.then(|| was.title.clone()), fields));
        } else if reordered || !fields.is_empty() {
            found.push(entry("moved", None, fields));
        }
    }
    found.extend(old.iter().filter(|i| !after.contains_key(i.lineage.as_str())).map(|i| Change {
        change: "removed",
        title: i.title.clone(),
        before: None,
        id: None,
        fields: Vec::new(),
    }));
    found
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn item(lineage: &str, title: &str, chapter: &str) -> Item {
        let parts = json!({ "chapter": chapter }).as_object().cloned().unwrap_or_default();
        Item { lineage: lineage.into(), id: lineage.into(), title: title.into(), parts }
    }

    fn kinds(old: &[Item], new: &[Item]) -> Vec<(&'static str, String)> {
        changes(old, new).into_iter().map(|c| (c.change, c.title)).collect()
    }

    #[test]
    fn added_removed_renamed_and_moved() {
        let old = [item("a", "A", "1"), item("b", "B", "1"), item("c", "C", "1")];
        let new = [item("b", "B2", "1"), item("c", "C", "2"), item("d", "D", "1")];
        let expect = [("changed", "B2"), ("moved", "C"), ("added", "D"), ("removed", "A")];
        assert_eq!(kinds(&old, &new), expect.map(|(k, t)| (k, t.to_owned())));
        let swapped = [item("b", "B", "1"), item("a", "A", "1"), item("c", "C", "1")];
        assert_eq!(kinds(&old, &swapped).len(), 2);
        assert!(kinds(&old, &old).is_empty());
    }
}
