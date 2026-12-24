// Tra chứng chỉ, chạy thử tại chỗ. Cả ba hướng dùng như nhau.
(() => {
  const form = document.getElementById("vform");
  const out = document.getElementById("vres");
  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const no = form.cert.value.trim().toUpperCase();
    out.className = "";
    if (!no) {
      out.classList.add("bad");
      out.textContent = "Chưa có số chứng chỉ. Nhập số in ở góc dưới chứng chỉ rồi tra lại.";
      form.cert.focus();
    } else if (no === "MAU-2027-0128") {
      out.classList.add("good");
      out.textContent = "MAU-2027-0128 còn hiệu lực. Đánh giá viên nội bộ ISO 9001:2015, cấp ngày 15.01.2027. Dữ liệu mẫu.";
    } else {
      out.classList.add("bad");
      out.textContent = "Không tìm thấy số " + no + ". Kiểm lại từng ký tự, kể cả dấu gạch ngang.";
    }
    document.dispatchEvent(new CustomEvent("lms:verify"));
  });
})();
