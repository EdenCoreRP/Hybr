"use client";

import { useState } from "react";
import { KeyRound, Link2, LogOut, ShieldOff, TriangleAlert, Unlink, UserCog, X } from "lucide-react";
import { PERMISSIONS, PERMISSION_KEYS, TELEGRAM_RE, type MemberProfile, type MemberStatus, type PermissionKey, type RoleDetail } from "@hybris/shared";
import { useCan, useMutation, useSession } from "@/components/providers/SessionProvider";
import { Pill } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { Checkbox, Field, Input, Select } from "@/components/ui/Field";
import { Section } from "@/components/ui/Layout";
import { cleanTelegram, TelegramField } from "@/components/ui/TelegramField";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { STATUS_LABEL } from "@/lib/labels";

export function MemberAdmin({ member, grades, assignments, isSelf }: { member: MemberProfile; grades: RoleDetail[]; assignments: RoleDetail[]; isSelf: boolean }) {
  const session = useSession();
  const can = useCan();
  const mutate = useMutation();
  const toast = useToast();
  const myRank = session.user.rank ?? Number.MAX_SAFE_INTEGER;
  const manage = !isSelf && member.canManage;

  const [gradeId, setGradeId] = useState(member.grade?.id ?? "");
  const [reason, setReason] = useState("");
  const [nickname, setNickname] = useState(member.minecraft?.nickname ?? "");
  const [telegram, setTelegram] = useState(member.telegram ?? "");
  const [status, setStatus] = useState<MemberStatus>(member.status);
  const [busy, setBusy] = useState<string | null>(null);
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [unlinkOpen, setUnlinkOpen] = useState(false);
  const [unlinkReason, setUnlinkReason] = useState("");
  const [perms, setPerms] = useState<PermissionKey[]>(member.directPermissions);
  const [newAssignment, setNewAssignment] = useState("");

  const assignableGrades = grades.filter((g) => g.rank > myRank);
  const assignableRoles = assignments.filter((a) => a.rank > myRank && !member.assignments.some((x) => x.id === a.id));

  async function run(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key);
    try {
      await fn();
      toast.success(ok);
    } catch (err) {
      toast.error("Operazione non riuscita", errorMessage(err));
    }
    setBusy(null);
  }

  return (
    <>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {manage && can("warns.manage") && (
          <Section title="Warn" bodyClassName="px-5 pb-5">
            <div className="flex flex-col gap-3">
              {member.warns.filter((w) => !w.revokedAt).length === 0 ? (
                <p className="text-[13px] text-bone/45">Nessun warn attivo.</p>
              ) : (
                <ul className="stagger space-y-2">
                  {member.warns
                    .filter((w) => !w.revokedAt)
                    .map((w) => (
                      <li key={w.id} className="flex items-center gap-3 rounded-[12px] border border-[#E0A030]/30 bg-[#E0A030]/[0.07] px-3.5 py-2.5">
                        <TriangleAlert className="h-4 w-4 shrink-0 text-[#f0c060]" />
                        <div className="min-w-0 flex-1">
                          <p className="text-[13.5px] font-semibold">Inattività</p>
                          <p className="text-[11.5px] text-bone/45">
                            {formatDateTime(w.createdAt)}
                            {w.issuedBy && ` · da ${w.issuedBy.displayName}`}
                          </p>
                        </div>
                        <Button size="sm" variant="ghost" loading={busy === `warn-${w.id}`} onClick={() => run(`warn-${w.id}`, () => mutate("DELETE", `/members/${member.id}/warns/${w.id}`), "Warn tolto")}>
                          Togli
                        </Button>
                      </li>
                    ))}
                </ul>
              )}
              <Button
                className="self-start"
                icon={<TriangleAlert className="h-4 w-4" />}
                loading={busy === "warn"}
                onClick={() => run("warn", () => mutate("POST", `/members/${member.id}/warns`, { type: "INATTIVITA" }), "Warn per inattività assegnato")}
              >
                Warn per inattività
              </Button>
            </div>
          </Section>
        )}

        {manage && can("grade.assign") && (
          <Section title="Grado" bodyClassName="px-5 pb-5">
            <div className="flex flex-col gap-3">
              <Select value={gradeId} onChange={(e) => setGradeId(e.target.value)} aria-label="Nuovo grado">
                <option value="">Nessun grado</option>
                {member.grade && !assignableGrades.some((g) => g.id === member.grade!.id) && <option value={member.grade.id}>{member.grade.name} (attuale)</option>}
                {assignableGrades.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </Select>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivazione (facoltativa)" maxLength={300} aria-label="Motivazione" />
              <Button
                variant="primary"
                loading={busy === "grade"}
                disabled={gradeId === (member.grade?.id ?? "")}
                onClick={() => run("grade", () => mutate("POST", `/members/${member.id}/grade`, { gradeId: gradeId || null, reason: reason.trim() || undefined }), "Grado aggiornato")}
              >
                Salva grado
              </Button>
            </div>
          </Section>
        )}

        {can("account.manage") && (isSelf || manage) && (
          <Section title="Account Minecraft" bodyClassName="px-5 pb-5">
            <div className="flex flex-col gap-3">
              <p className="text-[12.5px] text-bone/50">Il nickname viene verificato su Mojang e collegato tramite UUID: i cambi di nome vengono seguiti in automatico.</p>
              <div className="flex gap-2">
                <Input icon={<Link2 />} value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="Nickname Minecraft" maxLength={16} spellCheck={false} aria-label="Nickname Minecraft" />
                <Button
                  loading={busy === "mc"}
                  disabled={!/^[A-Za-z0-9_]{3,16}$/.test(nickname.trim()) || nickname.trim().toLowerCase() === member.minecraft?.nickname.toLowerCase()}
                  onClick={() => run("mc", () => mutate("PUT", `/members/${member.id}/minecraft`, { nickname: nickname.trim() }), "Account Minecraft collegato")}
                >
                  Collega
                </Button>
              </div>
              {member.minecraft && manage && (
                <Button variant="ghost" icon={<Unlink className="h-4 w-4" />} onClick={() => setUnlinkOpen(true)} className="self-start">
                  Scollega {member.minecraft.nickname}
                </Button>
              )}
            </div>
          </Section>
        )}

        {manage && can("members.update") && (
          <Section title="Telegram" bodyClassName="px-5 pb-5">
            <div className="flex flex-col gap-3">
              <TelegramField id="adm-tg" label="Username Telegram" value={telegram} onChange={setTelegram} />
              <Button
                className="self-start"
                loading={busy === "tg"}
                disabled={cleanTelegram(telegram) === (member.telegram ?? "") || (cleanTelegram(telegram) !== "" && !TELEGRAM_RE.test(cleanTelegram(telegram)))}
                onClick={() => run("tg", () => mutate("PATCH", `/members/${member.id}`, { telegram: cleanTelegram(telegram) }), "Telegram aggiornato")}
              >
                Salva Telegram
              </Button>
            </div>
          </Section>
        )}

        {manage && can("account.manage") && (
          <Section title="Account" bodyClassName="px-5 pb-5">
            <div className="flex flex-col gap-4">
              <div className="flex gap-2">
                <Select value={status} onChange={(e) => setStatus(e.target.value as MemberStatus)} aria-label="Stato account">
                  {(["ACTIVE", "REMOVED"] as const).map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABEL[s]}
                    </option>
                  ))}
                </Select>
                <Button loading={busy === "status"} disabled={status === member.status} onClick={() => run("status", () => mutate("POST", `/members/${member.id}/status`, { status }), "Stato aggiornato")}>
                  Applica
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  icon={<KeyRound className="h-4 w-4" />}
                  loading={busy === "pw"}
                  onClick={() =>
                    run(
                      "pw",
                      async () => {
                        const r = await mutate<{ temporaryPassword: string }>("POST", `/members/${member.id}/reset-password`);
                        setTempPassword(r.temporaryPassword);
                      },
                      "Password reimpostata",
                    )
                  }
                >
                  Reimposta password
                </Button>
                {member.totpEnabled && (
                  <Button icon={<ShieldOff className="h-4 w-4" />} loading={busy === "2fa"} onClick={() => run("2fa", () => mutate("POST", `/members/${member.id}/reset-2fa`), "2FA reimpostata")}>
                    Reimposta 2FA
                  </Button>
                )}
                <Button icon={<LogOut className="h-4 w-4" />} loading={busy === "sess"} onClick={() => run("sess", () => mutate("POST", `/members/${member.id}/sessions/revoke`), "Sessioni chiuse")}>
                  Chiudi sessioni
                </Button>
              </div>
            </div>
          </Section>
        )}

        {manage && can("assignment.manage") && assignments.length > 0 && (
          <Section title="Incarichi" bodyClassName="px-5 pb-5">
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2">
                {member.assignments.length === 0 && <p className="text-[12.5px] text-bone/40">Nessun incarico.</p>}
                {member.assignments.map((a) => (
                  <span key={a.id} className="inline-flex items-center gap-1">
                    <Pill color={a.color}>{a.name}</Pill>
                    {a.rank > myRank && (
                      <button
                        type="button"
                        aria-label={`Rimuovi ${a.name}`}
                        className="grid h-6 w-6 place-items-center rounded-full text-bone/40 hover:bg-white/[0.06] hover:text-bone"
                        onClick={() => run(`rm-${a.id}`, () => mutate("DELETE", `/members/${member.id}/assignments/${a.id}`), "Incarico rimosso")}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
              {assignableRoles.length > 0 && (
                <div className="flex gap-2">
                  <Select value={newAssignment} onChange={(e) => setNewAssignment(e.target.value)} aria-label="Nuovo incarico">
                    <option value="">Aggiungi incarico…</option>
                    {assignableRoles.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </Select>
                  <Button
                    disabled={!newAssignment}
                    loading={busy === "assign"}
                    onClick={() =>
                      run(
                        "assign",
                        async () => {
                          await mutate("POST", `/members/${member.id}/assignments`, { roleId: newAssignment });
                          setNewAssignment("");
                        },
                        "Incarico assegnato",
                      )
                    }
                  >
                    Aggiungi
                  </Button>
                </div>
              )}
            </div>
          </Section>
        )}

        {manage && can("permission.manage") && (
          <Section title="Permessi aggiuntivi" className="lg:col-span-2" bodyClassName="px-5 pb-5">
            <p className="mb-4 text-[12.5px] text-bone/50">Si sommano a quelli del grado. Puoi concedere solo permessi che possiedi.</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {PERMISSION_KEYS.map((k) => (
                <Checkbox
                  key={k}
                  label={PERMISSIONS[k]}
                  description={member.effectivePermissions?.includes(k) && !perms.includes(k) ? "Già incluso dal grado" : k}
                  checked={perms.includes(k)}
                  disabled={!session.permissions.includes(k)}
                  onChange={(e) => setPerms((p) => (e.target.checked ? [...p, k] : p.filter((x) => x !== k)))}
                />
              ))}
            </div>
            <Button
              className="mt-5"
              variant="primary"
              icon={<UserCog className="h-4 w-4" />}
              loading={busy === "perms"}
              disabled={[...perms].sort().join() === [...member.directPermissions].sort().join()}
              onClick={() => run("perms", () => mutate("PUT", `/members/${member.id}/permissions`, { permissions: perms }), "Permessi aggiornati")}
            >
              Salva permessi
            </Button>
          </Section>
        )}
      </div>

      <Modal
        open={tempPassword !== null}
        onClose={() => setTempPassword(null)}
        title="Nuova password temporanea"
        description={`Comunicala a ${member.displayName} in privato: dovrà cambiarla al primo accesso.`}
        footer={
          <Button variant="primary" onClick={() => setTempPassword(null)}>
            Fatto
          </Button>
        }
      >
        <div className="flex items-center justify-between gap-3 rounded-[12px] border border-blood/60 bg-black/30 px-4 py-3">
          <code className="font-mono text-[17px] tracking-[0.08em]">{tempPassword}</code>
          {tempPassword && <CopyButton value={tempPassword} label="Copia password" />}
        </div>
        <p className="mt-3 text-[12px] text-bone/45">Mostrata una sola volta. Tutte le sessioni del membro sono state chiuse.</p>
      </Modal>

      <Modal
        open={unlinkOpen}
        onClose={() => setUnlinkOpen(false)}
        title="Scollega account Minecraft"
        description="L'operazione viene registrata con la motivazione."
        footer={
          <>
            <Button variant="ghost" onClick={() => setUnlinkOpen(false)}>
              Annulla
            </Button>
            <Button
              variant="danger"
              loading={busy === "unlink"}
              disabled={unlinkReason.trim().length < 3}
              onClick={() =>
                run(
                  "unlink",
                  async () => {
                    await mutate("POST", `/members/${member.id}/minecraft/unlink`, { reason: unlinkReason.trim() });
                    setUnlinkOpen(false);
                    setNickname("");
                  },
                  "Account scollegato",
                )
              }
            >
              Scollega
            </Button>
          </>
        }
      >
        <Field label="Motivazione" htmlFor="unlink-reason">
          <Input id="unlink-reason" value={unlinkReason} onChange={(e) => setUnlinkReason(e.target.value)} maxLength={300} autoFocus />
        </Field>
      </Modal>
    </>
  );
}
