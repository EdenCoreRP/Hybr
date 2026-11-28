import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Crosshair, FileWarning, Link2 } from "lucide-react";
import type { ActionStatus, DashboardData, DatabaseOverview } from "@hybris/shared";
import { StatusPill } from "@/components/database/badges";
import { ActivityList, AnnouncementPreview, LoginList } from "@/components/feeds";
import { SkinViewer } from "@/components/minecraft/SkinViewer";
import { GradeBadge } from "@/components/ui/Badge";
import { buttonClass } from "@/components/ui/Button";
import { AccessDenied, Section, StatRing } from "@/components/ui/Layout";
import { RelativeTime } from "@/components/ui/RelativeTime";
import { NOTIFICATION_LABEL } from "@/lib/labels";
import { loadOrNull, requireSession } from "@/lib/server";

export const metadata: Metadata = { title: "Dashboard" };

const linkCls = "inline-flex items-center gap-1 text-[12px] font-semibold text-bone/45 transition-colors hover:text-bone";
const OPEN: ActionStatus[] = ["DA_VALUTARE", "IN_ESECUZIONE"];

export default async function DashboardPage() {
  const session = await requireSession();
  const can = (k: string) => session.permissions.includes(k as never);
  const [data, db] = await Promise.all([
    loadOrNull<DashboardData>("/dashboard"),
    can("database.read") ? loadOrNull<DatabaseOverview>("/database/overview") : Promise.resolve(null),
  ]);
  if (!data) return <AccessDenied what="la dashboard" />;
  const me = session.user;
  const open = db ? OPEN.reduce((n, s) => n + db.kills.byStatus[s], 0) : 0;

  return (
    <div className="space-y-8">
      <section className="glass relative overflow-hidden px-6 py-8 sm:px-10 sm:py-10">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-blood/25 blur-3xl" aria-hidden="true" />
        <div className="relative grid gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <GradeBadge grade={me.grade} />
              {me.minecraft ? (
                <span className="rounded-full border border-line bg-white/[0.03] px-2.5 py-1 font-mono text-[11.5px] text-bone/60">{me.minecraft.nickname}</span>
              ) : (
                <Link href="/profilo#minecraft" className="inline-flex items-center gap-1.5 rounded-full border border-blood-bright/40 bg-blood-bright/10 px-2.5 py-1 text-[11.5px] font-semibold text-[#ff6b74]">
                  <Link2 className="h-3 w-3" /> Account Minecraft non collegato
                </Link>
              )}
            </div>
            <h1 className="mt-5 text-[40px] font-black leading-[1.02] tracking-[-0.03em] sm:text-[60px]">
              {data.welcome.replace(/\.$/, "")},
              <br />
              <span className="text-blood-gradient">{me.displayName}.</span>
            </h1>
            <p className="mt-4 max-w-xl text-[14.5px] text-bone/55">Il portale riservato dell&apos;organizzazione. Ogni operazione è registrata.</p>
            {(can("kills.write") || can("motives.write")) && (
              <div className="mt-6 flex flex-wrap gap-2.5">
                {can("kills.write") && (
                  <Link href="/database/abbattimenti/nuovo" className={buttonClass("primary", "lg")}>
                    <Crosshair className="h-4 w-4" /> Nuovo abbattimento
                  </Link>
                )}
                {can("motives.write") && (
                  <Link href="/database/motivi?nuovo=1" className={buttonClass("secondary", "lg")}>
                    <FileWarning className="h-4 w-4" /> Registra motivo
                  </Link>
                )}
              </div>
            )}
            <div className="mt-8 flex flex-wrap gap-4 sm:gap-6">
              <StatRing value={data.stats.totalMembers} max={Math.max(data.stats.totalMembers, 1)} label="Membri attivi" />
              <StatRing value={data.stats.linkedMembers} max={Math.max(data.stats.totalMembers, 1)} label="Collegati a MC" />
              {db && <StatRing value={open} max={Math.max(db.kills.total, 1)} label="Richieste aperte" />}
              {db && <StatRing value={db.motives.available} max={Math.max(db.motives.total, 1)} label="Motivi liberi" />}
            </div>
          </div>
          <div className="hidden justify-self-center lg:block">
            <SkinViewer uuid={me.minecraft?.uuid} height={330} />
          </div>
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6">
          {db && (
            <Section
              title="Abbattimenti"
              action={
                <Link href="/database/abbattimenti" className={linkCls}>
                  Apri <ArrowUpRight className="h-3 w-3" />
                </Link>
              }
              bodyClassName="px-5 pb-5"
            >
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(["DA_VALUTARE", "IN_ESECUZIONE", "APPROVATA", "ANNULLATA"] as const).map((s) => (
                  <Link
                    key={s}
                    href={`/database/abbattimenti?status=${s}`}
                    className="rounded-[12px] border border-line bg-white/[0.02] px-4 py-3.5 transition-colors hover:border-line-strong hover:bg-white/[0.04]"
                  >
                    <span className="block text-[26px] font-black leading-none tabular-nums">{db.kills.byStatus[s]}</span>
                    <span className="mt-2.5 block">
                      <StatusPill status={s} size="sm" />
                    </span>
                  </Link>
                ))}
              </div>
            </Section>
          )}

          {can("announcements.read") && (
            <Section
              title="Comunicazioni recenti"
              action={
                <Link href="/comunicazioni" className={linkCls}>
                  Tutte <ArrowUpRight className="h-3 w-3" />
                </Link>
              }
            >
              {data.announcements.length === 0 ? (
                <p className="py-6 text-center text-[13px] text-bone/40">Nessuna comunicazione.</p>
              ) : (
                data.announcements.map((a) => <AnnouncementPreview key={a.id} a={a} />)
              )}
            </Section>
          )}

          {can("members.read") && (
            <Section
              title="Attività recenti"
              action={
                can("audit.read") ? (
                  <Link href="/attivita" className={linkCls}>
                    Registro completo <ArrowUpRight className="h-3 w-3" />
                  </Link>
                ) : undefined
              }
            >
              <ActivityList items={data.activity} />
            </Section>
          )}
        </div>

        <aside className="space-y-6">
          <Section title="Notifiche">
            {data.notifications.length === 0 ? (
              <p className="py-6 text-center text-[13px] text-bone/40">Nessuna notifica.</p>
            ) : (
              <ul>
                {data.notifications.map((n) => (
                  <li key={n.id} className="flex gap-3 border-b border-line py-3 last:border-b-0">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.readAt ? "bg-white/10" : "bg-blood-bright"}`} aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="eyebrow !text-[9.5px]">{NOTIFICATION_LABEL[n.kind]}</p>
                      {n.link ? (
                        <Link href={n.link} className={`mt-0.5 block text-[13px] font-medium hover:underline ${n.readAt ? "text-bone/55" : "text-bone"}`}>
                          {n.title}
                        </Link>
                      ) : (
                        <p className={`mt-0.5 text-[13px] font-medium ${n.readAt ? "text-bone/55" : "text-bone"}`}>{n.title}</p>
                      )}
                    </div>
                    <RelativeTime iso={n.createdAt} className="shrink-0 text-[11px] text-bone/35" />
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="I tuoi ultimi accessi">
            <LoginList items={data.myLogins} />
          </Section>

          {data.orgLogins && (
            <Section title="Accessi dei membri">
              <LoginList items={data.orgLogins} showUser />
            </Section>
          )}
        </aside>
      </div>
    </div>
  );
}
