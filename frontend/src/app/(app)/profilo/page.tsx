import type { Metadata } from "next";
import { TriangleAlert } from "lucide-react";
import type { ActiveSession, IntegrationTokenItem, LinkStatus, MemberProfile } from "@hybris/shared";
import { SkinViewer } from "@/components/minecraft/SkinViewer";
import { GradeBadge, Pill, WarnBadge } from "@/components/ui/Badge";
import { KeyValue, PageHeader, Section } from "@/components/ui/Layout";
import { TelegramLink } from "@/components/ui/TelegramLink";
import { formatDate, formatDateTime } from "@/lib/format";
import { loadOrNull, requireSession } from "@/lib/server";
import { ExtensionSetup } from "./ExtensionSetup";
import { MinecraftLink, PasswordForm, ProfileForm, SessionsList, TwoFactor } from "./ProfileForms";

export const metadata: Metadata = { title: "Profilo" };

export default async function ProfilePage() {
  const session = await requireSession();
  const canExtension = session.permissions.includes("kills.write");
  const [p, sessions, mc, tokens] = await Promise.all([
    loadOrNull<MemberProfile>("/me/profile"),
    loadOrNull<ActiveSession[]>("/me/sessions"),
    loadOrNull<LinkStatus>("/me/minecraft"),
    canExtension ? loadOrNull<IntegrationTokenItem[]>("/me/tokens") : Promise.resolve(null),
  ]);
  if (!p) throw new Error("Profilo non disponibile");
  const activeWarns = p.warns.filter((w) => !w.revokedAt);

  return (
    <div>
      <PageHeader eyebrow="Il tuo account" title="Profilo" />

      <section className="glass relative animate-rise overflow-hidden p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-blood/20 blur-3xl" aria-hidden="true" />
        <div className="relative grid gap-8 lg:grid-cols-[auto_minmax(0,1fr)_300px] lg:items-center">
          <div className="justify-self-center">
            <SkinViewer uuid={p.minecraft?.uuid} name={p.minecraft?.nickname ?? p.displayName} height={270} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap gap-2">
              <GradeBadge grade={p.grade} />
              <WarnBadge count={p.activeWarns} />
              {p.assignments.map((a) => (
                <Pill key={a.id} color={a.color}>
                  {a.name}
                </Pill>
              ))}
            </div>
            <h2 className="mt-4 truncate text-[36px] font-black leading-none tracking-[-0.03em] sm:text-[46px]">{p.displayName}</h2>
            <div className="mt-3">
              {p.telegram ? (
                <TelegramLink handle={p.telegram} />
              ) : (
                <a href="#dati" className="text-[12.5px] font-semibold text-bone/45 hover:text-bone">
                  + Aggiungi il tuo Telegram
                </a>
              )}
            </div>
          </div>
          <dl className="rounded-[14px] border border-line bg-black/20 px-4 py-2">
            <KeyValue label="Ingresso">{formatDate(p.joinedAt)}</KeyValue>
            <KeyValue label="Minecraft">{p.minecraft?.nickname ?? "Non collegato"}</KeyValue>
            <KeyValue label="Verifica in due passaggi">{p.totpEnabled ? "Attiva" : "Non attiva"}</KeyValue>
          </dl>
        </div>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {activeWarns.length > 0 && (
          <Section title={`Warn attivi · ${activeWarns.length}`} className="scroll-mt-24 lg:col-span-2" bodyClassName="px-5 pb-5">
            <div id="warn" />
            <ul className="stagger grid gap-2 sm:grid-cols-2">
              {activeWarns.map((w) => (
                <li key={w.id} className="flex items-center gap-3 rounded-[12px] border border-[#E0A030]/30 bg-[#E0A030]/[0.07] px-3.5 py-3">
                  <TriangleAlert className="h-4 w-4 shrink-0 text-[#f0c060]" />
                  <div>
                    <p className="text-[13.5px] font-semibold">Inattività</p>
                    <p className="text-[11.5px] text-bone/45">
                      {formatDateTime(w.createdAt)}
                      {w.issuedBy && ` · da ${w.issuedBy.displayName}`}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </Section>
        )}
        {tokens && (
          <Section title="Estensione forum" className="scroll-mt-24 lg:col-span-2" bodyClassName="px-5 pb-5">
            <div id="estensione" />
            <div id="collega" />
            <ExtensionSetup tokens={tokens} />
          </Section>
        )}
        <Section title="Dati personali" bodyClassName="px-5 pb-5" className="scroll-mt-24">
          <div id="dati" />
          <ProfileForm displayName={p.displayName} about={p.about} telegram={p.telegram} />
        </Section>
        <Section title="Account Minecraft" bodyClassName="px-5 pb-5" className="scroll-mt-24">
          <div id="minecraft" />
          {mc && <MinecraftLink status={mc} canSelfUnlink={session.permissions.includes("minecraft.self_unlink")} />}
        </Section>
        <Section title="Password" bodyClassName="px-5 pb-5">
          <PasswordForm username={p.username} />
        </Section>
        <Section title="Verifica in due passaggi" bodyClassName="px-5 pb-5">
          <TwoFactor enabled={p.totpEnabled} />
        </Section>
        <Section title="Sessioni attive" className="lg:col-span-2" bodyClassName="px-5 pb-5">
          <SessionsList sessions={sessions ?? []} />
        </Section>
      </div>
    </div>
  );
}
