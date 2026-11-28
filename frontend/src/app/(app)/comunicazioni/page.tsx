import type { Metadata } from "next";
import type { Announcement, Paginated, RoleDetail } from "@hybris/shared";
import { Chip } from "@/components/ui/Chip";
import { AccessDenied, PageHeader } from "@/components/ui/Layout";
import { Pagination } from "@/components/ui/Pagination";
import { KIND_LABEL } from "@/lib/labels";
import { firstParam, loadOrNull, query, requireSession } from "@/lib/server";
import { withParams } from "@/lib/url";
import { AnnouncementsBoard } from "./AnnouncementsBoard";

export const metadata: Metadata = { title: "Comunicazioni" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function AnnouncementsPage({ searchParams }: { searchParams: SP }) {
  const session = await requireSession();
  const sp = await searchParams;
  const kind = firstParam(sp.kind);
  const page = Math.max(1, Number(firstParam(sp.page) ?? "1") || 1);
  const [data, roles] = await Promise.all([
    loadOrNull<Paginated<Announcement>>(`/announcements${query({ kind, page, pageSize: 15 })}`),
    loadOrNull<RoleDetail[]>("/roles"),
  ]);
  if (!data) return <AccessDenied what="le comunicazioni" />;
  const base = "/comunicazioni";

  return (
    <div>
      <PageHeader eyebrow="Bacheca interna" title="Comunicazioni" description="Comunicazioni ufficiali, avvisi e annunci dell'organizzazione." />
      <div className="mb-6 flex flex-wrap gap-2">
        <Chip href={base} active={!kind}>
          Tutte
        </Chip>
        {(["OFFICIAL", "ALERT", "NEWS"] as const).map((k) => (
          <Chip key={k} href={withParams(base, { kind: k })} active={kind === k} color={k === "ALERT" ? "#E5383B" : k === "OFFICIAL" ? "#E5E5E5" : "#8A8A8A"}>
            {KIND_LABEL[k]}
          </Chip>
        ))}
      </div>
      <AnnouncementsBoard
        items={data.items}
        grades={(roles ?? []).filter((r) => r.kind === "GRADE")}
        canWrite={session.permissions.includes("announcements.write")}
        canManage={session.permissions.includes("announcements.manage")}
      />
      <Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath={base} params={{ kind }} />
    </div>
  );
}
