"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, UserPlus } from "lucide-react";
import { USERNAME_RE, type RoleDetail } from "@hybris/shared";
import { useMutation } from "@/components/providers/SessionProvider";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { Field, Input, Select } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { errorMessage } from "@/lib/api";

type Created = { id: string; username: string; temporaryPassword: string };

export function CreateMemberButton({ grades }: { grades: RoleDetail[] }) {
  const mutate = useMutation();
  const toast = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [gradeId, setGradeId] = useState(grades[grades.length - 1]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);

  const normalized = username.trim().toLowerCase();
  const usernameValid = USERNAME_RE.test(normalized);

  function reset() {
    setUsername("");
    setDisplayName("");
    setError(null);
    setCreated(null);
    setBusy(false);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!usernameValid || displayName.trim().length < 2 || !gradeId) return;
    setBusy(true);
    setError(null);
    try {
      const r = await mutate<Created>("POST", "/members", { username: normalized, displayName: displayName.trim(), gradeId });
      setCreated(r);
      toast.success("Account creato", `@${r.username}`);
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  }

  return (
    <>
      <Button variant="primary" icon={<UserPlus className="h-4 w-4" />} onClick={() => setOpen(true)}>
        Nuovo account
      </Button>
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          reset();
        }}
        title={created ? "Account creato" : "Nuovo account"}
        description={created ? undefined : "Nessuna registrazione pubblica: gli account vengono creati solo da qui."}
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
              <Button type="submit" form="create-member" variant="primary" loading={busy} disabled={!usernameValid || displayName.trim().length < 2}>
                Crea account
              </Button>
            </>
          )
        }
      >
        {created ? (
          <div className="flex flex-col gap-4">
            <p className="text-[13.5px] text-bone/70">
              Comunica a <span className="text-bone">@{created.username}</span> questa password temporanea attraverso un canale privato. Al primo accesso dovrà sceglierne una nuova.
            </p>
            <div className="flex items-center justify-between gap-3 border border-blood/60 bg-ink px-4 py-3">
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
            <Field label="Username" htmlFor="new-username" hint="3-32 caratteri: lettere minuscole, numeri, _ . -" error={username && !usernameValid ? "Username non valido." : null}>
              <Input id="new-username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" spellCheck={false} autoFocus />
            </Field>
            <Field label="Nome visualizzato" htmlFor="new-display">
              <Input id="new-display" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={48} />
            </Field>
            <Field label="Grado" htmlFor="new-grade" hint="Puoi assegnare solo gradi inferiori al tuo.">
              <Select id="new-grade" value={gradeId} onChange={(e) => setGradeId(e.target.value)}>
                {grades.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </Select>
            </Field>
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
