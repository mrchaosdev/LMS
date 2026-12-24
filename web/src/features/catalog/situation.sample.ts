import type { Lang } from "@/shared/i18n";
import type { CourseField } from "./types";

type Text = Record<Lang, string>;
export type Choice = { label: Text; why: Text; proof?: true };

/** Ba thứ gặp ở mỗi trạm. Đúng một thứ là bằng chứng kiểm lại được. */
export const EVIDENCE: Record<CourseField, Choice[]> = {
  quality: [
    { label: { vi: "Lời quản đốc: “Xử lý rồi”", en: "The foreman: “It is dealt with”" }, why: { vi: "Lời kể chỉ là đầu mối. Hỏi tiếp: ghi ở đâu?", en: "A statement is a lead. Ask next: where is it recorded?" } },
    { label: { vi: "Nhãn đỏ dán trên thùng", en: "The red tag on the box" }, why: { vi: "Nhãn cho biết hàng lỗi, chưa cho biết ai quyết định xử lý.", en: "The tag says it is defective, not who decided what to do." } },
    { label: { vi: "Phiếu hàng lỗi có người ký", en: "The signed nonconformity report" }, proof: true, why: { vi: "Phiếu nêu lỗi gì, ai quyết định, xử lý thế nào. Người khác kiểm lại được.", en: "It states the defect, who decided and what was done. Anyone can check it." } },
  ],
  environment: [
    { label: { vi: "Kết quả đo tháng này, ghi rõ điểm lấy mẫu", en: "This month's results, with the sampling point" }, proof: true, why: { vi: "Có điểm lấy mẫu, ngày và người đo thì mới so được với giới hạn.", en: "With point, date and sampler, it can be compared with the limit." } },
    { label: { vi: "Nước nhìn trong", en: "The water looks clear" }, why: { vi: "Mắt thường không thấy được chất hòa tan.", en: "Dissolved substances cannot be seen." } },
    { label: { vi: "Hợp đồng với đơn vị đo", en: "The contract with the lab" }, why: { vi: "Hợp đồng cho biết sẽ đo, chưa cho biết đã đo.", en: "A contract shows a plan to measure, not a measurement." } },
  ],
  safety: [
    { label: { vi: "Công nhân đeo dây an toàn", en: "The worker wears a harness" }, why: { vi: "Tốt, nhưng câu hỏi là ai cho phép.", en: "Good, but the question is who authorised it." } },
    { label: { vi: "Giấy phép làm việc ký sáng nay", en: "The work permit signed this morning" }, proof: true, why: { vi: "Đúng ngày, đúng vị trí, có người cho phép.", en: "Right day, right place, with a named authoriser." } },
    { label: { vi: "Quy trình dán trên tường", en: "The procedure on the wall" }, why: { vi: "Quy trình nói phải làm gì, không chứng minh sáng nay đã làm.", en: "It says what to do, not that it was done this morning." } },
  ],
  energy: [
    { label: { vi: "Công suất ghi trên vỏ máy", en: "The rating on the nameplate" }, why: { vi: "Công suất tối đa, không phải lượng điện đã dùng.", en: "That is the maximum, not what was used." } },
    { label: { vi: "Hóa đơn điện cả nhà máy", en: "The site's electricity bill" }, why: { vi: "Biết tổng, chưa biết máy nào.", en: "It gives the total, not the machine." } },
    { label: { vi: "Số đồng hồ riêng từng máy theo tháng", en: "Monthly readings from each machine's meter" }, proof: true, why: { vi: "Số đo theo từng máy nên so được với nhau.", en: "Readings per machine can be compared." } },
  ],
  infosec: [
    { label: { vi: "Danh sách nghỉ việc khớp với tài khoản đang mở", en: "Leavers matched against active accounts" }, proof: true, why: { vi: "Đối chiếu hai danh sách là thấy ngay tài khoản bị bỏ sót.", en: "Matching the two lists shows any account left open." } },
    { label: { vi: "Quy định khóa tài khoản trong 24 giờ", en: "The rule: lock accounts within 24 hours" }, why: { vi: "Quy định là yêu cầu. Cần xem có làm đúng không.", en: "A rule is a requirement. Check whether it was followed." } },
    { label: { vi: "Thẻ ra vào đã thu lại", en: "The returned access card" }, why: { vi: "Thẻ mở cửa, không mở tài khoản.", en: "The card opens doors, not accounts." } },
  ],
  food: [
    { label: { vi: "Màn hình đang hiện 4 °C", en: "The display shows 4 °C now" }, why: { vi: "Đó là lúc này. Câu hỏi là đêm qua.", en: "That is now. The question is last night." } },
    { label: { vi: "Nhật ký nhiệt độ tự ghi", en: "The automatic temperature log" }, proof: true, why: { vi: "Có số từng giờ, gồm cả lúc không ai đứng đó.", en: "It has hourly values, even when nobody was there." } },
    { label: { vi: "Ca đêm nói không có gì lạ", en: "The night shift noticed nothing" }, why: { vi: "Không ai thấy chưa chắc là không có.", en: "Unnoticed does not mean it did not happen." } },
  ],
  automotive: [
    { label: { vi: "Bản vẽ có dấu “Đã duyệt”", en: "The drawing is stamped “Approved”" }, why: { vi: "Bản cũ cũng từng được duyệt.", en: "The old revision was approved once too." } },
    { label: { vi: "Thợ máy quen bản vẽ này", en: "The operator knows this drawing" }, why: { vi: "Càng quen càng khó nhận ra bản đã đổi.", en: "Familiarity makes a change easier to miss." } },
    { label: { vi: "Số bản vẽ khớp danh mục hiện hành", en: "The revision matches the current register" }, proof: true, why: { vi: "Danh mục cho biết bản nào đang dùng. Khớp số là xong.", en: "The register says which revision is in force." } },
  ],
};

/** Câu đánh giá viên hỏi ở mỗi nơi làm việc. */
export const QUESTION: Record<CourseField, Text> = {
  quality: { vi: "Sản phẩm lỗi này do ai xử lý, theo quy định nào?", en: "Who handles this defective product, and under which rule?" },
  environment: { vi: "Nước thải chảy ra đâu, ai đo lần gần nhất?", en: "Where does the wastewater go, and who last measured it?" },
  safety: { vi: "Ai cho phép làm việc trên cao sáng nay?", en: "Who authorised the work at height this morning?" },
  energy: { vi: "Máy nào dùng điện nhiều nhất, biết nhờ đâu?", en: "Which machine uses the most power, and how do you know?" },
  infosec: { vi: "Người đã nghỉ việc còn mở được tài khoản nào?", en: "Which accounts can a former employee still open?" },
  food: { vi: "Nhiệt độ kho lạnh đêm qua ghi ở đâu?", en: "Where is last night's cold store temperature recorded?" },
  automotive: { vi: "Bản vẽ ở máy này có phải bản mới nhất?", en: "Is the drawing at this machine the latest revision?" },
};
