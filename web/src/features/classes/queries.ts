import { useQuery } from "@tanstack/react-query";
import { api } from "@/shared/lib/api";
import type { ClassDetail } from "@/shared/lib/types";

export const classKey = (id: string) => ["class", id] as const;
export const learnersKey = (id: string) => ["learners", id] as const;

export const useClass = (id: string) =>
  useQuery({ queryKey: classKey(id), queryFn: ({ signal }) => api<ClassDetail>(`/classes/${id}`, { signal }) });
