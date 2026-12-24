//! Bài khi học: bỏ đáp án khỏi khối, và chấm câu trắc nghiệm, tình huống.
use std::collections::HashSet;

use serde::Serialize;
use serde_json::{Value, json};

use crate::{
    blocks::{Answer, Data, read},
    video,
};

/// Khối gửi cho người học. `None` khi khối sai cấu trúc: thà thiếu còn hơn lộ.
pub fn public(block: &Value) -> Option<Value> {
    let (id, data) = read(block).ok()?;
    Some(match data {
        Data::Quiz(q) => {
            let options: Vec<Value> = q.options.iter().map(|o| json!({ "id": o.id, "text": o.text })).collect();
            let data = json!({ "prompt": q.prompt, "multiple": q.multiple, "options": options, "mustPass": q.must_pass });
            json!({ "id": id, "type": "quiz", "data": data })
        }
        Data::Scenario(s) => {
            let choices: Vec<Value> = s.choices.iter().map(|c| json!({ "id": c.id, "text": c.text })).collect();
            let data = json!({ "situation": s.situation, "question": s.question, "choices": choices });
            json!({ "id": id, "type": "scenario", "data": data })
        }
        Data::Video(_) => {
            let mut shown = block.clone();
            let cues = shown.pointer_mut("/data/cues").and_then(Value::as_array_mut);
            for cue in cues.into_iter().flatten().filter_map(Value::as_object_mut) {
                cue.remove("explanation");
                for option in cue.get_mut("options").and_then(Value::as_array_mut).into_iter().flatten() {
                    option.as_object_mut().map(|o| o.remove("correct"));
                }
            }
            shown
        }
        // Các loại còn lại không chứa đáp án.
        _ => block.clone(),
    })
}

struct Pick {
    id: String,
    right: bool,
    feedback: Option<String>,
}

/// Yêu cầu xem của một khối video.
pub struct Watch {
    pub block_id: String,
    pub duration: Option<u32>,
    pub min_percent: Option<u8>,
}

impl Watch {
    pub fn done(&self, ranges: &[video::Range]) -> bool {
        video::enough(ranges, self.duration, self.min_percent)
    }
}

/// `None` với khối không phải video.
pub fn watch(block: &Value) -> Option<Watch> {
    let (block_id, data) = read(block).ok()?;
    let Data::Video(v) = data else { return None };
    Some(Watch { block_id, duration: v.duration_seconds, min_percent: v.min_percent })
}

/// Mọi câu trong một khối: trắc nghiệm, tình huống, hoặc các câu chen giữa video.
pub fn questions(block: &Value) -> Vec<Question> {
    match read(block) {
        Ok((_, Data::Video(v))) => v
            .cues
            .into_iter()
            // Phải trả lời mới xong bài; không đòi trả lời đúng.
            .map(|c| quiz(c.id, false, c.multiple, c.options, c.explanation))
            .collect(),
        _ => question(block).into_iter().collect(),
    }
}

fn quiz(id: String, must_pass: bool, multiple: bool, options: Vec<Answer>, explanation: String) -> Question {
    let options = options.into_iter().map(|o| Pick { id: o.id, right: o.correct, feedback: None }).collect();
    Question { id, must_pass, multiple, scenario: false, options, explanation }
}

/// Câu trắc nghiệm hoặc tình huống trong bài.
pub struct Question {
    pub id: String,
    /// Phải trả lời đúng mới xong bài.
    pub must_pass: bool,
    multiple: bool,
    scenario: bool,
    options: Vec<Pick>,
    explanation: String,
}

/// `BlockResult` của hợp đồng.
#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Outcome {
    pub choice: Vec<String>,
    pub correct: bool,
    pub tries: u32,
    pub explanation: Option<String>,
    pub feedback: Option<String>,
}

/// `None` với khối không phải câu hỏi.
pub fn question(block: &Value) -> Option<Question> {
    let (id, data) = read(block).ok()?;
    match data {
        Data::Quiz(q) => Some(quiz(id, q.must_pass, q.multiple, q.options, q.explanation)),
        Data::Scenario(s) => Some(Question {
            id,
            must_pass: false,
            multiple: false,
            scenario: true,
            options: s.choices.into_iter().map(|c| Pick { id: c.id, right: c.best, feedback: Some(c.feedback) }).collect(),
            explanation: String::new(),
        }),
        _ => None,
    }
}

impl Question {
    /// Đúng hay sai; `None` khi lựa chọn không hợp lệ. Câu một đáp án chỉ nhận một lựa chọn.
    pub fn judge(&self, choice: &[String]) -> Option<bool> {
        let chosen: HashSet<&str> = choice.iter().map(String::as_str).collect();
        let known = chosen.iter().all(|c| self.options.iter().any(|o| o.id == *c));
        if chosen.is_empty() || chosen.len() != choice.len() || !known || (!self.multiple && chosen.len() != 1) {
            return None;
        }
        Some(if self.scenario {
            self.options.iter().any(|o| o.right && chosen.contains(o.id.as_str()))
        } else {
            self.options.iter().all(|o| o.right == chosen.contains(o.id.as_str()))
        })
    }

    /// Lời giải chỉ có khi trả lời đúng hoặc đã thử 2 lần.
    pub fn outcome(&self, choice: Vec<String>, correct: bool, tries: u32) -> Outcome {
        let explanation = (!self.scenario && (correct || tries >= 2)).then(|| self.explanation.clone());
        let feedback = self.options.iter().find(|o| choice.first() == Some(&o.id)).and_then(|o| o.feedback.clone());
        Outcome { choice, correct, tries, explanation, feedback }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn quiz() -> Value {
        json!({ "id": "q", "type": "quiz", "data": { "prompt": "?", "multiple": true, "explanation": "vì", "mustPass": true,
            "options": [{ "id": "a", "text": "A", "correct": true }, { "id": "b", "text": "B", "correct": false }] } })
    }

    fn choice(ids: &[&str]) -> Vec<String> {
        ids.iter().map(|i| (*i).to_owned()).collect()
    }

    #[test]
    fn the_public_block_has_no_answers() {
        let shown = public(&quiz()).map(|v| v.to_string()).unwrap_or_default();
        assert!(!shown.is_empty() && !shown.contains("correct") && !shown.contains("explanation"));
        let scenario = json!({ "id": "s", "type": "scenario", "data": { "situation": "x", "question": "?",
            "choices": [{ "id": "a", "text": "A", "feedback": "bí mật", "best": true }] } });
        let shown = public(&scenario).map(|v| v.to_string()).unwrap_or_default();
        assert!(!shown.is_empty() && !shown.contains("feedback") && !shown.contains("best"));
        assert!(public(&json!({ "id": "q", "type": "quiz", "data": { "correct": 1 } })).is_none());
    }

    #[test]
    fn explanation_waits_for_a_right_or_second_try() {
        let Some(q) = question(&quiz()) else { panic!("phải là câu hỏi") };
        assert_eq!(q.judge(&choice(&["a"])), Some(true));
        assert_eq!(q.judge(&choice(&["a", "b"])), Some(false));
        for bad in [&[][..], &["z"], &["a", "a"]] {
            assert_eq!(q.judge(&choice(bad)), None);
        }
        assert_eq!(q.outcome(choice(&["b"]), false, 1).explanation, None);
        assert_eq!(q.outcome(choice(&["b"]), false, 2).explanation.as_deref(), Some("vì"));
    }
}
