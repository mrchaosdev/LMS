import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router";
import { api } from "@/shared/lib/api";
import type { Order } from "@/shared/lib/types";

export function useOrder() {
  const { id = "" } = useParams();
  return useQuery({ queryKey: ["orders", "one", id], queryFn: ({ signal }) => api<Order>(`/orders/${id}`, { signal }) });
}
