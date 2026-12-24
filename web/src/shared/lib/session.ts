import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "./api";
import type { Me } from "./types";

export const ME_KEY = ["me"] as const;

/** `null` khi chưa đăng nhập. Không tự chuyển trang: nơi dùng quyết định. */
export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: async ({ signal }): Promise<Me | null> => {
      try {
        return await api<Me>("/auth/me", { quiet: true, signal });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: 60_000,
  });
}

/** Tài chính và quản trị của TÜV NORD. Chỉ để gợi ý nút, máy chủ tự kiểm quyền. */
export function useStaff() {
  const { data: me } = useMe();
  return me?.roles.some((r) => r.role === "finance" || r.role === "admin") ?? false;
}

export function useIsAdmin() {
  const { data: me } = useMe();
  return me?.roles.some((r) => r.role === "admin") ?? false;
}
