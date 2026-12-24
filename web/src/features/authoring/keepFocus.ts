/** Đổi chỗ làm nút mất tiêu điểm (bị dời hoặc bị khóa ở đầu, cuối danh sách): trả về cho nó hoặc nút bên cạnh. */
export function keepFocus(button: HTMLButtonElement) {
  const row = button.parentElement;
  requestAnimationFrame(() => (button.disabled ? row?.querySelector<HTMLButtonElement>("button:not(:disabled)") : button)?.focus());
}

/** Nút vừa bấm bị khóa khi lưu xong nên tiêu điểm rơi về đầu trang: đưa tới dòng báo kết quả ngay cạnh nút. */
export function focusIfLost(target: HTMLElement | null) {
  requestAnimationFrame(() => {
    const now = document.activeElement;
    if (!now || now === document.body || (now instanceof HTMLButtonElement && now.matches(":disabled"))) target?.focus();
  });
}
