"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { LockKeyhole, LogOut } from "lucide-react";
import { PASSWORD_MIN } from "@hybris/shared";
import { LogoMark } from "@/components/brand/Logo";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { api, errorMessage } from "@/lib/api";

export function ForcedPasswordChange({ csrf, displayName, username }: { csrf: string; displayName: string; username: string }) {
  const router = useRouter();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tooShort = next.length > 0 && next.length < PASSWORD_MIN;
  const mismatch = confirm.length > 0 && confirm !== next;
  const containsUser = next.length > 0 && next.toLowerCase().includes(username.toLowerCase());
  const valid = current.length > 0 && next.length >= PASSWORD_MIN && next === confirm && !containsUser;
  const strength = Math.min(4, Math.floor(next.length / 5) + (/[^a-z0-9]/i.test(next) ? 1 : 0));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api("/me/password", { method: "POST", body: { currentPassword: current, newPassword: next }, csrf });
      router.replace("/dashboard");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  async function logout() {
    await api("/auth/logout", { method: "POST" }).catch(() => undefined);
    router.replace("/login");
    router.refresh();
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-12">
      <div className="glass w-full max-w-[440px] animate-rise px-7 pb-7 pt-8 sm:px-9">
        <div className="flex flex-col items-center text-center">
          <LogoMark size={72} className="-my-1" />
          <p className="eyebrow mt-3 !text-blood-bright">Primo accesso</p>
          <h1 className="mt-1.5 text-[24px] font-black tracking-tight">Imposta la tua password</h1>
          <p className="mt-2 text-[13.5px] text-bone/55">
            {displayName}, la password ricevuta è temporanea. Scegline una personale per entrare: una frase lunga che non usi altrove.
          </p>
        </div>
        <form onSubmit={submit} className="mt-7 flex flex-col gap-5" noValidate>
          <Field label="Password attuale" htmlFor="current">
            <Input id="current" type="password" icon={<LockKeyhole />} autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} disabled={busy} autoFocus />
          </Field>
          <Field
            label="Nuova password"
            htmlFor="next"
            error={tooShort ? `Almeno ${PASSWORD_MIN} caratteri (${next.length}/${PASSWORD_MIN})` : containsUser ? "Non può contenere lo username." : null}
            hint={`Minimo ${PASSWORD_MIN} caratteri.`}
          >
            <Input id="next" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} disabled={busy} aria-invalid={tooShort || containsUser || undefined} />
            <div className="mt-1 grid grid-cols-4 gap-1" aria-hidden="true">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className={`h-1 rounded-full transition-colors ${i < strength ? (strength >= 3 ? "bg-bone" : "bg-blood-bright") : "bg-white/[0.08]"}`} />
              ))}
            </div>
          </Field>
          <Field label="Conferma" htmlFor="confirm" error={mismatch ? "Le password non coincidono." : null}>
            <Input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} disabled={busy} aria-invalid={mismatch || undefined} />
          </Field>
          {error && (
            <p role="alert" className="rounded-[10px] border border-blood-bright/30 bg-blood-bright/10 px-3 py-2.5 text-center text-[12.5px] font-medium text-[#ff6b74]">
              {error}
            </p>
          )}
          <Button type="submit" variant="primary" size="lg" loading={busy} disabled={!valid} className="w-full">
            Salva ed entra
          </Button>
        </form>
        <button type="button" onClick={logout} className="mx-auto mt-5 flex items-center gap-2 text-[12.5px] font-medium text-bone/45 transition-colors hover:text-bone">
          <LogOut className="h-3.5 w-3.5" /> Esci
        </button>
      </div>
    </main>
  );
}
