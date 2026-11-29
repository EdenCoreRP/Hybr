import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, FolderOpen } from "lucide-react";
import type { MotiveItem, MotivePlayerFolder, Paginated } from "@hybris/shared";
import { SeverityCounter } from "@/components/database/badges";
import { SkinModel } from "@/components/minecraft/SkinModel";
import { Chip } from "@/components/ui/Chip";
import { AccessDenied, EmptyState, PageHeader } from "@/components/ui/Layout";
import { Pagination } from "@/components/ui/Pagination";
import { RelativeTime } from "@/components/ui/RelativeTime";
import { SearchBox } from "@/components/ui/SearchBox";
import { SEVERITIES, SEVERITY_COLOR, SEVERITY_LABEL } from "@/lib/labels";
import { loadMemberOptions } from "@/lib/members";
import { firstParam, loadOrNull, query, requireSession } from "@/lib/server";
import { withParams } from "@/lib/url";
import { MotivesView } from "./MotivesView";

export const metadata: Metadata = { title: "Motivi" };

type SP = Promise<Record<string, string | string[] | undefined>>;

/** A player's folder: head, name, how many motives (and how many still free), by severity. */
function Folder({ f }: { f: MotivePlayerFolder }) {
  return (
    <Link href={`/database/motivi?target=${encodeURIComponent(f.target.nickname)}`} className="glass group flex h-full flex-col p-4 transition-[transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-blood-bright/40">
      <div className="flex items-center gap-3">
        <SkinModel uuid={f.target.uuid} name={f.target.nickname} width={52} height={52} framing="head" className="shrink-0 rounded-[14px] border border-line bg-white/[0.04]" />
        <div className="min-w-0">
          <p className="truncate text-[15px] font-black tracking-tight">{f.target.nickname}</p>
          <p className="text-[12px] text-bone/45">
            {f.total} {f.total === 1 ? "motivo" : "motivi"} · <span className={f.free > 0 ? "text-bone/80" : ""}>{f.free} {f.free === 1 ? "libero" : "liberi"}</span>
          </p>
        </div>
        <FolderOpen className="ml-auto h-4 w-4 shrink-0 text-bone/25 transition-colors group-hover:text-blood-bright" />
      </div>
      <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-3">
        <SeverityCounter counts={f.bySeverity} />
        <span className="text-[11px] text-bone/35">
          <RelativeTime iso={f.lastAt} />
        </span>
      </div>
    </Link>
  );
}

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
  const base = "/database/motivi";
  const canCreate = session.permissions.includes("motives.write");
  // Without a player or a search, the page is the list of player folders.
  const folders = !params.target && !params.q;

  const [data, players, members] = await Promise.all([
    folders ? Promise.resolve(null) : loadOrNull<Paginated<MotiveItem>>(`/database/motives${query({ ...params, page, pageSize: 25 })}`),
    folders ? loadOrNull<MotivePlayerFolder[]>("/database/motives/players") : Promise.resolve(null),
    loadMemberOptions(),
  ]);
  if (folders ? !players : !data) return <AccessDenied what="i motivi" />;

  return (
    <div>
      <PageHeader
        crumbs={[{ label: "Database", href: "/database" }, ...(params.target ? [{ label: "Motivi", href: base }, { label: params.target }] : [{ label: "Motivi" }])]}
        title={params.target ?? "Motivi"}
        description={params.target ? `Tutti i motivi raccolti su ${params.target}.` : "Una cartella per ogni giocatore: chi ha preso i motivi, gravità, prova video e richiesta in cui sono stati usati."}
      />

      <div className="glass mb-5 flex flex-col gap-3 p-3">
        <SearchBox placeholder="Cerca per giocatore, motivo o codice (MOT-0001)" />
        {!folders && (
          <div className="flex flex-wrap items-center gap-2">
            {params.target && (
              <Link href={base} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-white/[0.03] px-3.5 text-[12.5px] font-semibold text-bone/75 transition-colors hover:text-bone">
                <ChevronLeft className="h-3.5 w-3.5" /> Tutti i giocatori
              </Link>
            )}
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
          </div>
        )}
      </div>

      {folders ? (
        <>
          <MotivesView items={[]} members={members} canCreate={canCreate} filtered={false} showList={false} />
          {players!.length === 0 ? (
            <EmptyState icon={<FolderOpen />} title="Nessun motivo registrato." description="Ogni giocatore con almeno un motivo avrà qui la sua cartella." />
          ) : (
            <ul className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {players!.map((f) => (
                <li key={f.target.nickname}>
                  <Folder f={f} />
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <>
          <MotivesView items={data!.items} members={members} canCreate={canCreate} filtered={Boolean(params.q || params.severity || params.usage)} defaultTarget={params.target} />
          <Pagination page={data!.page} pageSize={data!.pageSize} total={data!.total} basePath={base} params={params} />
        </>
      )}
    </div>
  );
}
