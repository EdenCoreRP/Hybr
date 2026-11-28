"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Link2 } from "lucide-react";
import { NICKNAME_RE, type MotiveItem, type MotiveSeverity } from "@hybris/shared";
import { useMutation, useSession } from "@/components/providers/SessionProvider";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api";
import type { MemberOption } from "@/lib/members";
import { PlayerInline } from "./PlayerInline";
import { SeverityPicker } from "./SeverityPicker";

function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Create or edit a motive. With `lockedTarget` the player is fixed (used from the kill form). */
export function MotiveModal({ open, onClose, onSaved, members, lockedTarget, editing }: {
  open: boolean;
  onClose: () => void;
  onSaved: (m: MotiveItem) => void;
  members: MemberOption[];
  lockedTarget?: string;
  editing?: MotiveItem | null;
}) {
  const session = useSession();
  const mutate = useMutation();
  const toast = useToast();
  const [target, setTarget] = useState("");
  const [title, setTitle] = useState("");
  const [severity, setSeverity] = useState<MotiveSeverity | null>(null);
  const [description, setDescription] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [takenById, setTakenById] = useState(session.user.id);
  const [occurredAt, setOccurredAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setTarget(editing?.target.nickname ?? lockedTarget ?? "");
    setTitle(editing?.title ?? "");
    setSeverity(editing?.severity ?? null);
    setDescription(editing?.description ?? "");
    setVideoUrl(editing?.videoUrl ?? "");
    setTakenById(editing?.takenBy?.id ?? session.user.id);
    setOccurredAt(toLocalInput(editing ? new Date(editing.occurredAt) : new Date()));
    setErrors({});
    setBusy(false);
  }, [open, editing, lockedTarget, session.user.id]);

  const targetValid = NICKNAME_RE.test(target.trim());
  const valid = targetValid && title.trim().length >= 3 && severity !== null && /^https?:\/\//i.test(videoUrl.trim()) && occurredAt !== "";

  async function submit(e: FormEvent) {
    e.preventDefault();
    // React events bubble through portals: keep this submit away from any enclosing form handler.
    e.stopPropagation();
    if (!valid || busy) return;
    setBusy(true);
    setErrors({});
    const body = {
      targetNickname: target.trim(),
      title: title.trim(),
      severity,
      description: description.trim() || null,
      videoUrl: videoUrl.trim(),
      takenById,
      occurredAt: new Date(occurredAt).toISOString(),
    };
    try {
      // Callers decide whether the page needs a refresh (the kill form keeps its own state instead).
      const saved = editing
        ? await mutate<MotiveItem>("PATCH", `/database/motives/${editing.id}`, body, { refresh: false })
        : await mutate<MotiveItem>("POST", "/database/motives", body, { refresh: false });
      toast.success(editing ? "Motivo aggiornato" : "Motivo registrato", `${saved.code} · ${saved.target.nickname}`);
      onSaved(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.issues.length > 0) {
        setErrors(Object.fromEntries(err.issues.map((i) => [i.path, i.message])));
      } else {
        setErrors({ form: err instanceof ApiError ? err.message : "Salvataggio non riuscito." });
      }
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={editing ? `Modifica ${editing.code}` : "Nuovo motivo"}
      description="Ogni motivo deve avere la sua prova video."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Annulla
          </Button>
          <Button type="submit" form="motive-form" variant="primary" loading={busy} disabled={!valid}>
            {editing ? "Salva modifiche" : "Registra motivo"}
          </Button>
        </>
      }
    >
      <form id="motive-form" onSubmit={submit} className="grid gap-5 sm:grid-cols-2" noValidate>
        <div className="sm:col-span-2">
          {lockedTarget ? (
            <div className="rounded-[12px] border border-line bg-white/[0.02] p-3">
              <p className="eyebrow mb-2">Giocatore</p>
              <PlayerInline nickname={lockedTarget} />
            </div>
          ) : (
            <Field label="Giocatore (nickname Minecraft)" htmlFor="m-target" error={errors.targetNickname ?? (target && !targetValid ? "Nickname non valido" : null)}>
              <Input id="m-target" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="es. Notch" autoComplete="off" spellCheck={false} maxLength={16} autoFocus />
              {targetValid && (
                <div className="mt-2">
                  <PlayerInline nickname={target.trim()} debounce />
                </div>
              )}
            </Field>
          )}
        </div>
        <Field label="Motivo" htmlFor="m-title" className="sm:col-span-2" error={errors.title}>
          <Input id="m-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="es. Furto ai danni di un membro" maxLength={120} autoFocus={!!lockedTarget} />
        </Field>
        <div className="sm:col-span-2">
          <p className="mb-2 text-[12.5px] font-semibold text-bone/80">Gravità</p>
          <SeverityPicker value={severity} onChange={setSeverity} />
        </div>
        <Field label="Descrizione" htmlFor="m-desc" className="sm:col-span-2" hint="Cosa è successo, dove, chi era presente." error={errors.description}>
          <Textarea id="m-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={3} />
        </Field>
        <Field label="Prova video" htmlFor="m-video" className="sm:col-span-2" error={errors.videoUrl} hint="Link YouTube, Medal, Streamable, Drive…">
          <Input id="m-video" icon={<Link2 />} value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} placeholder="https://" inputMode="url" maxLength={500} />
        </Field>
        <Field label="Preso da" htmlFor="m-taker" error={errors.takenById}>
          <Select id="m-taker" value={takenById} onChange={(e) => setTakenById(e.target.value)}>
            {members.length === 0 && <option value={session.user.id}>{session.user.displayName}</option>}
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.displayName}
                {m.id === session.user.id ? " (tu)" : ""}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Data e ora" htmlFor="m-date" error={errors.occurredAt}>
          <Input id="m-date" type="datetime-local" value={occurredAt} onChange={(e) => setOccurredAt(e.target.value)} max={toLocalInput(new Date())} />
        </Field>
        {errors.form && (
          <p role="alert" className="rounded-[10px] border border-blood-bright/30 bg-blood-bright/10 px-3 py-2.5 text-[12.5px] font-medium text-[#ff6b74] sm:col-span-2">
            {errors.form}
          </p>
        )}
      </form>
    </Modal>
  );
}
