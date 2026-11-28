import type { Metadata } from "next";
import type { MotiveItem, Paginated } from "@hybris/shared";
import { Chip } from "@/components/ui/Chip";
import { AccessDenied, PageHeader } from "@/components/ui/Layout";
import { Pagination } from "@/components/ui/Pagination";
import { SearchBox } from "@/components/ui/SearchBox";
import { SEVERITIES, SEVERITY_COLOR, SEVERITY_LABEL } from "@/lib/labels";
import { loadMemberOptions } from "@/lib/members";
import { firstParam, loadOrNull, query, requireSession } from "@/lib/server";
import { withParams } from "@/lib/url";
import { MotivesView } from "./MotivesView";

export const metadata: Metadata = { title: "Motivi" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function MotivesPage({ searchParams }: { searchParams: SP }) {
  const session = await requireSession();
  const sp = await searchParams;
  const params = {
    q: firstParam(sp.q),
    severity: firstParam(sp.severity),
    usage: firstParam(sp.usage),
    target: firstParam(sp.target),
  };
  const page = Math.max(1, Number(firstParam(sp.page) ?? "1") || 1);
  const [data, members] = await Promise.all([
    loadOrNull<Paginated<MotiveItem>>(`/database/motives${query({ ...params, page, pageSize: 25 })}`),
    loadMemberOptions(),
  ]);
  if (!data) return <AccessDenied what="i motivi" />;
  const base = "/database/motivi";

  return (
    <div>
      <PageHeader
        crumbs={[{ label: "Database", href: "/database" }, { label: "Motivi" }]}
        title="Motivi"
        description="Motivi raccolti sui giocatori: chi li ha presi, gravità, prova video e richiesta in cui sono stati usati."
      />

      <div className="glass mb-5 flex flex-col gap-3 p-3">
        <SearchBox placeholder="Cerca per giocatore, motivo o codice (MOT-0001)" />
        <div className="flex flex-wrap items-center gap-2">
          <Chip href={withParams(base, { ...params, severity: undefined, page: undefined })} active={!params.severity}>
            Tutte le gravità
          </Chip>
          {SEVERITIES.map((s) => (
            <Chip key={s} href={withParams(base, { ...params, severity: s, page: undefined })} active={params.severity === s} color={SEVERITY_COLOR[s]}>
              {SEVERITY_LABEL[s]}
            </Chip>
          ))}
          <span className="mx-1 hidden h-6 w-px bg-line sm:block" aria-hidden="true" />
          <Chip href={withParams(base, { ...params, usage: undefined, page: undefined })} active={!params.usage}>
            Tutti
          </Chip>
          <Chip href={withParams(base, { ...params, usage: "available", page: undefined })} active={params.usage === "available"}>
            Liberi
          </Chip>
          <Chip href={withParams(base, { ...params, usage: "used", page: undefined })} active={params.usage === "used"}>
            Già usati
          </Chip>
          {params.target && (
            <Chip href={withParams(base, { ...params, target: undefined, page: undefined })} active>
              Giocatore: {params.target} ✕
            </Chip>
          )}
        </div>
      </div>

      <MotivesView items={data.items} members={members} canCreate={session.permissions.includes("motives.write")} filtered={Boolean(params.q || params.severity || params.usage || params.target)} />
      <Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath={base} params={params} />
    </div>
  );
}
