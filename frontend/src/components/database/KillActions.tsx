"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ban, CheckCircle2, Pencil, PlayCircle, RotateCcw, Trash2 } from "lucide-react";
import type { ActionStatus } from "@hybris/shared";
import { useMutation } from "@/components/providers/SessionProvider";
import { Button, buttonClass } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { errorMessage } from "@/lib/api";
import { ACTION_STATUS_LABEL } from "@/lib/labels";

const ACTION: Record<ActionStatus, { label: string; icon: React.ReactNode; variant: "primary" | "secondary" | "danger" }> = {
  IN_ESECUZIONE: { label: "In esecuzione", icon: <PlayCircle className="h-4 w-4" />, variant: "secondary" },
  APPROVATA: { label: "Approva", icon: <CheckCircle2 className="h-4 w-4" />, variant: "primary" },
  ANNULLATA: { label: "Annulla", icon: <Ban className="h-4 w-4" />, variant: "danger" },
  DA_VALUTARE: { label: "Rimetti in valutazione", icon: <RotateCcw className="h-4 w-4" />, variant: "secondary" },
};

export function KillActions({ id, code, allowed, canEdit, canDelete, forumUrl }: {
  id: string;
  code: string;
  allowed: ActionStatus[];
  canEdit: boolean;
  canDelete: boolean;
  forumUrl: string | null;
}) {
  const mutate = useMutation();
  const toast = useToast();
  const router = useRouter();
  const [target, setTarget] = useState<ActionStatus | null>(null);
  const [note, setNote] = useState("");
  const [forum, setForum] = useState(forumUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function changeStatus() {
    if (!target) return;
    setBusy(true);
    try {
      await mutate("POST", `/database/kills/${id}/status`, { status: target, note: note.trim() || null, forumUrl: forum.trim() || null });
      toast.success(`${code} · ${ACTION_STATUS_LABEL[target]}`);
      setTarget(null);
      setNote("");
    } catch (err) {
      toast.error("Aggiornamento non riuscito", errorMessage(err));
    }
    setBusy(false);
  }

  async function remove() {
    setBusy(true);
    try {
      await mutate("DELETE", `/database/kills/${id}`, undefined, { refresh: false });
      toast.success(`${code} eliminata`, "I motivi allegati sono di nuovo disponibili.");
      router.push("/database/abbattimenti");
      router.refresh();
    } catch (err) {
      toast.error("Eliminazione non riuscita", errorMessage(err));
      setBusy(false);
    }
  }

  if (allowed.length === 0 && !canEdit && !canDelete) return null;

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {allowed.map((s) => (
          <Button key={s} variant={ACTION[s].variant} icon={ACTION[s].icon} onClick={() => setTarget(s)}>
            {ACTION[s].label}
          </Button>
        ))}
        {canEdit && (
          <Link href={`/database/abbattimenti/${id}/modifica`} className={buttonClass("secondary")}>
            <Pencil className="h-4 w-4" /> Modifica
          </Link>
        )}
        {canDelete && (
          <Button variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={() => setConfirmDelete(true)}>
            Elimina
          </Button>
        )}
      </div>

      <Modal
        open={target !== null}
        onClose={() => setTarget(null)}
        title={target ? `${code} → ${ACTION_STATUS_LABEL[target]}` : ""}
        description={target === "APPROVATA" || target === "ANNULLATA" ? "Questo stato è definitivo." : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setTarget(null)}>
              Indietro
            </Button>
            <Button variant={target ? ACTION[target].variant : "primary"} loading={busy} onClick={changeStatus}>
              Conferma
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Nota (facoltativa)" htmlFor="st-note" hint="Es. esito del forum, motivazione dell'annullamento.">
            <Textarea id="st-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} />
          </Field>
          <Field label="Link al topic sul forum" htmlFor="st-forum">
            <Input id="st-forum" value={forum} onChange={(e) => setForum(e.target.value)} placeholder="https://" inputMode="url" maxLength={500} />
          </Field>
        </div>
      </Modal>

      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={`Eliminare ${code}?`}
        description="La richiesta sparisce dall'elenco (resta nel registro attività) e i suoi motivi tornano disponibili."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
              Annulla
            </Button>
            <Button variant="danger" loading={busy} onClick={remove} icon={<Trash2 className="h-4 w-4" />}>
              Elimina
            </Button>
          </>
        }
      >
        <p className="text-[13.5px] text-bone/60">Usa questa opzione per richieste create per errore. Per una richiesta respinta dal forum usa invece «Annulla».</p>
      </Modal>
    </>
  );
}
