import { Search } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { t } from "@/shared/i18n";
import { buttonClass } from "@/shared/ui/Button";

/** Ô tìm khóa. Bản lớn ở trang chủ, bản nhỏ trên đầu mọi trang công khai. */
export function SearchBox({ large = false, onDone }: { large?: boolean; onDone?: () => void }) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void navigate(q.trim() ? `/khoa-hoc?q=${encodeURIComponent(q.trim())}` : "/khoa-hoc");
    setQ("");
    onDone?.();
  };
  return (
    <form role="search" onSubmit={submit} className={`flex rounded-field border bg-paper ${large ? "max-w-md border-2 border-ink" : "w-full border-control"}`}>
      <input
        type="search"
        aria-label={t("search.label")}
        placeholder={t(large ? "search.hint" : "search.label")}
        maxLength={100}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className={`min-w-0 flex-1 bg-paper px-4 text-ink placeholder:text-muted ${large ? "min-h-14 rounded-field text-lesson" : "min-h-11 rounded-field"}`}
      />
      {large ? (
        <button type="submit" className={buttonClass("cta", "m-1 px-5")}>
          {t("search.go")}
        </button>
      ) : (
        <button type="submit" aria-label={t("search.go")} className="grid min-w-11 place-items-center rounded-field hover:bg-selected">
          <Search className="size-5" aria-hidden="true" />
        </button>
      )}
    </form>
  );
}
