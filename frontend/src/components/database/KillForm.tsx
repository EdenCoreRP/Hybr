"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, Check, CircleAlert, ExternalLink, Link2, Plus, Send } from "lucide-react";
import { NICKNAME_RE, type ActionKind, type KillRecordDetail, type MotiveItem, type Paginated, type SeverityCounts } from "@hybris/shared";
import { SkinViewer } from "@/components/minecraft/SkinViewer";
import { useMutation } from "@/components/providers/SessionProvider";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { Skeleton } from "@/components/ui/Skeleton";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { api, ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { ACTION_KIND_LABEL } from "@/lib/labels";
import type { MemberOption } from "@/lib/members";
import { SeverityCounter, SeverityPill, StatusPill } from "./badges";
import { MemberPicker } from "./MemberPicker";
import { MotiveModal } from "./MotiveModal";
import { usePlayerLookup } from "./PlayerInline";

const KINDS: ActionKind[] = ["ABBATTIMENTO", "RAPIMENTO", "ALTRO"];

function StepTitle({ n, title, hint }: { n: number; title: string; hint?: string }) {
  return (
    <div className="mb-4 flex items-start gap-3">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-blood-bright text-[12px] font-black text-white">{n}</span>
      <div>
        <h2 className="text-[16px] font-black tracking-tight">{title}</h2>
        {hint && <p className="mt-0.5 text-[12.5px] text-bone/45">{hint}</p>}
      </div>
    </div>
  );
}

export function KillForm({ members, initial }: { members: MemberOption[]; initial?: KillRecordDetail }) {
  const router = useRouter();
  const mutate = useMutation();
  const toast = useToast();

  const [nickname, setNickname] = useState(initial?.target.nickname ?? "");
  const [kind, setKind] = useState<ActionKind>(initial?.kind ?? "ABBATTIMENTO");
  const [participants, setParticipants] = useState<string[]>(initial?.participants.map((p) => p.id) ?? []);
  const [forumUrl, setForumUrl] = useState(initial?.forumUrl ?? "");
  // <input type="datetime-local"> works in local time without seconds: "2026-12-04T00:34".
  const [expiry, setExpiry] = useState(() => {
    if (!initial?.expiresAt) return "";
    const d = new Date(initial.expiresAt);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  });
  const [selected, setSelected] = useState<string[]>(initial?.motives.map((m) => m.id) ?? []);
  const [motives, setMotives] = useState<MotiveItem[] | null>(null);
  const [motiveModal, setMotiveModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valid = NICKNAME_RE.test(nickname.trim());
  const lookup = usePlayerLookup(nickname, 450);
  const player = lookup.data;
  const canonical = player?.nickname ?? nickname.trim();

  const loadMotives = useCallback(async (name: string) => {
    setMotives(null);
    try {
      const r = await api<Paginated<MotiveItem>>(`/database/motives?target=${encodeURIComponent(name)}&pageSize=100`);
      setMotives(r.items);
    } catch {
      setMotives([]);
    }
  }, []);

  useEffect(() => {
    if (!player) {
      setMotives(null);
      return;
    }
    void loadMotives(player.nickname);
  }, [player, loadMotives]);

  // Changing player drops the selection: motives always belong to one player.
  useEffect(() => {
    if (!initial || canonical.toLowerCase() !== initial.target.nickname.toLowerCase()) {
      setSelected((prev) => (initial && canonical.toLowerCase() === initial.target.nickname.toLowerCase() ? prev : []));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canonical]);

  const isSelectable = (m: MotiveItem) => !m.usedIn || m.usedIn.killId === initial?.id;
  const available = useMemo(() => (motives ?? []).filter(isSelectable), [motives, initial?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const used = useMemo(() => (motives ?? []).filter((m) => !isSelectable(m)), [motives, initial?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectedCounts: SeverityCounts = useMemo(() => {
    const c: SeverityCounts = { GRAVE: 0, AGGRAVANTE: 0, LIEVE: 0 };
    for (const m of motives ?? []) if (selected.includes(m.id)) c[m.severity] += 1;
    return c;
  }, [motives, selected]);

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const forumValid = !forumUrl.trim() || /^https?:\/\/\S+\.\S+/i.test(forumUrl.trim());
  const canSubmit = valid && selected.length > 0 && forumValid && !busy;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    const body = {
      kind,
      targetNickname: canonical,
      motiveIds: selected,
      participantIds: participants,
      forumUrl: forumUrl.trim() || null,
      ...(initial?.status === "IN_ESECUZIONE" && expiry ? { expiresAt: new Date(expiry).toISOString() } : {}),
    };
    try {
      if (initial) {
        await mutate("PUT", `/database/kills/${initial.id}`, body, { refresh: false });
        toast.success("Richiesta aggiornata", initial.code);
        router.push(`/database/abbattimenti/${initial.id}`);
      } else {
        const r = await mutate<{ id: string; code: string }>("POST", "/database/kills", body, { refresh: false });
        toast.success("Richiesta inviata", `${r.code} · stato: da valutare`);
        router.push(`/database/abbattimenti/${r.id}`);
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Invio non riuscito.");
      setBusy(false);
    }
  }

  return (
    <>
    <form onSubmit={submit} className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]" noValidate>
      <div className="min-w-0 space-y-6">
        <section className="glass p-5 sm:p-6">
          <StepTitle n={1} title="Giocatore" hint="Scrivi il nickname Minecraft: nome e skin vengono verificati su Mojang." />
          <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
            <div className="space-y-4">
              <Field label="Nickname Minecraft" htmlFor="k-nick" error={nickname && !valid ? "Nickname non valido (3-16 caratteri: lettere, numeri, _)" : null}>
                <Input id="k-nick" value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="es. Notch" autoComplete="off" spellCheck={false} maxLength={16} autoFocus={!initial} className="!h-12 !text-[16px] font-semibold" />
              </Field>
              {valid && (
                <div className="flex items-center gap-2 text-[12.5px]">
                  {lookup.loading ? (
                    <span className="inline-flex items-center gap-2 text-bone/45">
                      <Spinner className="h-3.5 w-3.5" /> Verifica in corso…
                    </span>
                  ) : player?.verified ? (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-bone/80">
                      <BadgeCheck className="h-4 w-4 text-blood-bright" /> {player.nickname} · account verificato
                    </span>
                  ) : player ? (
                    <span className="inline-flex items-center gap-1.5 text-[#E0A030]">
                      <CircleAlert className="h-4 w-4" /> Nickname non trovato su Mojang
                    </span>
                  ) : null}
                </div>
              )}
              {player?.uuid && <p className="font-mono text-[11px] text-bone/35">UUID {player.uuid}</p>}
            </div>
            <div className="grid place-items-center rounded-[14px] border border-line bg-black/20 px-6 py-3">
              {player?.uuid ? <SkinViewer uuid={player.uuid} name={player.nickname} height={220} controls={false} /> : <div className="grid h-[220px] w-[136px] place-items-center text-center text-[12px] text-bone/30">{valid ? "Skin non disponibile" : "La skin appare qui"}</div>}
            </div>
          </div>
        </section>

        <section className="glass p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <StepTitle n={2} title="Motivi" hint="Seleziona i motivi raccolti su questo giocatore. Ognuno ha la sua prova video." />
            {player && (
              <Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setMotiveModal(true)}>
                Aggiungi motivo
              </Button>
            )}
          </div>
          {!player ? (
            <p className="rounded-[12px] border border-dashed border-line-strong px-4 py-8 text-center text-[13px] text-bone/40">Inserisci prima il giocatore.</p>
          ) : motives === null ? (
            <div className="grid gap-2.5" aria-busy="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex gap-3 rounded-[12px] border border-line p-3.5">
                  <Skeleton className="h-5 w-5 rounded-[6px]" />
                  <div className="flex-1">
                    <Skeleton className="h-4 w-20 rounded-full" />
                    <Skeleton className="mt-2 h-4 w-2/3 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          ) : available.length === 0 ? (
            <div className="rounded-[12px] border border-dashed border-line-strong px-4 py-8 text-center">
              <p className="text-[13.5px] font-semibold text-bone/80">Nessun motivo disponibile su {player.nickname}.</p>
              <p className="mt-1 text-[12.5px] text-bone/45">Registra un motivo con la sua prova video per poter inviare la richiesta.</p>
              <Button className="mt-4" variant="primary" size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setMotiveModal(true)}>
                Registra il primo motivo
              </Button>
            </div>
          ) : (
            <ul className="stagger grid gap-2.5">
              {available.map((m) => {
                const on = selected.includes(m.id);
                return (
                  <li key={m.id}>
                    <div
                      className={`flex gap-3 rounded-[12px] border p-3.5 transition-colors ${on ? "border-blood-bright/55 bg-blood-bright/[0.08]" : "border-line bg-white/[0.02] hover:border-line-strong"}`}
                    >
                      <button
                        type="button"
                        onClick={() => toggle(m.id)}
                        aria-pressed={on}
                        aria-label={on ? `Rimuovi ${m.title}` : `Allega ${m.title}`}
                        className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-[6px] border transition-colors ${on ? "border-blood-bright bg-blood-bright" : "border-line-strong bg-white/[0.03]"}`}
                      >
                        {on && <Check className="h-3.5 w-3.5 text-white" strokeWidth={3} />}
                      </button>
                      <button type="button" onClick={() => toggle(m.id)} className="min-w-0 flex-1 text-left">
                        <span className="flex flex-wrap items-center gap-2">
                          <SeverityPill severity={m.severity} size="sm" />
                          <span className="font-mono text-[10.5px] text-bone/35">{m.code}</span>
                        </span>
                        <span className="mt-1.5 block text-[14px] font-bold">{m.title}</span>
                        <span className="mt-1.5 block text-[11.5px] text-bone/40">
                          Preso da {m.takenBy?.displayName ?? "—"} · {formatDateTime(m.occurredAt)}
                        </span>
                      </button>
                      <a href={m.videoUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex h-8 shrink-0 items-center gap-1.5 self-start rounded-full border border-line px-3 text-[11.5px] font-semibold text-bone/70 transition-colors hover:border-line-strong hover:text-bone">
                        Video <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {used.length > 0 && (
            <details className="mt-4">
              <summary className="cursor-pointer text-[12.5px] font-semibold text-bone/45 hover:text-bone/70">{used.length} motivi già allegati ad altre richieste</summary>
              <ul className="mt-2 space-y-1.5">
                {used.map((m) => (
                  <li key={m.id} className="flex items-center gap-2 text-[12.5px] text-bone/45">
                    <SeverityPill severity={m.severity} size="sm" />
                    <span className="truncate">{m.title}</span>
                    <span className="ml-auto font-mono text-[11px]">{m.usedIn?.code}</span>
                    {m.usedIn && <StatusPill status={m.usedIn.status} size="sm" />}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>

        <section className="glass p-5 sm:p-6">
          <StepTitle n={3} title="Dettagli" />
          <div className="space-y-5">
            <div>
              <p className="mb-2 text-[12.5px] font-semibold text-bone/80">Tipo di azione</p>
              <div className="inline-flex flex-wrap gap-2" role="radiogroup" aria-label="Tipo di azione">
                {KINDS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={kind === k}
                    onClick={() => setKind(k)}
                    className={`h-9 rounded-full border px-4 text-[12.5px] font-semibold transition-colors ${kind === k ? "border-blood-bright/60 bg-blood-bright text-white" : "border-line bg-white/[0.03] text-bone/70 hover:border-line-strong hover:text-bone"}`}
                  >
                    {ACTION_KIND_LABEL[k]}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-2 text-[12.5px] font-semibold text-bone/80">Membri coinvolti</p>
              <MemberPicker members={members} value={participants} onChange={setParticipants} />
            </div>
            <Field label="Link al topic sul forum" htmlFor="k-forum" hint="Se la richiesta è già stata pubblicata sul forum." error={forumValid ? null : "Link non valido"}>
              <Input id="k-forum" icon={<Link2 />} value={forumUrl} onChange={(e) => setForumUrl(e.target.value)} placeholder="https://" inputMode="url" maxLength={500} />
            </Field>
            {initial?.status === "IN_ESECUZIONE" && (
              <Field label="Valida fino al" htmlFor="k-expiry" hint="Calcolata in automatico quando la richiesta va in esecuzione; cambiala solo se il forum indica un'altra data.">
                <Input id="k-expiry" type="datetime-local" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
              </Field>
            )}
          </div>
        </section>
      </div>

      <aside className="xl:sticky xl:top-24 xl:self-start">
        <div className="glass p-5">
          <p className="eyebrow">Riepilogo</p>
          <p className="mt-3 truncate text-[20px] font-black tracking-tight">{valid ? canonical : "—"}</p>
          <p className="text-[12.5px] text-bone/45">{ACTION_KIND_LABEL[kind]}</p>
          <div className="mt-4 flex items-center justify-between rounded-[12px] border border-line bg-white/[0.02] px-4 py-3">
            <span className="text-[13px] font-semibold">{selected.length} motivi</span>
            <SeverityCounter counts={selectedCounts} />
          </div>
          <div className="mt-3 flex items-center justify-between text-[12.5px] text-bone/50">
            <span>{participants.length} membri coinvolti</span>
            <span className="inline-flex items-center gap-1.5">
              Stato iniziale <StatusPill status={initial?.status ?? "DA_VALUTARE"} size="sm" />
            </span>
          </div>
          {error && (
            <p role="alert" className="mt-4 rounded-[10px] border border-blood-bright/30 bg-blood-bright/10 px-3 py-2.5 text-[12.5px] font-medium text-[#ff6b74]">
              {error}
            </p>
          )}
          <Button type="submit" variant="primary" size="lg" className="mt-5 w-full" loading={busy} disabled={!canSubmit} icon={<Send className="h-4 w-4" />}>
            {initial ? "Salva modifiche" : "Invia richiesta"}
          </Button>
          {!canSubmit && !busy && (
            <p className="mt-2.5 text-center text-[11.5px] text-bone/35">{!valid ? "Inserisci il giocatore" : selected.length === 0 ? "Allega almeno un motivo" : "Controlla i campi"}</p>
          )}
        </div>
      </aside>
    </form>

      <MotiveModal
        open={motiveModal}
        onClose={() => setMotiveModal(false)}
        members={members}
        lockedTarget={canonical}
        onSaved={(m) => {
          setMotives((list) => [m, ...(list ?? [])]);
          setSelected((s) => [...s, m.id]);
        }}
      />
    </>
  );
}
