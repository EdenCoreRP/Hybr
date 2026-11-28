import type { Metadata } from "next";
import type { ActiveSession, AuditEntry, LinkStatus, LoginRecord, MemberProfile, Paginated } from "@hybris/shared";
import { ActivityList, LoginList } from "@/components/feeds";
import { SkinViewer } from "@/components/minecraft/SkinViewer";
import { GradeBadge, Pill } from "@/components/ui/Badge";
import { KeyValue, PageHeader, Section } from "@/components/ui/Layout";
import { formatDate } from "@/lib/format";
import { loadOrNull, requireSession } from "@/lib/server";
import { MinecraftLink, PasswordForm, ProfileForm, SessionsList, TwoFactor } from "./ProfileForms";

export const metadata: Metadata = { title: "Profilo" };

export default async function ProfilePage() {
  const session = await requireSession();
  const [p, sessions, mc, logins, activity] = await Promise.all([
    loadOrNull<MemberProfile>("/me/profile"),
    loadOrNull<ActiveSession[]>("/me/sessions"),
    loadOrNull<LinkStatus>("/me/minecraft"),
    loadOrNull<LoginRecord[]>("/me/logins"),
    loadOrNull<Paginated<AuditEntry>>("/me/activity?pageSize=15"),
  ]);
  if (!p) throw new Error("Profilo non disponibile");

  return (
    <div>
      <PageHeader eyebrow="Il tuo account" title="Profilo" />

      <section className="glass relative overflow-hidden p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-blood/20 blur-3xl" aria-hidden="true" />
        <div className="relative grid gap-8 lg:grid-cols-[auto_minmax(0,1fr)_320px] lg:items-center">
          <div className="justify-self-center">
            <SkinViewer uuid={p.minecraft?.uuid} height={270} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap gap-2">
              <GradeBadge grade={p.grade} />
              {p.assignments.map((a) => (
                <Pill key={a.id} color={a.color}>
                  {a.name}
                </Pill>
              ))}
            </div>
            <h2 className="mt-4 truncate text-[36px] font-black leading-none tracking-[-0.03em] sm:text-[46px]">{p.displayName}</h2>
            <p className="mt-2 font-mono text-[13px] text-bone/45">@{p.username}</p>
          </div>
          <dl className="rounded-[14px] border border-line bg-black/20 px-4 py-2">
            <KeyValue label="Ingresso">{formatDate(p.joinedAt)}</KeyValue>
            <KeyValue label="Stato">{p.status === "ACTIVE" ? "Attivo" : p.status}</KeyValue>
            <KeyValue label="Minecraft">{p.minecraft?.nickname ?? "Non collegato"}</KeyValue>
            <KeyValue label="2FA">{p.totpEnabled ? "Attiva" : "Non attiva"}</KeyValue>
            <KeyValue label="Permessi">{p.effectivePermissions?.length ?? 0}</KeyValue>
          </dl>
        </div>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Section title="Dati personali" bodyClassName="px-5 pb-5">
          <ProfileForm displayName={p.displayName} about={p.about} />
        </Section>
        <Section title="Account Minecraft" bodyClassName="px-5 pb-5" className="scroll-mt-24">
          <div id="minecraft" />
          {mc && <MinecraftLink status={mc} canSelfUnlink={session.permissions.includes("minecraft.self_unlink")} />}
        </Section>
        <Section title="Password" bodyClassName="px-5 pb-5">
          <PasswordForm username={p.username} />
        </Section>
        <Section title="Autenticazione a due fattori" bodyClassName="px-5 pb-5">
          <TwoFactor enabled={p.totpEnabled} />
        </Section>
        <Section title="Sessioni attive" className="lg:col-span-2" bodyClassName="px-5 pb-5">
          <SessionsList sessions={sessions ?? []} />
        </Section>
        <Section title="Ultimi accessi">
          <LoginList items={logins ?? []} />
        </Section>
        <Section title="La tua attività">
          <ActivityList items={activity?.items ?? []} />
        </Section>
      </div>
    </div>
  );
}
