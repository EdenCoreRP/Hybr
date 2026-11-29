import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Settings2 } from "lucide-react";
import type { HierarchyGrade, Paginated, RoleHistoryEntry } from "@hybris/shared";
import { PlayerCard } from "@/components/minecraft/PlayerCard";
import { shown, tint } from "@/components/ui/Badge";
import { buttonClass } from "@/components/ui/Button";
import { AccessDenied, PageHeader, Section } from "@/components/ui/Layout";
import { Pagination } from "@/components/ui/Pagination";
import { StatusBadge } from "@/components/ui/Badge";
import { formatDateTime } from "@/lib/format";
import { CHANGE_LABEL } from "@/lib/labels";
import { firstParam, loadOrNull, query, requireSession } from "@/lib/server";
import { CreateMemberButton } from "../membri/CreateMemberButton";

export const metadata: Metadata = { title: "Gerarchia" };

type SP = Promise<Record<string, string | string[] | undefined>>;
type Member = HierarchyGrade["members"][number];

function Group({ title, color, members, banner, add }: { title: string; color: string; members: Member[]; banner: string; add?: ReactNode }) {
  return (
    <section className="glass mb-6 animate-rise p-5 sm:p-6">
      <header className="mb-5 flex items-center gap-3">
        <span className="h-3 w-3 rounded-full" style={{ backgroundColor: shown(color), boxShadow: `0 0 14px ${tint(color, 0.7)}` }} aria-hidden="true" />
        <h2 className="text-[20px] font-black tracking-tight">{title}</h2>
        <span className="h-px flex-1 bg-line" aria-hidden="true" />
        <span className="grid h-7 min-w-7 place-items-center rounded-full px-2 text-[12px] font-bold" style={{ backgroundColor: tint(color, 0.18), color: "#F2F2F2" }}>
          {members.length}
        </span>
      </header>
      {members.length === 0 && !add ? (
        <p className="py-4 text-center text-[13px] text-bone/35">Nessun membro con questo grado.</p>
      ) : (
        <ul className="stagger grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {members.map((m) => (
            <li key={m.id}>
              <PlayerCard href={`/membri/${m.id}`} uuid={m.minecraft?.uuid} nickname={m.minecraft?.nickname ?? m.displayName} subtitle={m.minecraft ? m.displayName : null} banner={banner} dim={m.status !== "ACTIVE"}>
                {m.status !== "ACTIVE" && <StatusBadge status={m.status} />}
              </PlayerCard>
            </li>
          ))}
          {add && <li>{add}</li>}
        </ul>
      )}
    </section>
  );
}

export default async function HierarchyPage({ searchParams }: { searchParams: SP }) {
  const session = await requireSession();
  const page = Math.max(1, Number(firstParam((await searchParams).page) ?? "1") || 1);
  const [data, history] = await Promise.all([
    loadOrNull<{ grades: HierarchyGrade[]; ungraded: Member[] }>("/hierarchy"),
    loadOrNull<Paginated<RoleHistoryEntry>>(`/hierarchy/history${query({ page, pageSize: 15 })}`),
  ]);
  if (!data) return <AccessDenied what="la gerarchia" />;
  const total = data.grades.reduce((n, g) => n + g.members.length, 0) + data.ungraded.length;
  const myRank = session.user.rank ?? Number.MAX_SAFE_INTEGER;
  const assignable = session.permissions.includes("account.manage") ? data.grades.filter((g) => g.rank > myRank).map((g) => ({ id: g.id, name: g.name })) : [];

  return (
    <div>
      <PageHeader
        eyebrow={`${total} membri · ${data.grades.length} gradi`}
        title="Gerarchia"
        description="La struttura di HYBRIS, dal vertice alla base."
        actions={
          session.permissions.includes("permission.manage") ? (
            <Link href="/impostazioni" className={buttonClass("secondary")}>
              <Settings2 className="h-4 w-4" /> Gestisci gradi
            </Link>
          ) : undefined
        }
      />

      {data.grades.map((g) => (
        <Group
          key={g.id}
          title={g.name}
          color={g.color}
          members={g.members}
          banner={g.name}
          add={assignable.some((a) => a.id === g.id) ? <CreateMemberButton grades={assignable} defaultGradeId={g.id} variant="tile" /> : undefined}
        />
      ))}
      {data.ungraded.length > 0 && <Group title="Senza grado" color="#525252" members={data.ungraded} banner="HYBRIS" />}

      {history && (
        <Section title="Promozioni e retrocessioni" className="mt-8">
          {history.items.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-bone/40">Nessuna modifica registrata.</p>
          ) : (
            <ul>
              {history.items.map((h) => (
                <li key={h.id} className="flex flex-col gap-1 border-b border-line py-3 last:border-b-0 sm:flex-row sm:items-center sm:gap-4">
                  <span className={`w-28 shrink-0 text-[11px] font-bold uppercase tracking-[0.1em] ${h.change === "PROMOTION" ? "text-blood-bright" : "text-bone/45"}`}>{CHANGE_LABEL[h.change]}</span>
                  <span className="min-w-0 flex-1 text-[13.5px]">
                    {h.subject ? (
                      <Link href={`/membri/${h.subject.id}`} className="font-semibold hover:underline">
                        {h.subject.displayName}
                      </Link>
                    ) : (
                      "—"
                    )}
                    <span className="text-bone/50">
                      {" "}
                      · {h.fromRole ?? "nessun grado"} → <span className="text-bone/85">{h.toRole ?? "nessun grado"}</span>
                    </span>
                    {h.reason && <span className="text-bone/40"> · «{h.reason}»</span>}
                  </span>
                  <span className="shrink-0 text-[12px] text-bone/40">
                    {h.actor ? `${h.actor.displayName} · ` : ""}
                    {formatDateTime(h.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Pagination page={history.page} pageSize={history.pageSize} total={history.total} basePath="/gerarchia" params={{}} />
        </Section>
      )}
    </div>
  );
}
