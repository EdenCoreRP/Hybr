"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, KeyRound, LockKeyhole, User } from "lucide-react";
import type { LoginResponse } from "@hybris/shared";
import { LogoMark } from "@/components/brand/Logo";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { api, ApiError } from "@/lib/api";
import { IntroOverlay } from "./IntroOverlay";

function loginError(err: unknown): string {
  if (!(err instanceof ApiError)) return "Errore imprevisto. Riprova.";
  switch (err.code) {
    case "invalid_credentials":
      return "Credenziali non valide.";
    case "too_many_attempts":
    case "rate_limited":
      return "Troppi tentativi. Attendi qualche minuto prima di riprovare.";
    case "account_disabled":
      return "Questo account non è attivo.";
    case "invalid_code":
      return "Codice non valido.";
    case "mfa_session_expired":
    case "mfa_session_missing":
      return "Verifica scaduta. Inserisci di nuovo le credenziali.";
    case "network":
      return err.message;
    default:
      return "Accesso non riuscito. Riprova.";
  }
}

export function LoginScreen({ motto }: { motto: string }) {
  const router = useRouter();
  const [stage, setStage] = useState<"credentials" | "mfa">("credentials");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  function done(r: Extract<LoginResponse, { stage: "ok" }>) {
    router.replace(r.mustChangePassword ? "/password" : "/dashboard");
    router.refresh();
  }

  async function submitCredentials(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<LoginResponse>("/auth/login", { method: "POST", body: { username, password } });
      if (r.stage === "mfa") {
        setStage("mfa");
        setPassword("");
        setTimeout(() => codeRef.current?.focus(), 30);
      } else {
        done(r);
        return;
      }
    } catch (err) {
      setError(loginError(err));
    }
    setBusy(false);
  }

  async function submitCode(e: FormEvent) {
    e.preventDefault();
    if (busy || code.length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<LoginResponse>("/auth/login/totp", { method: "POST", body: { code } });
      if (r.stage === "ok") {
        done(r);
        return;
      }
    } catch (err) {
      setError(loginError(err));
      setCode("");
      if (err instanceof ApiError && (err.code.startsWith("mfa_session") || err.status === 429)) setStage("credentials");
    }
    setBusy(false);
  }

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center px-5 py-12">
      <IntroOverlay />
      <div className="glass relative w-full max-w-[420px] animate-rise px-7 pb-7 pt-8 sm:px-9">
        <div className="flex flex-col items-center text-center">
          <LogoMark size={96} className="-my-2" />
          <h1 className="mt-3 text-[26px] font-black tracking-[0.06em]">HYBRIS</h1>
          <p className="mt-1.5 text-[10.5px] font-bold uppercase tracking-[0.18em] text-bone/45">Portale riservato — Accesso membri</p>
          {motto && <p className="mt-3 text-[13px] italic text-bone/45">“{motto}”</p>}
        </div>

        {stage === "credentials" ? (
          <form onSubmit={submitCredentials} className="mt-8 flex flex-col gap-5" noValidate>
            <Field label="Username" htmlFor="username">
              <Input
                id="username"
                name="username"
                icon={<User />}
                placeholder="Il tuo username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={busy}
                aria-invalid={!!error || undefined}
                autoFocus
              />
            </Field>
            <Field label="Password" htmlFor="password">
              <div className="relative">
                <Input
                  id="password"
                  name="password"
                  icon={<LockKeyhole />}
                  placeholder="••••••••"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={busy}
                  aria-invalid={!!error || undefined}
                  className="pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute inset-y-0 right-0 grid w-11 place-items-center text-bone/40 transition-colors hover:text-bone"
                  aria-label={showPassword ? "Nascondi password" : "Mostra password"}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </Field>
            <Button type="submit" variant="primary" size="lg" loading={busy} disabled={!username || !password} className="mt-1 w-full">
              Accedi al portale
            </Button>
          </form>
        ) : (
          <form onSubmit={submitCode} className="mt-8 flex flex-col gap-5" noValidate>
            <div className="flex items-start gap-3 rounded-[12px] border border-line bg-white/[0.03] p-3.5">
              <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-blood-bright" />
              <p className="text-[13px] text-bone/65">Inserisci il codice a 6 cifre della tua app di autenticazione.</p>
            </div>
            <Input
              ref={codeRef}
              id="code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              disabled={busy}
              aria-label="Codice di verifica"
              aria-invalid={!!error || undefined}
              className="!h-14 text-center font-mono !text-[24px] tracking-[0.5em]"
            />
            <Button type="submit" variant="primary" size="lg" loading={busy} disabled={code.length !== 6} className="w-full">
              Verifica
            </Button>
            <button
              type="button"
              onClick={() => {
                setStage("credentials");
                setCode("");
                setError(null);
              }}
              className="inline-flex items-center justify-center gap-1.5 text-[12.5px] font-medium text-bone/50 transition-colors hover:text-bone"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Torna alle credenziali
            </button>
          </form>
        )}

        <p
          role="alert"
          aria-live="assertive"
          className={`rounded-[10px] border border-blood-bright/30 bg-blood-bright/10 px-3 text-center text-[12.5px] font-medium text-[#ff6b74] transition-all duration-200 ${error ? "mt-5 py-2.5 opacity-100" : "mt-0 h-0 overflow-hidden border-transparent py-0 opacity-0"}`}
        >
          {error}
        </p>

        <p className="mt-6 text-center text-[11px] text-bone/30">Accesso riservato ai membri autorizzati · ogni accesso è registrato</p>
      </div>
    </main>
  );
}
