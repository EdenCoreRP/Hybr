import type { Metadata } from "next";
import Link from "next/link";
import { FileText, Folder, FolderOpen, Lock, Pin } from "lucide-react";
import type { FolderListing } from "@hybris/shared";
import { SkinHead } from "@/components/minecraft/SkinHead";
import { AccessDenied, EmptyState, PageHeader } from "@/components/ui/Layout";
import { RelativeTime } from "@/components/ui/RelativeTime";
import { SearchBox } from "@/components/ui/SearchBox";
import { firstParam, loadOrNull, query, requireSession } from "@/lib/server";
import { FolderMenu, FolderToolbar } from "./FolderActions";

export const metadata: Metadata = { title: "Documenti" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function DocumentsPage({ searchParams }: { searchParams: SP }) {
  const session = await requireSession();
  const sp = await searchParams;
  const folderId = firstParam(sp.folder);
  const q = firstParam(sp.q);
  const data = await loadOrNull<FolderListing>(`/database/folders${query({ folderId, q })}`);
  if (!data) return folderId ? <EmptyState title="Cartella non trovata." /> : <AccessDenied what="i documenti" />;
  const canWrite = session.permissions.includes("documents.write");

  const crumbs = [{ label: "Database", href: "/database" }, { label: "Documenti", href: data.path.length > 0 ? "/database/documenti" : undefined }];
  data.path.forEach((p, i) => crumbs.push({ label: p.name, href: i < data.path.length - 1 ? `/database/documenti?folder=${p.id}` : undefined }));

  return (
    <div>
      <PageHeader crumbs={crumbs} title={data.folder?.name ?? "Documenti"} description={data.folder ? undefined : "Archivio interno organizzato in cartelle."} actions={data.folder?.canEdit ? <FolderMenu folder={data.folder} /> : undefined} />

      <div className="glass mb-6 flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
        <SearchBox placeholder="Cerca nei titoli e nel testo dei documenti" />
        {canWrite && !data.search && <FolderToolbar parentId={data.folder?.id ?? null} />}
      </div>

      {data.search !== null && (
        <p className="mb-4 text-[13px] text-bone/50">
          {data.documents.length} risultati per «<span className="font-semibold text-bone">{data.search}</span>»
        </p>
      )}

      {data.folders.length > 0 && (
        <div className="stagger mb-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {data.folders.map((f) => (
            <Link key={f.id} href={`/database/documenti?folder=${f.id}`} className="glass group flex flex-col gap-3 px-4 py-4 transition-[transform,border-color] hover:-translate-y-0.5 hover:border-blood-bright/40">
              <span className="relative">
                <Folder className="h-9 w-9 fill-blood/30 text-blood-bright/80 transition-opacity group-hover:opacity-0" strokeWidth={1.5} />
                <FolderOpen className="absolute inset-0 h-9 w-9 fill-blood/30 text-blood-bright opacity-0 transition-opacity group-hover:opacity-100" strokeWidth={1.5} />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[14px] font-bold">{f.name}</span>
                <span className="mt-0.5 block text-[11.5px] text-bone/40">
                  {f.documentCount} doc{f.folderCount > 0 ? ` · ${f.folderCount} cartelle` : ""}
                </span>
              </span>
            </Link>
          ))}
        </div>
      )}

      {data.documents.length === 0 && data.folders.length === 0 ? (
        <EmptyState icon={<FolderOpen />} title={data.search ? "Nessun documento trovato." : "Questa cartella è vuota."} description={canWrite && !data.search ? "Crea una cartella o un documento." : undefined} />
      ) : (
        data.documents.length > 0 && (
          <ul className="glass stagger divide-y divide-line">
            {data.documents.map((d) => (
              <li key={d.id}>
                <Link href={`/database/documenti/${d.id}`} className="flex items-start gap-4 px-5 py-4 transition-colors hover:bg-white/[0.025]">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] border border-line bg-white/[0.03]">
                    <FileText className="h-[18px] w-[18px] text-bone/60" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-[14.5px] font-bold">{d.title}</span>
                      {d.pinned && <Pin className="h-3.5 w-3.5 shrink-0 text-blood-bright" aria-label="Fissato" />}
                      {d.audienceRank !== null && <Lock className="h-3.5 w-3.5 shrink-0 text-bone/40" aria-label="Visibilità limitata" />}
                    </span>
                    <span className="mt-0.5 line-clamp-1 block text-[12.5px] text-bone/45">{d.excerpt}</span>
                  </span>
                  <span className="hidden shrink-0 items-center gap-2 text-[11.5px] text-bone/40 sm:flex">
                    {d.author && <SkinHead uuid={d.author.minecraftUuid} name={d.author.displayName} size={22} round />}
                    <RelativeTime iso={d.updatedAt} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )
      )}
    </div>
  );
}
