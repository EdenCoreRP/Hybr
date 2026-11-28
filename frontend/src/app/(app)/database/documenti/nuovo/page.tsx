import type { Metadata } from "next";
import type { FolderListing, RoleDetail } from "@hybris/shared";
import { DocumentEditor } from "@/components/database/DocumentEditor";
import { AccessDenied, PageHeader } from "@/components/ui/Layout";
import { firstParam, loadOrNull, query, requireSession } from "@/lib/server";

export const metadata: Metadata = { title: "Nuovo documento" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function NewDocumentPage({ searchParams }: { searchParams: SP }) {
  const session = await requireSession();
  if (!session.permissions.includes("documents.write")) return <AccessDenied what="creare documenti" />;
  const folderId = firstParam((await searchParams).folder) ?? null;
  const [listing, roles] = await Promise.all([
    folderId ? loadOrNull<FolderListing>(`/database/folders${query({ folderId })}`) : Promise.resolve(null),
    loadOrNull<RoleDetail[]>("/roles"),
  ]);
  const crumbs = [{ label: "Database", href: "/database" }, { label: "Documenti", href: "/database/documenti" }];
  for (const p of listing?.path ?? []) crumbs.push({ label: p.name, href: `/database/documenti?folder=${p.id}` });
  crumbs.push({ label: "Nuovo documento", href: "" });

  return (
    <div>
      <PageHeader crumbs={crumbs.map((c) => ({ label: c.label, href: c.href || undefined }))} title="Nuovo documento" />
      <DocumentEditor folderId={listing?.folder?.id ?? null} grades={(roles ?? []).filter((r) => r.kind === "GRADE")} />
    </div>
  );
}
