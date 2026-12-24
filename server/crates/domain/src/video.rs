//! Video bài học: các đoạn đã xem và câu hỏi chen giữa. Thuần, thời gian thật do máy chủ đưa vào.
use serde::Deserialize;

use crate::blocks::Answer;

pub const MAX_SECOND: i32 = 360_000;
/// Trình duyệt tua nhanh tối đa 2 lần, cộng phần đệm cho độ trễ mạng.
const SPEED: i64 = 2;
const SLACK: i64 = 15;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Cue {
    pub(crate) id: String,
    pub(crate) at: u32,
    pub(crate) prompt: String,
    pub(crate) multiple: bool,
    pub(crate) options: Vec<Answer>,
    pub(crate) explanation: String,
}

/// Nửa mở `[from, to)`, tính bằng giây.
pub type Range = (i32, i32);

/// Gộp các đoạn chồng hoặc nối nhau.
pub fn merge(mut ranges: Vec<Range>) -> Vec<Range> {
    ranges.retain(|(from, to)| from < to);
    ranges.sort_unstable();
    let mut merged: Vec<Range> = Vec::with_capacity(ranges.len());
    for (from, to) in ranges {
        match merged.last_mut() {
            Some(last) if from <= last.1 => last.1 = last.1.max(to),
            _ => merged.push((from, to)),
        }
    }
    merged
}

pub fn seconds(ranges: &[Range]) -> i64 {
    ranges.iter().map(|(from, to)| i64::from(to - from)).sum()
}

/// Thêm đoạn mới vào phần đã xem. Đoạn làm phần mới vượt quá thời gian thật ×2 + 15 giây thì bỏ, không báo lỗi.
/// `elapsed_ms` âm khi phần đệm đã dùng ở lần trước, nên gửi dồn nhiều lần không được thêm.
pub fn watch(watched: &[Range], sent: &[Range], elapsed_ms: i64) -> Vec<Range> {
    let allowed = elapsed_ms.saturating_mul(SPEED) / 1000 + SLACK;
    let before = seconds(watched);
    let mut now = watched.to_vec();
    for range in sent {
        let next = merge([now.as_slice(), std::slice::from_ref(range)].concat());
        if seconds(&next) - before <= allowed {
            now = next;
        }
    }
    now
}

/// Đã xem đủ `min_percent` của `duration` giây. Không đòi thì luôn đủ.
pub fn enough(ranges: &[Range], duration: Option<u32>, min_percent: Option<u8>) -> bool {
    let (Some(percent), Some(duration)) = (min_percent, duration) else { return true };
    let inside: Vec<Range> =
        ranges.iter().map(|&(from, to)| (from, to.min(i32::try_from(duration).unwrap_or(i32::MAX)))).collect();
    seconds(&merge(inside)) * 100 >= i64::from(duration) * i64::from(percent)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn overlapping_ranges_count_once() {
        assert_eq!(merge(vec![(10, 20), (0, 5), (5, 12), (30, 30)]), vec![(0, 20)]);
    }

    #[test]
    fn a_seek_longer_than_real_time_is_dropped() {
        assert!(watch(&[], &[(0, 3600)], 10_000).is_empty());
        // Phần đệm đã dùng hết.
        assert!(watch(&[], &[(0, 1)], -7_500).is_empty());
        assert_eq!(watch(&[], &[(0, 35), (100, 101)], 10_000), vec![(0, 35)]);
        // Xem lại đoạn cũ không tốn thời gian.
        assert_eq!(watch(&[(0, 100)], &[(0, 100), (100, 110)], 0), vec![(0, 110)]);
    }

    #[test]
    fn percent_ignores_seconds_past_the_end() {
        assert!(!enough(&[(0, 50), (100, 900)], Some(100), Some(90)));
        assert!(enough(&[(0, 90)], Some(100), Some(90)));
        assert!(enough(&[], Some(100), None));
    }
}
