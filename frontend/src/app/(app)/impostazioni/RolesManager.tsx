"use client";

import { useState, type FormEvent } from "react";
import { Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { PERMISSIONS, PERMISSION_KEYS, type PermissionKey, type RoleDetail, type RoleKind } from "@hybris/shared";
import { useMutation } from "@/components/providers/SessionProvider";
import { tint } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/Field";
import { Section } from "@/components/ui/Layout";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { ApiError, errorMessage } from "@/lib/api";

type Draft = { id?: string; name: string; kind: RoleKind; rank: number; color: string; description: string; permissions: PermissionKey[] };

function RoleModal({ draft, onClose, myRank, myPermissions }: { draft: Draft; onClose: () => void; myRank: number; myPermissions: string[] }) {
  const mutate = useMutation();
  const toast = useToast();
  const [d, setD] = useState(draft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = d.name.trim().length >= 2 && d.rank > myRank && /^#[0-9a-f]{6}$/i.test(d.color);

  async function submit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!valid) return;
    setBusy(true);
    setError(null);
    const body = { name: d.name.trim(), rank: d.rank, color: d.color, description: d.description.trim() || null, permissions: d.permissions };
    try {
      if (d.id) await mutate("PATCH", `/roles/${d.id}`, body);
      else await mutate("POST", "/roles", { ...body, kind: d.kind, description: body.description ?? undefined });
      toast.success(d.id ? "Ruolo aggiornato" : "Ruolo creato", d.name);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={d.id ? `Modifica ${draft.name}` : d.kind === "GRADE" ? "Nuovo grado" : "Nuovo incarico"}
      description="Puoi creare e modificare solo ruoli sotto il tuo grado e concedere solo permessi che possiedi."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Annulla
          </Button>
          <Button type="submit" form="role-form" variant="primary" loading={busy} disabled={!valid}>
            Salva
          </Button>
        </>
      }
    >
      <form id="role-form" onSubmit={submit} className="grid gap-5 sm:grid-cols-[1fr_140px_120px]" noValidate>
        <Field label="Nome" htmlFor="r-name">
          <Input id="r-name" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} maxLength={40} autoFocus />
        </Field>
        <Field label="Livello" htmlFor="r-rank" hint="Più basso = più alto" error={d.rank <= myRank ? `Deve essere > ${myRank}` : null}>
          <Input id="r-rank" type="number" min={myRank + 1} max={10000} value={d.rank} onChange={(e) => setD({ ...d, rank: Number(e.target.value) })} />
        </Field>
        <Field label="Colore" htmlFor="r-color">
          <div className="flex items-center gap-2">
            <input id="r-color" type="color" value={d.color} onChange={(e) => setD({ ...d, color: e.target.value })} className="h-11 w-11 cursor-pointer rounded-[10px] border border-line bg-transparent p-1" />
            <span className="font-mono text-[11.5px] text-bone/50">{d.color}</span>
          </div>
        </Field>
        <Field label="Descrizione" htmlFor="r-desc" className="sm:col-span-3">
          <Textarea id="r-desc" value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} maxLength={300} rows={2} className="!min-h-16" />
        </Field>
        <div className="sm:col-span-3">
          <p className="mb-3 text-[12.5px] font-semibold text-bone/80">Permessi</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {PERMISSION_KEYS.map((k) => (
              <Checkbox
                key={k}
                label={PERMISSIONS[k]}
                description={k}
                checked={d.permissions.includes(k)}
                disabled={!myPermissions.includes(k)}
                onChange={(e) => setD({ ...d, permissions: e.target.checked ? [...d.permissions, k] : d.permissions.filter((x) => x !== k) })}
              />
            ))}
          </div>
        </div>
        {error && (
          <p role="alert" className="rounded-[10px] border border-blood-bright/30 bg-blood-bright/10 px-3 py-2.5 text-[12.5px] font-medium text-[#ff6b74] sm:col-span-3">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

function RoleList({ title, kind, roles, myRank, myPermissions, onEdit }: {
  title: string;
  kind: RoleKind;
  roles: RoleDetail[];
  myRank: number;
  myPermissions: string[];
  onEdit: (d: Draft) => void;
}) {
  const mutate = useMutation();
  const toast = useToast();
  const nextRank = Math.max(myRank, ...roles.map((r) => r.rank)) + 10;

  return (
    <Section
      title={title}
      action={
        <Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => onEdit({ name: "", kind, rank: nextRank, color: "#8B0000", description: "", permissions: kind === "GRADE" ? ["dashboard.view", "members.read"] : [] })}>
          {kind === "GRADE" ? "Nuovo grado" : "Nuovo incarico"}
        </Button>
      }
    >
      {roles.length === 0 ? (
        <p className="py-6 text-center text-[13px] text-bone/40">Nessun ruolo.</p>
      ) : (
        <ul className="divide-y divide-line">
          {roles.map((r) => (
            <li key={r.id} className="flex items-center gap-4 py-3.5">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] font-mono text-[11px] font-bold" style={{ backgroundColor: tint(r.color, 0.16), color: r.color === "#E5E5E5" ? "#E5E5E5" : "#F2F2F2", border: `1px solid ${tint(r.color, 0.45)}` }}>
                {r.rank}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-[14.5px] font-bold">
                  {r.name}
                  {!r.editable && <Lock className="h-3.5 w-3.5 text-bone/35" aria-label="Non modificabile dal tuo grado" />}
                </p>
                <p className="truncate text-[12px] text-bone/45">
                  {r.memberCount} membri · {r.permissions?.length ?? 0} permessi{r.description ? ` · ${r.description}` : ""}
                </p>
              </div>
              {r.editable && (
                <div className="flex shrink-0 gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Pencil className="h-3.5 w-3.5" />}
                    onClick={() => onEdit({ id: r.id, name: r.name, kind: r.kind, rank: r.rank, color: r.color, description: r.description ?? "", permissions: r.permissions ?? [] })}
                  >
                    Modifica
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Elimina ${r.name}`}
                    icon={<Trash2 className="h-3.5 w-3.5" />}
                    disabled={r.memberCount > 0}
                    title={r.memberCount > 0 ? "Ancora assegnato a dei membri" : undefined}
                    onClick={async () => {
                      try {
                        await mutate("DELETE", `/roles/${r.id}`);
                        toast.success("Ruolo eliminato", r.name);
                      } catch (err) {
                        toast.error("Eliminazione non riuscita", errorMessage(err));
                      }
                    }}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {kind === "GRADE" && myPermissions.length > 0 && <p className="pb-3 pt-1 text-[11.5px] text-bone/35">Il tuo grado ha livello {myRank}: puoi gestire solo i gradi con livello più alto.</p>}
    </Section>
  );
}

export function RolesManager({ roles, myRank, myPermissions }: { roles: RoleDetail[]; myRank: number; myPermissions: string[] }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  return (
    <>
      <div className="grid gap-6 xl:grid-cols-2">
        <RoleList title="Gradi" kind="GRADE" roles={roles.filter((r) => r.kind === "GRADE")} myRank={myRank} myPermissions={myPermissions} onEdit={setDraft} />
        <RoleList title="Incarichi" kind="ASSIGNMENT" roles={roles.filter((r) => r.kind === "ASSIGNMENT")} myRank={myRank} myPermissions={myPermissions} onEdit={setDraft} />
      </div>
      {draft && <RoleModal draft={draft} onClose={() => setDraft(null)} myRank={myRank} myPermissions={myPermissions} />}
    </>
  );
}
