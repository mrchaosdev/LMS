import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { api } from "./api";

export type Preferences = { theme: "system" | "light" | "dark"; textSize: "normal" | "large" | "larger"; easyFont: boolean; welcomed: boolean };

/** Đặt lên trang ngay, và ghi cookie để `public/theme.js` đặt lại trước khi vẽ ở lần mở sau. */
export function applyPreferences({ theme, textSize, easyFont }: Preferences) {
  const root = document.documentElement;
  if (theme === "system") delete root.dataset.theme;
  else root.dataset.theme = theme;
  root.dataset.text = textSize;
  if (easyFont) root.dataset.font = "easy";
  else delete root.dataset.font;
  document.cookie = `hien=${theme}.${textSize}.${easyFont ? 1 : 0}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

const KEY = ["preferences"] as const;

/** Tùy chọn của người đang đăng nhập. Máy chủ là nguồn chính, đổi máy vẫn giữ. */
export function usePreferences() {
  const client = useQueryClient();
  const query = useQuery({ queryKey: KEY, queryFn: ({ signal }) => api<Preferences>("/me/preferences", { signal }), staleTime: Infinity });
  useEffect(() => {
    if (query.data) applyPreferences(query.data);
  }, [query.data]);
  const save = useMutation({
    mutationFn: (next: Preferences) => api<Preferences>("/me/preferences", { method: "PUT", body: next }),
    onError: () => void client.invalidateQueries({ queryKey: KEY }),
  });
  // Đổi là thấy ngay, không chờ máy chủ.
  const change = (next: Preferences) => {
    client.setQueryData(KEY, next);
    applyPreferences(next);
    save.mutate(next);
  };
  return { data: query.data, change, error: save.error };
}
