// Chạy trước khi vẽ: đặt giao diện đã chọn từ cookie để mở trang không nháy trắng.
(function () {
  var m = /(?:^|;\s*)hien=(system|light|dark)\.(normal|large|larger)\.([01])/.exec(document.cookie);
  var root = document.documentElement;
  if (!m) return;
  if (m[1] !== "system") root.dataset.theme = m[1];
  root.dataset.text = m[2];
  if (m[3] === "1") root.dataset.font = "easy";
})();
