import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "react-router";
import { ApiError, setAuthFailureHandler } from "@/shared/lib/api";
import { LOGIN, loginPath } from "@/shared/lib/routes";
import { ME_KEY } from "@/shared/lib/session";
import { router } from "./router";

const client = new QueryClient({
  defaultOptions: {
    // Lỗi theo hợp đồng (401, 404...) thử lại cũng vậy, chỉ thử lại khi mất mạng.
    queries: { retry: (count, error) => !(error instanceof ApiError) && count < 2, staleTime: 15_000 },
    mutations: { retry: false },
  },
});

setAuthFailureHandler((code) => {
  const { pathname, search } = window.location;
  if (pathname === LOGIN) return;
  if (code === "unauthenticated") client.setQueryData(ME_KEY, null);
  else void client.resetQueries({ queryKey: ME_KEY });
  void router.navigate(loginPath(pathname + search, code === "mfa_required"), { replace: true });
});

export function App() {
  return (
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
