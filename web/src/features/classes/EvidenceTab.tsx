import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { formatDate, t } from "@/shared/i18n";
import type { ClassDetail, LearnerRow, LearnerState } from "@/shared/lib/types";
import { useList } from "@/shared/lib/useList";
import { Button, buttonClass } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { ExportButton } from "@/shared/ui/ExportButton";
import { EVIDENCE_LOOK, KindIcon } from "@/shared/ui/EvidenceTag";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Loading } from "@/shared/ui/Loading";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";
import { EvidencePanel } from "./EvidencePanel";
import { learnersKey } from "./queries";

const narrowQuery = window.matchMedia("(max-width: 1023px)");
const useNarrow = () =>
  useSyncExternalStore(
    (notify) => {
      narrowQuery.addEventListener("change", notify);
      return () => narrowQuery.removeEventListener("change", notify);
    },
    () => narrowQuery.matches,
  );

const STATES = ["held", "ready", "released", "withdrawn"] as const;
const MOVES: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

export function EvidenceTab({ detail }: { detail: ClassDetail }) {
  const [params, setParams] = useSearchParams();
  const narrow = useNarrow();
  const filter = STATES.find((s) => s === params.get("state"));
  const picked = { row: params.get("hv"), col: params.get("dk") };
  const [changed, setChanged] = useState("");
  const [notice, setNotice] = useState("");
  const [cursor, setCursor] = useState("");
  const table = useRef<HTMLTableElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const wantFocus = useRef(false);
  // Mở bằng bàn phím thì đưa tiêu điểm vào bảng kẹp, sau khi nó đã được vẽ.
  useEffect(() => {
    if (!wantFocus.current || !panel.current) return;
    wantFocus.current = false;
    panel.current.focus();
  });

  const list = useList<LearnerRow>(learnersKey(detail.id), `/classes/${detail.id}/learners`, { filters: ["q", "state"] });
  const { rows } = list;
  const q = list.value("q");
  const criteria = [...detail.criteria].sort((a, b) => a.position - b.position);
  const groups = STATES.map((state) => ({ state, items: rows?.filter((r) => r.state === state) ?? [] })).filter((g) => g.items.length > 0);
  const ordered = groups.flatMap((g) => g.items);
  const learner = rows?.find((r) => r.enrollmentId === picked.row);
  const criterion = criteria.find((c) => c.id === picked.col);
    // Người đã rút không nằm trong số đếm của lớp.
  const counts: Record<LearnerState | "all", number | null> = { all: detail.counts.enrolled, ...detail.counts, withdrawn: null };

  const update = (next: Record<string, string | null>) => {
    const copy = new URLSearchParams(params);
    Object.entries(next).forEach(([k, v]) => (v ? copy.set(k, v) : copy.delete(k)));
    setParams(copy, { replace: true, preventScrollReset: true });
  };
  const cellEl = (key: string) => table.current?.querySelector<HTMLButtonElement>(`[data-cell="${key}"]`);
  const close = () => {
    const key = `${picked.row}:${picked.col}`;
    update({ hv: null, dk: null });
    cellEl(key)?.focus();
  };
  const select = (row: string, col: string, byKeyboard: boolean) => {
    setCursor(`${row}:${col}`);
    update({ hv: row, dk: col });
    wantFocus.current = byKeyboard;
  };
  const move = (event: KeyboardEvent, r: number, c: number) => {
    const step = MOVES[event.key];
    if (!step) return;
    event.preventDefault();
    const row = ordered[r + step[0]];
    const col = criteria[c + step[1]];
    if (row && col) cellEl(`${row.enrollmentId}:${col.id}`)?.focus();
  };
  const tabStop = ordered.some((r) => cursor.startsWith(r.enrollmentId))
    ? cursor
    : `${picked.row ?? ordered[0]?.enrollmentId}:${picked.col ?? criteria[0]?.id}`;

  const side = learner && criterion && (
    <EvidencePanel
      key={`${learner.enrollmentId}:${criterion.id}`}
      ref={panel}
      detail={detail}
      learner={learner}
      criterion={criterion}
      onClose={close}
      onChanged={() => setChanged(`${learner.enrollmentId}:${criterion.id}`)}
      onMoved={(message) => {
        update({ hv: null, dk: null });
        setNotice(message);
        list.top.current?.focus();
      }}
    />
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0">
        <div role="group" aria-label={t("cls.filter")} className="mb-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {(["all", ...STATES] as const).map((state) => (
            <button
              key={state}
              type="button"
              aria-pressed={(filter ?? "all") === state}
              onClick={() => update({ state: state === "all" ? null : state, page: null, hv: null, dk: null })}
              className="min-h-11 rounded-field bg-paper px-4 text-left hover:bg-selected aria-pressed:bg-ink aria-pressed:text-paper"
            >
              {!q && counts[state] !== null && <b>{counts[state]} </b>}
              {t(`cls.filter.${state}`)}
            </button>
          ))}
        </div>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0 max-w-sm flex-1 basis-64">
            <SearchField label={t("cls.ev.search")} value={q} onSearch={(value) => list.setFilter({ q: value })} />
          </div>
          <div className="grid justify-items-start gap-1">
            <ExportButton path={`/classes/${detail.id}/learners.xlsx`} params={{ state: filter ?? "" }} fileName={`${detail.code}.xlsx`} />
            {q && <p className="text-table text-muted">{t("cls.ev.exportNoSearch")}</p>}
          </div>
        </div>
        <p role="status" className={notice ? "mb-3 border-l-8 border-ok bg-paper p-3 font-semibold break-words" : "sr-only"}>
          {notice}
        </p>
        {list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : null}
        <ListFrame list={list}>
        {!rows ? (
          !list.error && <Loading rows={6} />
        ) : rows.length === 0 ? (
          q ? (
            <EmptyState title={t("list.none")} action={<Button onClick={() => list.setFilter({ q: null, state: null })}>{t("list.clear")}</Button>} />
          ) : filter ? (
            <EmptyState title={t("cls.ev.emptyFilter")} hint={t("cls.ev.emptyFilterHint")} />
          ) : (
            <EmptyState
              title={t("cls.ev.empty")}
              {...(detail.myRoles.includes("coordinator") && !detail.cancelled
                ? {
                    hint: t("cls.ev.emptyHint"),
                    action: (
                      <Link to={`/lop/${detail.id}?tab=ghi-danh`} className={buttonClass("cta")}>
                        {t("cls.tab.enroll")}
                      </Link>
                    ),
                  }
                : {})}
            />
          )
        ) : (
          <table ref={table} className="w-full table-fixed text-left text-table max-md:block">
            <caption className="sr-only">{t("cls.ev.label")}</caption>
            <thead className="max-md:hidden">
              <tr>
                <th scope="col" className="w-[28%] border-b-2 border-ink px-1 py-2 align-bottom">
                  {t("cls.ev.learner")}
                </th>
                {criteria.map((c) => (
                  <th key={c.id} scope="col" className="border-b-2 border-ink px-1 py-2 align-bottom font-semibold break-words">
                    <KindIcon kind={c.kind} className="mb-1 size-9" />
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            {groups.map((group) => (
              <tbody key={group.state} className="max-md:block">
                <tr className="max-md:block">
                  <th colSpan={criteria.length + 1} scope="rowgroup" className="pt-5 pb-2 text-lesson max-md:block">
                    {t(`cls.filter.${group.state}`)}
                    {!q && counts[group.state] !== null && `, ${counts[group.state]}`}
                  </th>
                </tr>
                {group.items.map((row) => {
                  const r = ordered.indexOf(row);
                  const expired = row.expiresAt !== null && new Date(row.expiresAt).getTime() < Date.now();
                  return (
                    <Fragment key={row.enrollmentId}>
                      <tr className={`max-md:grid max-md:grid-cols-[repeat(auto-fit,minmax(60px,1fr))] max-md:gap-x-1 max-md:border-t max-md:border-line max-md:py-3 ${picked.row === row.enrollmentId ? "bg-selected" : "bg-paper"}`}>
                        <th scope="row" className="border-t border-line px-2 py-2 text-left font-normal max-md:col-span-full max-md:border-0 max-md:py-0">
                          <span className="block text-body font-semibold break-words">{row.fullName}</span>
                          <span className="block break-words text-muted">{row.organizationName ?? row.email}</span>
                          {row.expiresAt && (
                            <span className={`block ${expired ? "font-semibold text-bad" : "text-muted"}`}>
                              {t(expired ? "cls.ev.expired" : "cls.ev.expires", { date: formatDate(row.expiresAt) })}
                            </span>
                          )}
                        </th>
                        {criteria.map((c, i) => {
                          const status = row.evidence.find((e) => e.criterionId === c.id)?.status ?? "missing";
                          const key = `${row.enrollmentId}:${c.id}`;
                          const pressed = picked.row === row.enrollmentId && picked.col === c.id;
                          return (
                            <td key={c.id} className="border-t border-line px-0.5 py-1 align-middle max-md:flex max-md:flex-col max-md:border-0">
                              <span className="pb-1 leading-tight break-words text-muted md:hidden" aria-hidden="true">
                                {c.label}
                              </span>
                              <button
                                type="button"
                                data-cell={key}
                                tabIndex={key === tabStop ? 0 : -1}
                                aria-pressed={pressed}
                                aria-label={`${row.fullName}, ${c.label}: ${t(`ev.${status}`)}${changed === key ? `. ${t("cls.ev.changed")}` : ""}`}
                                onFocus={() => setCursor(key)}
                                onKeyDown={(e) => move(e, r, i)}
                                onClick={(e) => select(row.enrollmentId, c.id, e.detail === 0)}
                                className={`mt-auto min-h-11 w-full rounded-field px-1 py-1 text-left md:px-2 leading-tight break-words hover:ring-2 hover:ring-ink aria-pressed:ring-3 aria-pressed:ring-ink ${EVIDENCE_LOOK[status]}`}
                              >
                                {t(`ev.${status}`)}
                                {changed === key && <span className="block font-bold underline">{t("cls.ev.changed")}</span>}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                      {narrow && picked.row === row.enrollmentId && side && (
                        <tr className="max-md:block">
                          <td colSpan={criteria.length + 1} className="pt-3 pb-4 max-md:block">
                            {side}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            ))}
          </table>
        )}
        </ListFrame>
        {rows && rows.length > 0 && <p className="pt-3 text-table text-muted max-md:hidden">{t("cls.ev.keys")}</p>}
        <Pager list={list} />
      </div>
      {!narrow && (
        <aside aria-label={t("cls.panel")} className="sticky top-4 max-h-[calc(100dvh-32px)] overflow-y-auto pt-2">
          {side || <p className="rounded-dialog bg-paper p-4 text-muted">{t("cls.panel.pick")}</p>}
        </aside>
      )}
    </div>
  );
}
