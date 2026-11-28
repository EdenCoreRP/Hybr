import type { Metadata } from "next";
import { KillForm } from "@/components/database/KillForm";
import { AccessDenied, PageHeader } from "@/components/ui/Layout";
import { loadMemberOptions } from "@/lib/members";
import { requireSession } from "@/lib/server";

export const metadata: Metadata = { title: "Nuovo abbattimento" };

export default async function NewKillPage() {
  const session = await requireSession();
  if (!session.permissions.includes("kills.write")) return <AccessDenied what="inviare richieste di abbattimento" />;
  const members = await loadMemberOptions();
  return (
    <div>
      <PageHeader
        crumbs={[{ label: "Database", href: "/database" }, { label: "Abbattimenti", href: "/database/abbattimenti" }, { label: "Nuova richiesta" }]}
        title="Nuovo abbattimento"
        description="Indica il giocatore, allega i motivi con le prove video e invia. La richiesta parte come «Da valutare»."
      />
      <KillForm members={members} />
    </div>
  );
}
