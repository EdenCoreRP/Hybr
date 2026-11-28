import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Lock, Pin } from "lucide-react";
import type { DocumentDetail } from "@hybris/shared";
import { SkinHead } from "@/components/minecraft/SkinHead";
import { PageHeader } from "@/components/ui/Layout";
import { formatDateTime } from "@/lib/format";
import { loadOrNull, requireSession } from "@/lib/server";
import { DocumentActions } from "./DocumentActions";

export const metadata: Metadata = { title: "Documento" };

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const d = await loadOrNull<DocumentDetail>(`/database/documents/${encodeURIComponent(id)}`);
  if (!d) notFound();
  const crumbs: Array<{ label: string; href?: string }> = [{ label: "Database", href: "/database" }, { label: "Documenti", href: "/database/documenti" }];
  for (const p of d.path) crumbs.push({ label: p.name, href: `/database/documenti?folder=${p.id}` });

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader crumbs={crumbs} title={d.title} actions={d.canEdit ? <DocumentActions id={d.id} title={d.title} folderId={d.folderId} /> : undefined} />
      <article className="glass p-6 sm:p-9">
        <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line pb-5 text-[12.5px] text-bone/50">
          {d.author && (
            <span className="inline-flex items-center gap-2">
              <SkinHead uuid={d.author.minecraftUuid} name={d.author.displayName} size={26} round />
              <span className="font-semibold text-bone/80">{d.author.displayName}</span>
            </span>
          )}
          <span>Creato {formatDateTime(d.createdAt)}</span>
          {d.updatedBy && d.updatedAt !== d.createdAt && <span>Modificato da {d.updatedBy.displayName} · {formatDateTime(d.updatedAt)}</span>}
          {d.pinned && (
            <span className="inline-flex items-center gap-1 text-blood-bright">
              <Pin className="h-3.5 w-3.5" /> Fissato
            </span>
          )}
          {d.audienceRank !== null && (
            <span className="inline-flex items-center gap-1">
              <Lock className="h-3.5 w-3.5" /> Visibilità limitata
            </span>
          )}
        </div>
        <div className="whitespace-pre-wrap break-words text-[15px] leading-[1.75] text-bone/85">{d.body}</div>
      </article>
    </div>
  );
}
