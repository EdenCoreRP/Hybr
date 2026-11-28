import type { Metadata } from "next";
import { Users } from "lucide-react";
import type { MemberRow, Paginated, RoleDetail } from "@hybris/shared";
import { PlayerCard } from "@/components/minecraft/PlayerCard";
import { GradeBadge, StatusBadge } from "@/components/ui/Badge";
import { Chip } from "@/components/ui/Chip";
import { AccessDenied, EmptyState, PageHeader, StatTile } from "@/components/ui/Layout";
import { Pagination } from "@/components/ui/Pagination";
import { SearchBox } from "@/components/ui/SearchBox";
import { StatusDot } from "@/components/ui/StatusDot";
import { firstParam, loadOrNull, query, requireSession } from "@/lib/server";
import { withParams, type Params } from "@/lib/url";
import { CreateMemberButton } from "./CreateMemberButton";

export const metadata: Metadata = { title: "Membri" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function MembersPage({ searchParams }: { searchParams: SP }) {
  const session = await requireSession();
  const sp = await searchParams;
  const params: Params = {
    q: firstParam(sp.q),
    gradeId: firstParam(sp.gradeId),
    status: firstParam(sp.status),
  };
  const page = Math.max(1, Number(firstParam(sp.page) ?? "1") || 1);

  const [list, roles, linked] = await Promise.all([
    loadOrNull<Paginated<MemberRow>>(`/members${query({ ...params, sort: "rank", page, pageSize: 48 })}`),
    loadOrNull<RoleDetail[]>("/roles"),
    loadOrNull<Paginated<MemberRow>>(`/members${query({ status: "ACTIVE", pageSize: 100 })}`),
  ]);
  if (!list) return <AccessDenied what="l'elenco dei membri" />;

  const grades = (roles ?? []).filter((r) => r.kind === "GRADE");
  const myRank = session.user.rank ?? Number.MAX_SAFE_INTEGER;
  const assignable = grades.filter((g) => g.rank > myRank);
  const active = linked?.items ?? [];
  // Online status only exists when a server plugin reports presence; without it, show nothing rather than "offline".
  const presenceKnown = active.some((m) => m.minecraft?.lastSeenAt);
  const base = "/membri";

  return (
    <div>
      <PageHeader
        eyebrow="Organico"
        title="Membri"
        description="Tutti i membri di HYBRIS con il loro account Minecraft."
        actions={session.permissions.includes("account.manage") && assignable.length > 0 ? <CreateMemberButton grades={assignable} /> : undefined}
      />

      <div className="mb-6 flex flex-wrap gap-3">
        <StatTile label="Membri attivi" value={active.length} active />
        <StatTile label="Collegati a MC" value={active.filter((m) => m.minecraft).length} color="#C1121F" />
        {presenceKnown && <StatTile label="Online ora" value={active.filter((m) => m.minecraft?.online).length} color="#E5383B" />}
        <StatTile label="Gradi" value={grades.length} color="#8A8A8A" />
      </div>

      <div className="glass mb-6 flex flex-col gap-3 p-3">
        <SearchBox placeholder="Cerca per nome, nickname o UUID" />
        <div className="flex flex-wrap gap-2">
          <Chip href={withParams(base, { ...params, gradeId: undefined, page: undefined })} active={!params.gradeId}>
            Tutti
          </Chip>
          {grades.map((g) => (
            <Chip key={g.id} href={withParams(base, { ...params, gradeId: g.id, page: undefined })} active={params.gradeId === g.id} color={g.color} count={g.memberCount}>
              {g.name}
            </Chip>
          ))}
          {session.permissions.includes("account.manage") && (
            <>
              <span className="mx-1 hidden h-6 w-px self-center bg-line sm:block" aria-hidden="true" />
              <Chip href={withParams(base, { ...params, status: params.status === "SUSPENDED" ? undefined : "SUSPENDED", page: undefined })} active={params.status === "SUSPENDED"}>
                Sospesi
              </Chip>
            </>
          )}
        </div>
      </div>

      {list.items.length === 0 ? (
        <EmptyState icon={<Users />} title="Nessun membro corrisponde ai filtri." description="Modifica la ricerca o rimuovi i filtri attivi." />
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {list.items.map((m) => (
            <li key={m.id}>
              <PlayerCard href={`/membri/${m.id}`} uuid={m.minecraft?.uuid} nickname={m.minecraft?.nickname ?? m.displayName} subtitle={m.minecraft ? m.displayName : "Account MC non collegato"} dim={m.status !== "ACTIVE"}>
                <GradeBadge grade={m.grade} size="sm" />
                {m.status !== "ACTIVE" ? <StatusBadge status={m.status} /> : m.minecraft && presenceKnown ? <StatusDot online={m.minecraft.online} label /> : null}
              </PlayerCard>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={list.page} pageSize={list.pageSize} total={list.total} basePath={base} params={params} />
    </div>
  );
}
