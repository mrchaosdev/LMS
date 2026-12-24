import { useQueryClient } from "@tanstack/react-query";
import { ME_KEY } from "@/shared/lib/session";
import type { Me } from "@/shared/lib/types";

/** Đổi người hoặc đổi phiên: bỏ hết dữ liệu đã tải của phiên trước. */
export function useSetMe() {
  const client = useQueryClient();
  return (me: Me | null) => {
    client.removeQueries({ predicate: (q) => q.queryKey[0] !== ME_KEY[0] });
    client.setQueryData(ME_KEY, me);
  };
}
