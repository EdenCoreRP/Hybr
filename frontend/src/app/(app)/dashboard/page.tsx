import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Link2, Puzzle, TriangleAlert } from "lucide-react";
import type { DashboardData } from "@hybris/shared";
import { ExpiryPill, KindLabel, StatusPill } from "@/components/database/badges";
import { SkinModel } from "@/components/minecraft/SkinModel";
import { SkinViewer } from "@/components/minecraft/SkinViewer";
import { GradeBadge } from "@/components/ui/Badge";
import { AccessDenied, Section } from "@/components/ui/Layout";
import { StatRing } from "@/components/ui/Motion";
import { RelativeTime } from "@/components/ui/RelativeTime";
import { loadOrNull, requireSession } from "@/lib/server";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const session = await requireSession();
  const data = await loadOrNull<DashboardData>("/dashboard");
  if (!data) return <AccessDenied what="la dashboard" />;
  const me = session.user;
  const s = data.stats;

  return (
    <div className="space-y-6">
      <section className="glass relative animate-rise overflow-hidden px-6 py-8 sm:px-10 sm:py-10">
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
              {data.myWarns > 0 && (
                <Link href="/profilo#warn" className="inline-flex items-center gap-1.5 rounded-full border border-[#E0A030]/45 bg-[#E0A030]/12 px-2.5 py-1 text-[11.5px] font-semibold text-[#f0c060]">
                  <TriangleAlert className="h-3 w-3" /> {data.myWarns} warn attivi
                </Link>
              )}
            </div>
            <h1 className="mt-5 text-[40px] font-black leading-[1.02] tracking-[-0.03em] sm:text-[60px]">
              {data.welcome.replace(/\.$/, "")},
              <br />
              <span className="text-blood-gradient">{me.displayName}.</span>
            </h1>
            <div className="stagger mt-8 grid grid-cols-2 place-items-center gap-4 sm:flex sm:flex-wrap sm:gap-6">
              <StatRing value={s.members} max={Math.max(s.members, 1)} label="Membri" />
              <StatRing value={s.linked} max={Math.max(s.members, 1)} label="Su Minecraft" />
              {s.openKills !== null && <StatRing value={s.openKills} max={Math.max(s.openKills, 1)} label="Richieste aperte" />}
              {s.freeMotives !== null && <StatRing value={s.freeMotives} max={Math.max(s.freeMotives, 1)} label="Motivi liberi" />}
            </div>
          </div>
          <div className="hidden justify-self-center lg:block">
            <SkinViewer uuid={me.minecraft?.uuid} name={me.minecraft?.nickname ?? me.displayName} height={320} />
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        {data.recentKills && (
          <Section
            title="Ultime richieste"
            action={
              <Link href="/database/abbattimenti" className="inline-flex items-center gap-1 text-[12px] font-semibold text-bone/45 transition-colors hover:text-bone">
                Tutte <ArrowUpRight className="h-3 w-3" />
              </Link>
            }
            bodyClassName="px-3 pb-3"
          >
            {data.recentKills.length === 0 ? (
              <p className="px-2 py-8 text-center text-[13px] text-bone/40">Nessuna richiesta. Arriveranno dall&apos;estensione appena aprite i topic sul forum.</p>
            ) : (
              <ul className="stagger">
                {data.recentKills.map((k) => (
                  <li key={k.id}>
                    <Link href={`/database/abbattimenti/${k.id}`} className="group flex items-center gap-3 rounded-[12px] px-2 py-2 transition-colors hover:bg-white/[0.04]">
                      <SkinModel uuid={k.target.uuid} name={k.target.nickname} width={44} height={44} framing="head" className="shrink-0 rounded-full bg-white/[0.04]" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] font-bold">{k.target.nickname}</p>
                        <p className="flex items-center gap-2 overflow-hidden whitespace-nowrap text-[11.5px] text-bone/40">
                          <span className="font-mono text-blood-bright">{k.code}</span>
                          <KindLabel kind={k.kind} />
                          <span className="hidden sm:inline">
                            <RelativeTime iso={k.updatedAt} />
                          </span>
                        </p>
                      </div>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        <StatusPill status={k.status} size="sm" />
                        <ExpiryPill status={k.status} expiresAt={k.expiresAt} size="sm" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}

        {data.extension && (
          <section className="glass animate-rise p-5">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-[12px] border border-line bg-white/[0.04]">
                <Puzzle className="h-5 w-5 text-blood-bright" />
              </span>
              <div>
                <p className="text-[14.5px] font-black">Estensione forum</p>
                <p className="text-[12px] text-bone/45">
                  {data.extension.tokens > 0 ? (
                    data.extension.lastUsedAt ? (
                      <>
                        Collegata · ultimo uso <RelativeTime iso={data.extension.lastUsedAt} />
                      </>
                    ) : (
                      "Collegata, mai usata"
                    )
                  ) : (
                    "Non collegata"
                  )}
                </p>
              </div>
            </div>
            <p className="mt-4 text-[13px] leading-relaxed text-bone/55">
              Apri un topic di richiesta sul forum: l&apos;estensione legge bersaglio, motivi e prove e ti chiede se aggiungerli qui. Non scrive nulla sul forum.
            </p>
            <Link href="/profilo#estensione" className="mt-4 inline-flex items-center gap-1 text-[12.5px] font-semibold text-blood-bright hover:underline">
              {data.extension.tokens > 0 ? "Gestisci" : "Collega l'estensione"} <ArrowUpRight className="h-3 w-3" />
            </Link>
          </section>
        )}
      </div>
    </div>
  );
}
