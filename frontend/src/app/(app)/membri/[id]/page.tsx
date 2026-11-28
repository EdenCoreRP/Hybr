import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { AuditEntry, MemberProfile, RoleDetail, RoleHistoryEntry } from "@hybris/shared";
import { ActivityList } from "@/components/feeds";
import { SkinViewer } from "@/components/minecraft/SkinViewer";
import { GradeBadge, Pill, StatusBadge } from "@/components/ui/Badge";
import { CopyButton } from "@/components/ui/CopyButton";
import { KeyValue, PageHeader, Section } from "@/components/ui/Layout";
import { RelativeTime } from "@/components/ui/RelativeTime";
import { formatDate, formatDateTime, formatPlaytime } from "@/lib/format";
import { CHANGE_LABEL } from "@/lib/labels";
import { loadOrNull, requireSession } from "@/lib/server";
import { MemberAdmin } from "./MemberAdmin";

export const metadata: Metadata = { title: "Membro" };

export default async function MemberPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  const [m, history, roles] = await Promise.all([
    loadOrNull<MemberProfile>(`/members/${encodeURIComponent(id)}`),
    loadOrNull<{ grades: RoleHistoryEntry[]; activity: AuditEntry[] }>(`/members/${encodeURIComponent(id)}/history`),
    loadOrNull<RoleDetail[]>("/roles"),
  ]);
  if (!m) notFound();
  const isSelf = m.id === session.user.id;
  const showIp = session.permissions.includes("audit.ip");

  return (
    <div>
      <PageHeader crumbs={[{ label: "Membri", href: "/membri" }, { label: m.displayName }]} title={m.displayName} />

      <section className="glass relative overflow-hidden p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-blood/20 blur-3xl" aria-hidden="true" />
        <div className="relative grid gap-8 lg:grid-cols-[auto_minmax(0,1fr)_320px] lg:items-center">
          <div className="justify-self-center">
            <SkinViewer uuid={m.minecraft?.uuid} height={270} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <GradeBadge grade={m.grade} />
              {m.status !== "ACTIVE" && <StatusBadge status={m.status} />}
              {m.assignments.map((a) => (
                <Pill key={a.id} color={a.color}>
                  {a.name}
                </Pill>
              ))}
            </div>
            <h2 className="mt-4 truncate text-[36px] font-black leading-none tracking-[-0.03em] sm:text-[46px]">{m.minecraft?.nickname ?? m.displayName}</h2>
            <p className="mt-2 text-[14px] text-bone/50">
              {m.displayName} · <span className="font-mono text-[12.5px]">@{m.username}</span>
            </p>
            {m.about && <p className="mt-4 max-w-xl whitespace-pre-line text-[14px] leading-relaxed text-bone/65">{m.about}</p>}
          </div>
          <dl className="rounded-[14px] border border-line bg-black/20 px-4 py-2">
            <KeyValue label="Ingresso">{formatDate(m.joinedAt)}</KeyValue>
            <KeyValue label="Ultimo accesso">
              <RelativeTime iso={m.lastLoginAt} />
            </KeyValue>
            <KeyValue label="Minecraft">{m.minecraft ? m.minecraft.nickname : "Non collegato"}</KeyValue>
            {m.minecraft && (
              <KeyValue label="UUID">
                <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                  {m.minecraft.uuid.slice(0, 13)}… <CopyButton value={m.minecraft.uuid} label="Copia UUID" />
                </span>
              </KeyValue>
            )}
            {m.minecraft && <KeyValue label="Collegato il">{formatDate(m.minecraft.linkedAt)}</KeyValue>}
            {m.minecraft?.lastSeenAt && (
              <KeyValue label="Visto in gioco">
                <RelativeTime iso={m.minecraft.lastSeenAt} />
              </KeyValue>
            )}
            {m.minecraft?.playtimeSeconds != null && <KeyValue label="Tempo di gioco">{formatPlaytime(m.minecraft.playtimeSeconds)}</KeyValue>}
          </dl>
        </div>
      </section>

      {(m.canManage || (isSelf && session.permissions.includes("account.manage"))) && (
        <MemberAdmin member={m} grades={(roles ?? []).filter((r) => r.kind === "GRADE")} assignments={(roles ?? []).filter((r) => r.kind === "ASSIGNMENT")} isSelf={isSelf} />
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Section title="Storico gradi">
          {!history || history.grades.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-bone/40">Nessuna modifica di grado.</p>
          ) : (
            <ol className="relative ml-1.5 border-l border-line pb-2 pl-5">
              {history.grades.map((h) => (
                <li key={h.id} className="relative mb-4 last:mb-1">
                  <span className={`absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-[#111] ${h.change === "PROMOTION" ? "bg-blood-bright" : h.change === "DEMOTION" ? "bg-bone/40" : "bg-bone/70"}`} />
                  <p className="text-[13.5px] font-semibold">
                    {CHANGE_LABEL[h.change]}
                    <span className="font-normal text-bone/55">
                      {" "}
                      · {h.fromRole ?? "nessun grado"} → {h.toRole ?? "nessun grado"}
                    </span>
                  </p>
                  <p className="mt-0.5 text-[12px] text-bone/40">
                    {h.actor ? `da ${h.actor.displayName}` : "Sistema"} · {formatDateTime(h.createdAt)}
                  </p>
                  {h.reason && <p className="mt-1 text-[12.5px] text-bone/65">«{h.reason}»</p>}
                </li>
              ))}
            </ol>
          )}
        </Section>
        <Section title="Attività recenti">
          <ActivityList items={history?.activity ?? []} showIp={showIp} />
        </Section>
      </div>
    </div>
  );
}
