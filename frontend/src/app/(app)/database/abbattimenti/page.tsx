import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Crosshair, Plus } from "lucide-react";
import type { ActionStatus, KillRecordSummary, Paginated } from "@hybris/shared";
import { ExpiryPill, KindLabel, SeverityCounter, StatusPill } from "@/components/database/badges";
import { SkinHead } from "@/components/minecraft/SkinHead";
import { SkinModel } from "@/components/minecraft/SkinModel";
import { buttonClass } from "@/components/ui/Button";
import { AccessDenied, EmptyState, PageHeader, StatTile } from "@/components/ui/Layout";
import { Pagination } from "@/components/ui/Pagination";
import { RelativeTime } from "@/components/ui/RelativeTime";
import { SearchBox } from "@/components/ui/SearchBox";
import { ACTION_STATUS_COLOR } from "@/lib/labels";
import { firstParam, loadOrNull, query, requireSession } from "@/lib/server";
import { withParams } from "@/lib/url";

export const metadata: Metadata = { title: "Abbattimenti" };

type SP = Promise<Record<string, string | string[] | undefined>>;
const STATUSES: Array<{ s: ActionStatus; label: string }> = [
  { s: "DA_VALUTARE", label: "Da valutare" },
  { s: "IN_ESECUZIONE", label: "In esecuzione" },
  { s: "APPROVATA", label: "Approvate" },
  { s: "ANNULLATA", label: "Annullate" },
];

export default async function KillsPage({ searchParams }: { searchParams: SP }) {
  const session = await requireSession();
  const sp = await searchParams;
  const params = { q: firstParam(sp.q), status: firstParam(sp.status) };
  const page = Math.max(1, Number(firstParam(sp.page) ?? "1") || 1);
  const data = await loadOrNull<Paginated<KillRecordSummary> & { counts: Record<ActionStatus, number> }>(`/database/kills${query({ ...params, page, pageSize: 20 })}`);
  if (!data) return <AccessDenied what="gli abbattimenti" />;
  const total = Object.values(data.counts).reduce((a, b) => a + b, 0);

  return (
    <div>
      <PageHeader
        crumbs={[{ label: "Database", href: "/database" }, { label: "Abbattimenti" }]}
        title="Abbattimenti"
        description="Richieste inviate con i motivi raccolti sul giocatore. Lo stato segue la decisione presa sul forum."
        actions={
          session.permissions.includes("kills.write") ? (
            <Link href="/database/abbattimenti/nuovo" className={buttonClass("primary")}>
              <Plus className="h-4 w-4" /> Nuovo abbattimento
            </Link>
          ) : undefined
        }
      />

      <div className="stagger mb-6 grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:gap-3">
        <StatTile label="Tutte" value={total} active={!params.status} href={withParams("/database/abbattimenti", { q: params.q })} />
        {STATUSES.map(({ s, label }) => (
          <StatTile key={s} label={label} value={data.counts[s]} color={ACTION_STATUS_COLOR[s]} active={params.status === s} href={withParams("/database/abbattimenti", { q: params.q, status: s })} />
        ))}
      </div>

      <div className="glass mb-5 p-3">
        <SearchBox placeholder="Cerca per giocatore, nome RP o codice (ABT-0001)" />
      </div>

      {data.items.length === 0 ? (
        <EmptyState
          icon={<Crosshair />}
          title={params.q || params.status ? "Nessuna richiesta corrisponde ai filtri." : "Nessuna richiesta di abbattimento."}
          description={params.q || params.status ? "Modifica la ricerca o rimuovi i filtri." : "Le richieste nascono dai motivi raccolti su un giocatore."}
          action={
            session.permissions.includes("kills.write") && !params.q && !params.status ? (
              <Link href="/database/abbattimenti/nuovo" className={buttonClass("primary")}>
                <Plus className="h-4 w-4" /> Nuovo abbattimento
              </Link>
            ) : undefined
          }
        />
      ) : (
        <ul className="stagger grid gap-3">
          {data.items.map((k) => (
            <li key={k.id}>
              <Link
                href={`/database/abbattimenti/${k.id}`}
                className="glass group flex items-center gap-4 px-4 py-3.5 transition-[border-color,transform] hover:-translate-y-px hover:border-blood-bright/35 sm:px-5"
              >
                <SkinModel uuid={k.target.uuid} name={k.target.nickname} width={52} height={52} framing="head" className="shrink-0 rounded-full border-2 border-blood-bright/30 bg-white/[0.04]" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className="font-mono text-[11.5px] font-semibold text-blood-bright">{k.code}</span>
                    <KindLabel kind={k.kind} />
                  </div>
                  <p className="mt-0.5 truncate text-[16px] font-black tracking-tight">
                    {k.target.nickname}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-bone/45">
                    <span className="inline-flex items-center gap-2">
                      {k.motiveCount} motivi <SeverityCounter counts={k.bySeverity} hideZero />
                    </span>
                    {k.createdBy && <span>da {k.createdBy.displayName}</span>}
                    <RelativeTime iso={k.createdAt} />
                  </div>
                </div>
                {k.participants.length > 0 && (
                  <div className="hidden -space-x-2 md:flex">
                    {k.participants.slice(0, 4).map((p) => (
                      <SkinHead key={p.id} uuid={p.minecraftUuid} name={p.displayName} size={30} round className="ring-2 ring-[#111]" />
                    ))}
                    {k.participants.length > 4 && <span className="grid h-[30px] w-[30px] place-items-center rounded-full bg-white/10 text-[10.5px] font-bold ring-2 ring-[#111]">+{k.participants.length - 4}</span>}
                  </div>
                )}
                <span className="flex flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-2">
                  <ExpiryPill status={k.status} expiresAt={k.expiresAt} size="sm" />
                  <StatusPill status={k.status} />
                </span>
                <ChevronRight className="hidden h-4 w-4 text-bone/25 transition-colors group-hover:text-bone/60 sm:block" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath="/database/abbattimenti" params={params} />
    </div>
  );
}
