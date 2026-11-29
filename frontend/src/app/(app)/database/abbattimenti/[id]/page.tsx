import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, ExternalLink, MessagesSquare, X } from "lucide-react";
import type { ActionStatus, KillRecordDetail } from "@hybris/shared";
import { KillActions } from "@/components/database/KillActions";
import { ExpiryPill, KindLabel, SeverityCounter, SeverityPill, StatusPill } from "@/components/database/badges";
import { CopyButton } from "@/components/ui/CopyButton";
import { SkinHead } from "@/components/minecraft/SkinHead";
import { SkinViewer } from "@/components/minecraft/SkinViewer";
import { tint } from "@/components/ui/Badge";
import { KeyValue, PageHeader, Section } from "@/components/ui/Layout";
import { RelativeTime } from "@/components/ui/RelativeTime";
import { formatDateTime } from "@/lib/format";
import { ACTION_STATUS_COLOR, ACTION_STATUS_LABEL, STATUS_FLOW } from "@/lib/labels";
import { loadOrNull, requireSession } from "@/lib/server";

export const metadata: Metadata = { title: "Richiesta" };

function Stepper({ status, history }: { status: ActionStatus; history: KillRecordDetail["history"] }) {
  const reachedAt = (s: ActionStatus) => [...history].reverse().find((h) => h.to === s)?.createdAt ?? null;
  const cancelled = status === "ANNULLATA";
  const currentIndex = cancelled ? -1 : STATUS_FLOW.indexOf(status);
  const lastBeforeCancel = cancelled ? Math.max(0, ...history.filter((h) => h.to !== "ANNULLATA").map((h) => STATUS_FLOW.indexOf(h.to))) : -1;

  return (
    <ol className="grid grid-cols-3 gap-2">
      {STATUS_FLOW.map((s, i) => {
        const at = reachedAt(s);
        const passed = cancelled ? i <= lastBeforeCancel : i <= currentIndex;
        // A step the request jumped over (e.g. approved straight from «Da valutare») is shown as skipped.
        const skipped = passed && !at;
        const done = passed && !skipped;
        const current = !cancelled && i === currentIndex;
        const c = ACTION_STATUS_COLOR[s];
        return (
          <li key={s} className="relative">
            <div
              className="h-1.5 rounded-full transition-colors"
              style={{
                backgroundColor: done ? (cancelled ? "#525252" : c) : skipped ? "rgb(255 255 255 / 0.18)" : "rgb(255 255 255 / 0.08)",
                boxShadow: current ? `0 0 16px ${tint(c, 0.6)}` : undefined,
              }}
            />
            <p className={`mt-2.5 text-[12.5px] font-bold ${done ? "text-bone" : "text-bone/35"}`}>{ACTION_STATUS_LABEL[s]}</p>
            <p className="text-[11px] text-bone/35">{done && at ? formatDateTime(at) : skipped ? "saltato" : "—"}</p>
          </li>
        );
      })}
    </ol>
  );
}

