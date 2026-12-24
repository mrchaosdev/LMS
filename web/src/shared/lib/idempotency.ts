import { useRef } from "react";

/** Gửi lại cùng nội dung thì giữ khóa cũ, để mất mạng giữa chừng không làm hai lần. Đổi nội dung thì khóa mới. */
export function useIdempotencyKey() {
  const last = useRef({ body: "", key: "" });
  return (body: unknown) => {
    const text = JSON.stringify(body);
    if (text !== last.current.body) last.current = { body: text, key: crypto.randomUUID() };
    return last.current.key;
  };
}
