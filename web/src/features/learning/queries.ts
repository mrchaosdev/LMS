import { useQueries, useQuery } from "@tanstack/react-query";
import { api } from "@/shared/lib/api";
import type { MyEnrollment, MyEnrollmentDetail, Page } from "@/shared/lib/types";

export const enrollmentKey = (id: string) => ["enrollment", id] as const;
const detailQuery = (id: string) => ({
  queryKey: enrollmentKey(id),
  queryFn: ({ signal }: { signal: AbortSignal }) => api<MyEnrollmentDetail>(`/me/enrollments/${id}`, { signal }),
});

/** Trang đầu các lớp đang học, dùng để chọn việc tiếp theo. */
export const useActive = () =>
  useQuery({
    queryKey: ["enrollments", "next"],
    queryFn: ({ signal }) => api<Page<MyEnrollment>>("/me/enrollments?state=active&page=1&pageSize=20", { signal }),
  });
export const useEnrollment = (id: string) => useQuery(detailQuery(id));
export const useDetails = (ids: string[]) => useQueries({ queries: ids.map(detailQuery) });
