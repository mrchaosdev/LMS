import type { Lang } from "@/shared/i18n";

// Toàn bộ là Dữ liệu mẫu của trang công khai.
type Text = Record<Lang, string>;
export type Course = { name: Text; days: number };

const course = (code: string, days: number, lead = false): Course => ({
  name: lead
    ? { vi: `Đánh giá viên trưởng ${code}`, en: `${code} lead auditor` }
    : { vi: `Đánh giá viên nội bộ ${code}`, en: `${code} internal auditor` },
  days,
});
const q9 = course("ISO 9001:2015", 3);
const q9lead = course("ISO 9001:2015", 5, true);
const env = course("ISO 14001:2015", 2);
const ohs = course("ISO 45001:2018", 3);
const energy = course("ISO 50001:2018", 2);
const sec = course("ISO/IEC 27001:2022", 3);
const food = course("ISO 22000:2018", 2);
const auto = course("IATF 16949:2016", 3);

export type FieldId = "chat-luong" | "moi-truong" | "an-toan" | "nang-luong" | "thong-tin" | "thuc-pham" | "o-to";

export const FIELDS: { id: FieldId; name: Text; question: Text; courses: Course[] }[] = [
  { id: "chat-luong", name: { vi: "Chất lượng", en: "Quality" }, question: { vi: "Sản phẩm lỗi này do ai xử lý, theo quy định nào?", en: "Who handles this defective product, and under which rule?" }, courses: [q9, q9lead] },
  { id: "moi-truong", name: { vi: "Môi trường", en: "Environment" }, question: { vi: "Nước thải chảy ra đâu, ai đo lần gần nhất?", en: "Where does the wastewater go, and who last measured it?" }, courses: [env] },
  { id: "an-toan", name: { vi: "An toàn lao động", en: "Occupational safety" }, question: { vi: "Ai cho phép làm việc trên cao sáng nay?", en: "Who authorised the work at height this morning?" }, courses: [ohs] },
  { id: "nang-luong", name: { vi: "Năng lượng", en: "Energy" }, question: { vi: "Máy nào dùng điện nhiều nhất, biết nhờ đâu?", en: "Which machine uses the most power, and how do you know?" }, courses: [energy] },
  { id: "thong-tin", name: { vi: "An toàn thông tin", en: "Information security" }, question: { vi: "Người đã nghỉ việc còn mở được tài khoản nào?", en: "Which accounts can a former employee still open?" }, courses: [sec] },
  { id: "thuc-pham", name: { vi: "An toàn thực phẩm", en: "Food safety" }, question: { vi: "Nhiệt độ kho lạnh đêm qua ghi ở đâu?", en: "Where is last night's cold store temperature recorded?" }, courses: [food] },
  { id: "o-to", name: { vi: "Ngành ô tô", en: "Automotive" }, question: { vi: "Bản vẽ ở máy này có phải bản mới nhất?", en: "Is the drawing at this machine the latest revision?" }, courses: [auto] },
];

const place = {
  hn: { vi: "Hà Nội", en: "Hanoi" },
  hcm: { vi: "TP. Hồ Chí Minh", en: "Ho Chi Minh City" },
  hp: { vi: "Hải Phòng", en: "Hai Phong" },
  bn: { vi: "Bắc Ninh", en: "Bac Ninh" },
  online: { vi: "Trực tuyến", en: "Online" },
};

export type Seat = "open" | "few" | "full";

export const SCHEDULE: { start: string; end: string; field: FieldId; course: Course; place: Text; seat: Seat }[] = [
  { start: "2027-01-12", end: "2027-01-14", field: "chat-luong", course: q9, place: place.hn, seat: "open" },
  { start: "2027-01-18", end: "2027-01-19", field: "moi-truong", course: env, place: place.hcm, seat: "open" },
  { start: "2027-01-20", end: "2027-01-22", field: "thong-tin", course: sec, place: place.online, seat: "few" },
  { start: "2027-01-25", end: "2027-01-27", field: "an-toan", course: ohs, place: place.hp, seat: "open" },
  { start: "2027-02-22", end: "2027-02-26", field: "chat-luong", course: q9lead, place: place.hn, seat: "open" },
  { start: "2027-03-01", end: "2027-03-02", field: "thuc-pham", course: food, place: place.hcm, seat: "open" },
  { start: "2027-03-08", end: "2027-03-10", field: "o-to", course: auto, place: place.bn, seat: "few" },
  { start: "2027-03-15", end: "2027-03-16", field: "nang-luong", course: energy, place: place.online, seat: "full" },
];

export const RACK = { ready: 18, missing: 4, failed: 2 };
