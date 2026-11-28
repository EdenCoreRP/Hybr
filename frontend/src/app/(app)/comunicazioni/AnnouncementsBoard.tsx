"use client";

import { useState, type FormEvent } from "react";
import { Lock, Megaphone, MoreHorizontal, Pencil, Pin, PinOff, Plus, Trash2 } from "lucide-react";
import type { Announcement, AnnouncementKind, RoleDetail } from "@hybris/shared";
import { SkinHead } from "@/components/minecraft/SkinHead";
import { useMutation, useSession } from "@/components/providers/SessionProvider";
import { KindTag } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/Field";
import { EmptyState } from "@/components/ui/Layout";
import { Modal } from "@/components/ui/Modal";
import { MenuItem, Popover } from "@/components/ui/Popover";
import { RelativeTime } from "@/components/ui/RelativeTime";
import { useToast } from "@/components/ui/Toast";
import { errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { KIND_LABEL } from "@/lib/labels";

function Composer({ open, onClose, grades, editing, canPin }: { open: boolean; onClose: () => void; grades: RoleDetail[]; editing: Announcement | null; canPin: boolean }) {
  const session = useSession();
  const mutate = useMutation();
  const toast = useToast();
  const [kind, setKind] = useState<AnnouncementKind>(editing?.kind ?? "NEWS");
  const [title, setTitle] = useState(editing?.title ?? "");
  const [body, setBody] = useState(editing?.body ?? "");
  const [audience, setAudience] = useState(editing?.audienceRank != null ? String(editing.audienceRank) : "");
  const [pinned, setPinned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const myRank = session.user.rank ?? Number.MAX_SAFE_INTEGER;
  const valid = title.trim().length >= 3 && body.trim().length > 0;

  async function submit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    const payload = { kind, title: title.trim(), body: body.trim(), audienceRank: audience ? Number(audience) : null };
    try {
      if (editing) await mutate("PATCH", `/announcements/${editing.id}`, payload);
      else await mutate("POST", "/announcements", { ...payload, pinned: canPin && pinned });
      toast.success(editing ? "Comunicazione aggiornata" : "Comunicazione pubblicata");
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={editing ? "Modifica comunicazione" : "Nuova comunicazione"}
      description={!editing ? "Comunicazioni ufficiali e avvisi inviano una notifica a chi può leggerli." : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Annulla
          </Button>
          <Button type="submit" form="ann-form" variant="primary" loading={busy} disabled={!valid}>
            {editing ? "Salva" : "Pubblica"}
          </Button>
        </>
      }
    >
      <form id="ann-form" onSubmit={submit} className="grid gap-5 sm:grid-cols-2" noValidate>
        <Field label="Tipo" htmlFor="ann-kind">
          <Select id="ann-kind" value={kind} onChange={(e) => setKind(e.target.value as AnnouncementKind)}>
            {(["NEWS", "OFFICIAL", "ALERT"] as const).map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Visibile a" htmlFor="ann-aud">
          <Select id="ann-aud" value={audience} onChange={(e) => setAudience(e.target.value)}>
            <option value="">Tutti i membri</option>
            {grades
              .filter((g) => g.rank >= myRank)
              .map((g) => (
                <option key={g.id} value={g.rank}>
                  Da {g.name} in su
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Titolo" htmlFor="ann-title" className="sm:col-span-2">
          <Input id="ann-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} autoFocus />
        </Field>
        <Field label="Testo" htmlFor="ann-body" className="sm:col-span-2">
          <Textarea id="ann-body" value={body} onChange={(e) => setBody(e.target.value)} maxLength={8000} rows={8} />
        </Field>
        {canPin && !editing && <Checkbox label="Fissa in cima alla bacheca" checked={pinned} onChange={(e) => setPinned(e.target.checked)} className="sm:col-span-2" />}
        {error && (
          <p role="alert" className="rounded-[10px] border border-blood-bright/30 bg-blood-bright/10 px-3 py-2.5 text-[12.5px] font-medium text-[#ff6b74] sm:col-span-2">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

export function AnnouncementsBoard({ items, grades, canWrite, canManage }: { items: Announcement[]; grades: RoleDetail[]; canWrite: boolean; canManage: boolean }) {
  const mutate = useMutation();
  const toast = useToast();
  const [composer, setComposer] = useState<{ open: boolean; editing: Announcement | null }>({ open: false, editing: null });
  const [deleting, setDeleting] = useState<Announcement | null>(null);
  const [busy, setBusy] = useState(false);
  const audienceName = (rank: number | null) => (rank === null ? null : grades.find((g) => g.rank === rank)?.name ?? `livello ${rank}`);

  return (
    <>
      {canWrite && (
        <div className="mb-5 flex justify-end">
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setComposer({ open: true, editing: null })}>
            Nuova comunicazione
          </Button>
        </div>
      )}
      {items.length === 0 ? (
        <EmptyState icon={<Megaphone />} title="Nessuna comunicazione." description={canWrite ? "Pubblica la prima comunicazione per i membri." : undefined} />
      ) : (
        <div className="grid gap-4">
          {items.map((a) => (
            <article key={a.id} className={`glass p-5 sm:p-6 ${a.pinned ? "!border-blood-bright/35" : ""} ${a.kind === "ALERT" ? "shadow-[inset_3px_0_0_#C1121F]" : ""}`}>
              <header className="flex flex-wrap items-center gap-2">
                <KindTag kind={a.kind} />
                {a.pinned && (
                  <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-blood-bright">
                    <Pin className="h-3.5 w-3.5" /> Fissata
                  </span>
                )}
                {a.audienceRank !== null && (
                  <span className="inline-flex items-center gap-1 text-[11.5px] text-bone/45">
                    <Lock className="h-3.5 w-3.5" /> Da {audienceName(a.audienceRank)} in su
                  </span>
                )}
                <span className="ml-auto text-[12px] text-bone/40" title={formatDateTime(a.createdAt)}>
                  <RelativeTime iso={a.createdAt} />
                  {a.editedAt && " · modificata"}
                </span>
                {(a.canEdit || canManage) && (
                  <Popover
                    className="w-48"
                    trigger={({ toggle, open }) => (
                      <button type="button" onClick={toggle} aria-expanded={open} aria-label="Azioni" className="grid h-8 w-8 place-items-center rounded-full text-bone/45 hover:bg-white/[0.06] hover:text-bone">
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    )}
                  >
                    {(close) => (
                      <div className="py-1.5">
                        {a.canEdit && (
                          <MenuItem
                            icon={<Pencil className="h-4 w-4 text-bone/50" />}
                            onSelect={() => {
                              close();
                              setComposer({ open: true, editing: a });
                            }}
                          >
                            Modifica
                          </MenuItem>
                        )}
                        {canManage && (
                          <MenuItem
                            icon={a.pinned ? <PinOff className="h-4 w-4 text-bone/50" /> : <Pin className="h-4 w-4 text-bone/50" />}
                            onSelect={async () => {
                              close();
                              try {
                                await mutate("POST", `/announcements/${a.id}/pin`, { pinned: !a.pinned });
                              } catch (err) {
                                toast.error("Operazione non riuscita", errorMessage(err));
                              }
                            }}
                          >
                            {a.pinned ? "Togli dalla cima" : "Fissa in cima"}
                          </MenuItem>
                        )}
                        {a.canEdit && (
                          <MenuItem
                            danger
                            icon={<Trash2 className="h-4 w-4" />}
                            onSelect={() => {
                              close();
                              setDeleting(a);
                            }}
                          >
                            Elimina
                          </MenuItem>
                        )}
                      </div>
                    )}
                  </Popover>
                )}
              </header>
              <h2 className="mt-3 text-[20px] font-black tracking-tight">{a.title}</h2>
              <p className="mt-2 whitespace-pre-line break-words text-[14.5px] leading-relaxed text-bone/75">{a.body}</p>
              {a.author && (
                <footer className="mt-4 flex items-center gap-2 border-t border-line pt-3 text-[12.5px] text-bone/50">
                  <SkinHead uuid={a.author.minecraftUuid} name={a.author.displayName} size={24} round />
                  <span className="font-semibold text-bone/75">{a.author.displayName}</span>
                </footer>
              )}
            </article>
          ))}
        </div>
      )}

      {composer.open && <Composer open onClose={() => setComposer({ open: false, editing: null })} grades={grades} editing={composer.editing} canPin={canManage} />}
      <Modal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Eliminare la comunicazione?"
        description={deleting?.title}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              Annulla
            </Button>
            <Button
              variant="danger"
              loading={busy}
              icon={<Trash2 className="h-4 w-4" />}
              onClick={async () => {
                if (!deleting) return;
                setBusy(true);
                try {
                  await mutate("DELETE", `/announcements/${deleting.id}`);
                  toast.success("Comunicazione eliminata");
                  setDeleting(null);
                } catch (err) {
                  toast.error("Eliminazione non riuscita", errorMessage(err));
                }
                setBusy(false);
              }}
            >
              Elimina
            </Button>
          </>
        }
      >
        <p className="text-[13.5px] text-bone/60">Resta traccia dell&apos;operazione nel registro attività.</p>
      </Modal>
    </>
  );
}
