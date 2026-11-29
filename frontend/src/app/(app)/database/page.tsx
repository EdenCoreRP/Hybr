import type { Metadata } from "next";
import { Crosshair, FileText, FileWarning } from "lucide-react";
import type { DatabaseOverview } from "@hybris/shared";
import { StatusPill } from "@/components/database/badges";
import { FolderCard } from "@/components/database/FolderCard";
import { AccessDenied, PageHeader } from "@/components/ui/Layout";
import { RelativeTime } from "@/components/ui/RelativeTime";
import { loadOrNull, requireSession } from "@/lib/server";

export const metadata: Metadata = { title: "Database" };

export default async function DatabasePage() {
  await requireSession();
  const o = await loadOrNull<DatabaseOverview>("/database/overview");
  if (!o) return <AccessDenied what="il database" />;
  const open = o.kills.byStatus.DA_VALUTARE + o.kills.byStatus.IN_ESECUZIONE;

  return (
    <div>
      <PageHeader eyebrow="Archivio riservato" title="Database" description="Richieste di abbattimento, motivi raccolti sui giocatori e documenti interni." />
      <div className="stagger grid gap-6 md:grid-cols-3">
        <FolderCard
          href="/database/abbattimenti"
          title="Abbattimenti"
          icon={<Crosshair />}
          count={o.kills.total}
          countLabel="richieste"
          meta={o.kills.lastAt ? <>Ultima <RelativeTime iso={o.kills.lastAt} /></> : "Nessuna richiesta"}
        >
          <span className="flex flex-wrap gap-1.5">
            <StatusPill status="DA_VALUTARE" size="sm" />
            <span className="text-[11.5px] font-bold text-bone/60">{o.kills.byStatus.DA_VALUTARE}</span>
            <StatusPill status="IN_ESECUZIONE" size="sm" />
            <span className="text-[11.5px] font-bold text-bone/60">{o.kills.byStatus.IN_ESECUZIONE}</span>
          </span>
          <span className="mt-2 block text-[11.5px] text-bone/40">{open} aperte · {o.kills.byStatus.APPROVATA} approvate</span>
        </FolderCard>
        <FolderCard
          href="/database/motivi"
          title="Motivi"
          icon={<FileWarning />}
          count={o.motives.total}
          countLabel="registrati"
          accent="#8B0000"
          meta={o.motives.lastAt ? <>Ultimo <RelativeTime iso={o.motives.lastAt} /></> : "Nessun motivo"}
        >
          <span className="text-[12px] text-bone/55">
            <span className="font-bold text-bone">{o.motives.available}</span> liberi · {o.motives.total - o.motives.available} già usati
          </span>
        </FolderCard>
        <FolderCard
          href="/database/documenti"
          title="Documenti"
          icon={<FileText />}
          count={o.documents.total}
          countLabel="documenti"
          accent="#5C0000"
          meta={o.documents.lastAt ? <>Aggiornato <RelativeTime iso={o.documents.lastAt} /></> : "Nessun documento"}
        >
          <span className="text-[12px] text-bone/55">{o.documents.folders} cartelle</span>
        </FolderCard>
      </div>
    </div>
  );
}