export default async function KillDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  const k = await loadOrNull<KillRecordDetail>(`/database/kills/${encodeURIComponent(id)}`);
  if (!k) notFound();
  const manager = session.permissions.includes("kills.manage");
  const canDelete = manager || (k.createdBy?.id === session.user.id && k.status === "DA_VALUTARE" && session.permissions.includes("kills.write"));

  return (
    <div>
      <PageHeader crumbs={[{ label: "Database", href: "/database" }, { label: "Abbattimenti", href: "/database/abbattimenti" }, { label: k.code }]} title={k.code} />

      <section className="glass relative overflow-hidden p-6 sm:p-8">
        <div className="pointer-events-none absolute -left-20 -top-28 h-72 w-72 rounded-full blur-3xl" style={{ backgroundColor: tint(ACTION_STATUS_COLOR[k.status], 0.18) }} aria-hidden="true" />
        <div className="relative grid gap-8 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-center">
          <div className="justify-self-center">
            <SkinViewer uuid={k.target.uuid} name={k.target.nickname} height={250} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <StatusPill status={k.status} size="lg" />
              <ExpiryPill status={k.status} expiresAt={k.expiresAt} />
              <KindLabel kind={k.kind} />
            </div>
            <h2 className="mt-4 truncate text-[38px] font-black leading-none tracking-[-0.03em] sm:text-[48px]">{k.target.nickname}</h2>
            {k.target.uuid && <p className="mt-2 font-mono text-[11px] text-bone/30">{k.target.uuid}</p>}
            <div className="mt-6 max-w-xl">
              {k.status === "ANNULLATA" ? (
                <div className="flex items-center gap-2 rounded-[12px] border border-line bg-white/[0.03] px-4 py-3 text-[13px] text-bone/60">
                  <X className="h-4 w-4 text-bone/40" /> Richiesta annullata {k.history.length > 0 && <>· <RelativeTime iso={k.history[k.history.length - 1]!.createdAt} /></>}
                </div>
              ) : (
                <Stepper status={k.status} history={k.history} />
              )}
            </div>
            <div className="mt-6">
              <KillActions id={k.id} code={k.code} allowed={k.allowedStatuses} canEdit={k.canEdit} canDelete={canDelete} forumUrl={k.forumUrl} />
            </div>
          </div>
        </div>
      </section>

      {k.decision && (
        <section className="glass mt-4 animate-rise overflow-hidden">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-white/[0.02] px-5 py-3">
            <MessagesSquare className="h-4 w-4 text-blood-bright" />
            <span className="text-[11px] font-black uppercase tracking-[0.14em] text-bone/60">Decisione dello staff</span>
            <StatusPill status={k.decision.outcome} size="sm" />
            {k.decision.url && (
              <a href={k.decision.url} target="_blank" rel="noopener noreferrer nofollow" className="ml-auto inline-flex items-center gap-1 text-[12px] font-semibold text-bone/50 transition-colors hover:text-bone">
                Vedi sul forum <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
          <div className="flex gap-4 px-5 py-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] border border-line bg-white/[0.05] text-[15px] font-black uppercase text-bone/70" aria-hidden="true">
              {k.decision.author.replace(/[^A-Za-z0-9]/g, "").slice(0, 2) || "?"}
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2">
                <span className="text-[14.5px] font-black">{k.decision.author}</span>
                {k.decision.role && <span className="rounded-full border border-[#3fb950]/40 bg-[#3fb950]/10 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#7ee2a0]">{k.decision.role}</span>}
                {k.decision.postedAt && <span className="text-[12px] text-bone/40">{formatDateTime(k.decision.postedAt)}</span>}
              </p>
              <p className="mt-2 whitespace-pre-line break-words text-[13.5px] leading-relaxed text-bone/80">{k.decision.text}</p>
            </div>
          </div>
        </section>
      )}

      {k.forumPost && (
        <Section title="Pubblica sul forum" className="mt-6" bodyClassName="px-5 pb-5">
          <p className="max-w-3xl text-[13px] leading-relaxed text-bone/55">
            Con l&apos;estensione: apri <span className="font-semibold text-bone/80">Nuova discussione</span> in «Richiedi approvazione azione» e premi{" "}
            <span className="font-semibold text-bone/80">Compila con HYBRIS</span>. Pubblichi tu; appena il topic esiste si collega da solo a {k.code}. Senza estensione copia titolo e testo qui sotto.
          </p>
          <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
            <div className="rounded-[12px] border border-line bg-black/25 p-3.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-bone/45">Titolo</span>
                <CopyButton value={k.forumPost.title} label="Copia titolo" />
              </div>
              <p className="text-[14px] font-bold">{k.forumPost.title}</p>
            </div>
            <div className="rounded-[12px] border border-line bg-black/25 p-3.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-bone/45">Testo</span>
                <CopyButton value={k.forumPost.text} label="Copia testo" />
              </div>
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words font-sans text-[13px] leading-relaxed text-bone/80">{k.forumPost.text}</pre>
            </div>
          </div>
        </Section>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Section title={`Motivi allegati · ${k.motives.length}`} action={<SeverityCounter counts={k.bySeverity} />}>
          <ul>
            {k.motives.map((m) => (
              <li key={m.id} className="border-b border-line py-4 last:border-b-0">
                <div className="flex flex-wrap items-center gap-2">
                  <SeverityPill severity={m.severity} size="sm" />
                  <span className="font-mono text-[10.5px] text-bone/35">{m.code}</span>
                  <span className="ml-auto text-[11.5px] text-bone/40">{formatDateTime(m.occurredAt)}</span>
                </div>
                <p className="mt-2 text-[15px] font-bold">{m.title}</p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  {m.takenBy && (
                    <span className="inline-flex items-center gap-2 text-[12px] text-bone/55">
                      <SkinHead uuid={m.takenBy.minecraftUuid} name={m.takenBy.displayName} size={22} round />
                      Preso da <span className="font-semibold text-bone/80">{m.takenBy.displayName}</span>
                    </span>
                  )}
                  <a href={m.videoUrl} target="_blank" rel="noopener noreferrer nofollow" className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-white/[0.03] px-3 text-[12px] font-semibold text-bone/75 transition-colors hover:border-blood-bright/50 hover:text-bone">
                    Prova video <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </Section>

        <aside className="space-y-6">
          <Section title="Dettagli">
            <dl>
              <KeyValue label="Inviata da">{k.createdBy?.displayName ?? "—"}</KeyValue>
              <KeyValue label="Data">{formatDateTime(k.createdAt)}</KeyValue>
              {k.status === "IN_ESECUZIONE" && k.expiresAt && <KeyValue label="Valida fino al">{formatDateTime(k.expiresAt)}</KeyValue>}
              {k.executedAt && <KeyValue label="Approvata il">{formatDateTime(k.executedAt)}</KeyValue>}
              <KeyValue label="Ultima modifica">
                <RelativeTime iso={k.updatedAt} />
              </KeyValue>
            </dl>
            {k.forumUrl && (
              <a href={k.forumUrl} target="_blank" rel="noopener noreferrer nofollow" className="mt-3 flex items-center gap-2 rounded-[12px] border border-line bg-white/[0.03] px-3.5 py-3 text-[13px] font-semibold transition-colors hover:border-blood-bright/50">
                <MessagesSquare className="h-4 w-4 text-blood-bright" /> Topic sul forum <ExternalLink className="ml-auto h-3.5 w-3.5 text-bone/40" />
              </a>
            )}
          </Section>

          {k.participants.length > 0 && (
            <Section title="Membri coinvolti">
              <ul className="space-y-2 pb-1">
                {k.participants.map((p) => (
                  <li key={p.id}>
                    <Link href={`/membri/${p.id}`} className="flex items-center gap-3 rounded-[10px] px-1 py-1 transition-colors hover:bg-white/[0.04]">
                      <SkinHead uuid={p.minecraftUuid} name={p.displayName} size={32} round />
                      <span className="text-[13.5px] font-semibold">{p.displayName}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section title="Cronologia">
            <ol className="relative ml-1.5 border-l border-line pb-1 pl-5">
              {k.history.map((h) => (
                <li key={h.id} className="relative mb-4 last:mb-1">
                  <span className="absolute -left-[26px] top-1 grid h-3 w-3 place-items-center rounded-full ring-4 ring-[#111]" style={{ backgroundColor: ACTION_STATUS_COLOR[h.to] }}>
                    {h.to === "APPROVATA" && <Check className="h-2 w-2 text-white" strokeWidth={4} />}
                  </span>
                  <StatusPill status={h.to} size="sm" />
                  <p className="mt-1 text-[12px] text-bone/45">
                    {h.actor?.displayName ?? "Sistema"} · {formatDateTime(h.createdAt)}
                  </p>
                  {h.note && <p className="mt-1 text-[12.5px] text-bone/70">{h.note}</p>}
                </li>
              ))}
            </ol>
          </Section>
        </aside>
      </div>
    </div>
  );
}
