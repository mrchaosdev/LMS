import { useState } from "react";
import { useSearchParams } from "react-router";
import { t } from "@/shared/i18n";
import type { AdminUser } from "@/shared/lib/types";
import { useList } from "@/shared/lib/useList";
import { Button } from "@/shared/ui/Button";
import { DataTable, type Column } from "@/shared/ui/DataTable";
import { ExportButton } from "@/shared/ui/ExportButton";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";
import { Select } from "@/shared/ui/Select";
import { StatusTag } from "@/shared/ui/StatusTag";
import { CreateUserDialog } from "./CreateUserDialog";
import { History } from "./History";
import { GRANTABLE, roleList, roleName } from "./roles";
import { UserActions } from "./UserActions";

export function UsersPage() {
  const [params, setParams] = useSearchParams();
  const list = useList<AdminUser>(["admin", "users"], "/admin/users", { filters: ["q", "role", "status"] });
  const picked = params.get("u") ?? undefined;
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");
  const selected = list.rows?.find((u) => u.id === picked);
  const select = (id: string) => {
    const next = new URLSearchParams(params);
    next.set("u", id);
    next.delete("hpage");
    setParams(next, { replace: true, preventScrollReset: true });
  };

  const columns: Column<AdminUser>[] = [
    { key: "name", header: t("admin.col.name"), cell: (u) => u.fullName },
    { key: "email", header: t("admin.col.email"), cell: (u) => u.email },
    { key: "roles", header: t("admin.col.roles"), cell: (u) => roleList(u.roles) },
    {
      key: "status",
      header: t("admin.col.status"),
      cell: (u) => (
        <span className="inline-flex flex-wrap items-center gap-2">
          <StatusTag tone={u.disabled ? "bad" : "ok"}>{u.disabled ? t("admin.status.disabled") : t("admin.status.active")}</StatusTag>
          {u.mfaEnabled && <span>{t("admin.mfa.on")}</span>}
        </span>
      ),
    },
  ];
  const detail = selected && (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <UserActions key={selected.id} user={selected} onDone={setNotice} />
      <History key={`h-${selected.id}`} userId={selected.id} />
    </div>
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1 basis-64" role="search">
          <SearchField label={t("admin.users.search")} value={list.value("q")} onSearch={(q) => list.setFilter({ q })} />
        </div>
        <div className="basis-44">
          <Select
            label={t("admin.users.role")}
            value={list.value("role")}
            onChange={(e) => list.setFilter({ role: e.target.value })}
            options={[["", t("admin.users.all")], ...[...GRANTABLE, "employer" as const].map((r): [string, string] => [r, roleName(r)])]}
          />
        </div>
        <div className="basis-44">
          <Select
            label={t("admin.users.state")}
            value={list.value("status")}
            onChange={(e) => list.setFilter({ status: e.target.value })}
            options={[["", t("admin.users.all")], ["active", t("admin.status.active")], ["disabled", t("admin.status.disabled")]]}
          />
        </div>
        <ExportButton path="/admin/users.xlsx" params={{ q: list.value("q"), role: list.value("role"), status: list.value("status") }} fileName="tai-khoan.xlsx" />
        <Button look="cta" onClick={() => setCreating(true)}>
          {t("admin.users.create")}
        </Button>
      </div>
      <p role="status" className={notice ? "font-semibold text-ok" : "sr-only"}>
        {notice}
      </p>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          <ListFrame list={list}>
            <DataTable
              label={t("admin.users.title")}
              columns={columns}
              rows={list.rows}
              rowKey={(u) => u.id}
              error={list.error}
              onRetry={list.refetch}
              empty={{
                title: t("admin.users.empty"),
                hint: t("admin.users.emptyHint"),
                action: list.filtered ? <Button onClick={() => list.setFilter({ q: null, role: null, status: null })}>{t("list.clear")}</Button> : undefined,
              }}
              selected={picked}
              onSelect={(u) => select(u.id)}
              detail={<div className="lg:hidden">{detail}</div>}
            />
          </ListFrame>
          <Pager list={list} />
        </div>
        <aside className="hidden rounded-dialog bg-paper p-4 lg:block" aria-label={t("admin.detail")}>
          {selected ? (
            <>
              <h2 className="text-section break-words">{selected.fullName}</h2>
              <p className="break-words text-muted">{selected.email}</p>
              <p className="py-2">{roleList(selected.roles)}</p>
              {detail}
            </>
          ) : (
            <p className="text-muted">{t("admin.detail.pick")}</p>
          )}
        </aside>
      </div>
      <CreateUserDialog
        open={creating}
        onClose={() => setCreating(false)}
        onDone={(user) => {
          setCreating(false);
          setNotice(t("admin.created", { email: user.email }));
        }}
      />
    </div>
  );
}
