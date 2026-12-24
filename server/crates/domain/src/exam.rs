//! Chấm câu hỏi khách quan.

/// Chấm đúng hoàn toàn mới có điểm. Thứ tự chọn không ảnh hưởng, chọn trùng bị coi là một.
pub fn grade_objective(chosen: &[String], key: &[String], points: i32) -> i32 {
    let norm = |v: &[String]| {
        let mut v: Vec<String> = v.to_vec();
        v.sort_unstable();
        v.dedup();
        v
    };
    if !key.is_empty() && norm(chosen) == norm(key) { points } else { 0 }
}

/// So sánh bằng số nguyên để 69,99% không bị làm tròn thành đạt.
pub fn passed(score: i32, max_score: i32, pass_percent: i32) -> bool {
    i64::from(score) * 100 >= i64::from(max_score) * i64::from(pass_percent)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn s(v: &[&str]) -> Vec<String> {
        v.iter().map(ToString::to_string).collect()
    }

    #[test]
    fn order_does_not_matter_but_every_option_does() {
        assert_eq!(grade_objective(&s(&["b", "a"]), &s(&["a", "b"]), 2), 2);
        assert_eq!(grade_objective(&s(&["a"]), &s(&["a", "b"]), 2), 0);
        assert_eq!(grade_objective(&s(&["a", "b", "c"]), &s(&["a", "b"]), 2), 0);
        assert_eq!(grade_objective(&[], &[], 2), 0);
    }

    #[test]
    fn pass_mark_is_not_rounded_up() {
        assert!(passed(7, 10, 70));
        assert!(!passed(6999, 10000, 70));
    }
}
