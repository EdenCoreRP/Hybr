"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Link2, UserPlus } from "lucide-react";
import { NICKNAME_RE, TELEGRAM_RE, USERNAME_RE } from "@hybris/shared";
import { useMutation } from "@/components/providers/SessionProvider";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { Field, Input, Select } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { cleanTelegram, TelegramField } from "@/components/ui/TelegramField";
import { useToast } from "@/components/ui/Toast";
import { errorMessage } from "@/lib/api";

type Created = { id: string; username: string; temporaryPassword: string };
type GradeOption = { id: string; name: string };

/**
 * "Aggiungi membro": creates the account (temporary password shown once), optionally linking the
 * Minecraft account and Telegram in the same step. `variant="tile"` renders a dashed card for grids.
 */
export function CreateMemberButton({ grades, defaultGradeId, variant = "button" }: { grades: GradeOption[]; defaultGradeId?: string; variant?: "button" | "tile" }) {
  const mutate = useMutation();
  const toast = useToast();
  const router = useRouter();
  const initialGrade = defaultGradeId ?? grades[grades.length - 1]?.id ?? "";
  const [open, setOpen] = useState(false);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [nickname, setNickname] = useState("");
  const [telegram, setTelegram] = useState("");
  const [gradeId, setGradeId] = useState(initialGrade);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);

  const normalized = username.trim().toLowerCase();
  const usernameValid = USERNAME_RE.test(normalized);
  const nick = nickname.trim();
  const nickValid = nick === "" || NICKNAME_RE.test(nick);
  const tg = cleanTelegram(telegram);
  const tgValid = tg === "" || TELEGRAM_RE.test(tg);
  const valid = usernameValid && displayName.trim().length >= 2 && !!gradeId && nickValid && tgValid;

  function reset() {
    setUsername("");
    setDisplayName("");
    setNickname("");
    setTelegram("");
    setGradeId(initialGrade);
    setError(null);
    setCreated(null);
    setBusy(false);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      const r = await mutate<Created>("POST", "/members", {
        username: normalized,
        displayName: displayName.trim(),
        gradeId,
        ...(nick ? { nickname: nick } : {}),
        ...(tg ? { telegram: tg } : {}),
      });
      setCreated(r);
      toast.success("Membro aggiunto", displayName.trim());
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  }

  return (
    <>
      {variant === "tile" ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="group flex h-full min-h-[232px] w-full flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] border-2 border-dashed border-line text-bone/45 transition-[border-color,color,background-color] duration-200 hover:border-blood-bright/50 hover:bg-blood-bright/[0.05] hover:text-bone"
        >
          <span className="grid h-12 w-12 place-items-center rounded-full border border-line bg-white/[0.03] transition-transform duration-300 group-hover:scale-110 group-hover:border-blood-bright/50">
            <UserPlus className="h-5 w-5" />
          </span>
          <span className="text-[12.5px] font-bold uppercase tracking-[0.12em]">Aggiungi membro</span>
        </button>
      ) : (
        <Button variant="primary" icon={<UserPlus className="h-4 w-4" />} onClick={() => setOpen(true)}>
          Aggiungi membro
        </Button>
      )}
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          reset();
        }}
        title={created ? "Membro aggiunto" : "Aggiungi membro"}
        description={created ? undefined : "Nessuna registrazione pubblica: gli account si creano solo da qui."}
        footer={
          created ? (
            <Button
              variant="primary"
              onClick={() => {
                setOpen(false);
                const id = created.id;
                reset();
                router.push(`/membri/${id}`);
              }}
            >
              Vai al profilo
            </Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Annulla
              </Button>
              <Button type="submit" form="create-member" variant="primary" loading={busy} disabled={!valid}>
                Aggiungi
              </Button>
            </>
          )
        }
      >
        {created ? (
          <div className="flex flex-col gap-4">
            <p className="text-[13.5px] text-bone/70">
              Comunica a <span className="text-bone">{displayName.trim() || created.username}</span> le credenziali in privato. Al primo accesso dovrà scegliere una nuova password.
            </p>
            <div className="flex items-center justify-between gap-3 rounded-[12px] border border-line bg-black/30 px-4 py-3">
              <span className="text-[12px] text-bone/50">Username</span>
              <span className="flex items-center gap-2">
                <code className="font-mono text-[14px] text-bone">{created.username}</code>
                <CopyButton value={created.username} label="Copia username" />
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-[12px] border border-blood/60 bg-ink px-4 py-3">
              <span className="flex items-center gap-3">
                <KeyRound className="h-4 w-4 text-blood-bright" />
                <code className="font-mono text-[16px] tracking-[0.08em] text-bone">{created.temporaryPassword}</code>
              </span>
              <CopyButton value={created.temporaryPassword} label="Copia password" />
            </div>
            <p className="eyebrow !text-blood-bright">Mostrata una sola volta · non viene salvata in chiaro</p>
          </div>
        ) : (
          <form id="create-member" onSubmit={submit} className="flex flex-col gap-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nome" htmlFor="new-display" hint="Come appare nel portale">
                <Input id="new-display" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={48} autoFocus />
              </Field>
              <Field label="Grado" htmlFor="new-grade">
                <Select id="new-grade" value={gradeId} onChange={(e) => setGradeId(e.target.value)}>
                  {grades.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Username di accesso" htmlFor="new-username" hint="3-32 caratteri: a-z, 0-9, _ . -" error={username && !usernameValid ? "Username non valido." : null}>
              <Input id="new-username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" spellCheck={false} />
            </Field>
            <Field label="Nickname Minecraft" htmlFor="new-nick" hint="Facoltativo · verificato su Mojang e collegato subito" error={!nickValid ? "Nickname Minecraft non valido." : null}>
              <Input id="new-nick" icon={<Link2 />} value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={16} spellCheck={false} />
            </Field>
            <TelegramField id="new-tg" value={telegram} onChange={setTelegram} />
            {error && (
              <p role="alert" className="text-[12.5px] text-blood-bright">
                {error}
              </p>
            )}
          </form>
        )}
      </Modal>
    </>
  );
}
