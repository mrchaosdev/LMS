import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { loginPath } from "@/shared/lib/routes";
import { useMe } from "@/shared/lib/session";
import type { Me } from "@/shared/lib/types";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";

export function RequireSession({ children }: { children: (me: Me) => ReactNode }) {
  const { pathname, search } = useLocation();
  const { data: me, error, isPending, refetch } = useMe();
  if (isPending) return <div className="p-4"><Loading /></div>;
  if (error && me === undefined) return <div className="p-4"><ErrorState error={error} onRetry={() => void refetch()} /></div>;
  if (!me || me.next !== "done") return <Navigate to={loginPath(pathname + search, Boolean(me))} replace />;
  return children(me);
}
