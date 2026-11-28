import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { KillRecordDetail } from "@hybris/shared";
import { KillForm } from "@/components/database/KillForm";
import { AccessDenied, PageHeader } from "@/components/ui/Layout";
import { loadMemberOptions } from "@/lib/members";
import { loadOrNull, requireSession } from "@/lib/server";

export const metadata: Metadata = { title: "Modifica richiesta" };

export default async function EditKillPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const [kill, members] = await Promise.all([loadOrNull<KillRecordDetail>(`/database/kills/${encodeURIComponent(id)}`), loadMemberOptions()]);
  if (!kill) notFound();
  if (!kill.canEdit) return <AccessDenied what="modificare questa richiesta" />;
  return (
    <div>
      <PageHeader
        crumbs={[{ label: "Database", href: "/database" }, { label: "Abbattimenti", href: "/database/abbattimenti" }, { label: kill.code, href: `/database/abbattimenti/${kill.id}` }, { label: "Modifica" }]}
        title={`Modifica ${kill.code}`}
      />
      <KillForm members={members} initial={kill} />
    </div>
  );
}
