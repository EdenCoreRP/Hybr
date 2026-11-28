import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { DocumentDetail, RoleDetail } from "@hybris/shared";
import { DocumentEditor } from "@/components/database/DocumentEditor";
import { AccessDenied, PageHeader } from "@/components/ui/Layout";
import { loadOrNull, requireSession } from "@/lib/server";

export const metadata: Metadata = { title: "Modifica documento" };

export default async function EditDocumentPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const [d, roles] = await Promise.all([loadOrNull<DocumentDetail>(`/database/documents/${encodeURIComponent(id)}`), loadOrNull<RoleDetail[]>("/roles")]);
  if (!d) notFound();
  if (!d.canEdit) return <AccessDenied what="modificare questo documento" />;
  const crumbs: Array<{ label: string; href?: string }> = [{ label: "Database", href: "/database" }, { label: "Documenti", href: "/database/documenti" }];
  for (const p of d.path) crumbs.push({ label: p.name, href: `/database/documenti?folder=${p.id}` });
  crumbs.push({ label: d.title, href: `/database/documenti/${d.id}` }, { label: "Modifica" });
  return (
    <div>
      <PageHeader crumbs={crumbs} title="Modifica documento" />
      <DocumentEditor folderId={d.folderId} grades={(roles ?? []).filter((r) => r.kind === "GRADE")} initial={d} />
    </div>
  );
}
