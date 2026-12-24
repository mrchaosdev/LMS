import { errorText } from "@/shared/lib/api";

/** Lỗi của một thao tác, đặt ngay cạnh nút vừa bấm. */
export function ErrorLine({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p role="alert" className="border-l-8 border-bad pl-3 font-semibold break-words text-bad">
      {errorText(error)}
    </p>
  );
}
