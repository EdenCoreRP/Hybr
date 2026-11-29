"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, Copy, LogOut, MonitorSmartphone, ShieldCheck, ShieldOff, Unlink } from "lucide-react";
import { PASSWORD_MIN, TELEGRAM_RE, type ActiveSession, type LinkStatus, type StartLinkResponse, type TotpSetupResponse } from "@hybris/shared";
import { SkinHead } from "@/components/minecraft/SkinHead";
import { useMutation } from "@/components/providers/SessionProvider";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { cleanTelegram, TelegramField } from "@/components/ui/TelegramField";
import { RelativeTime } from "@/components/ui/RelativeTime";
import { useToast } from "@/components/ui/Toast";
import { errorMessage } from "@/lib/api";
import { describeUserAgent, formatDate, formatTime } from "@/lib/format";

export function ProfileForm({ displayName, about, telegram }: { displayName: string; about: string | null; telegram: string | null }) {
  const mutate = useMutation();
  const toast = useToast();
  const [name, setName] = useState(displayName);
  const [bio, setBio] = useState(about ?? "");
  const [tg, setTg] = useState(telegram ?? "");
  const [busy, setBusy] = useState(false);
  const tgClean = cleanTelegram(tg);
  const tgValid = tgClean === "" || TELEGRAM_RE.test(tgClean);
  const dirty = name.trim() !== displayName || bio.trim() !== (about ?? "") || tgClean !== (telegram ?? "");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!tgValid) return;
    setBusy(true);
    try {
      await mutate("PATCH", "/me/profile", { displayName: name.trim(), about: bio.trim() || null, telegram: tgClean });
      toast.success("Profilo aggiornato");
    } catch (err) {
      toast.error("Salvataggio non riuscito", errorMessage(err));
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Nome visualizzato" htmlFor="p-name">
        <Input id="p-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={48} />
      </Field>
      <TelegramField id="p-tg" value={tg} onChange={setTg} />
      <Field label="Presentazione" htmlFor="p-about" hint={`${bio.length}/500`}>
        <Textarea id="p-about" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={500} rows={3} />
      </Field>
      <Button type="submit" variant="primary" loading={busy} disabled={!dirty || name.trim().length < 2 || !tgValid} className="self-start">
        Salva
      </Button>
    </form>
  );
}

export function PasswordForm({ username }: { username: string }) {
  const mutate = useMutation();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const valid = current.length > 0 && next.length >= PASSWORD_MIN && next === confirm && !next.toLowerCase().includes(username.toLowerCase());

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    try {
      await mutate("POST", "/me/password", { currentPassword: current, newPassword: next });
      toast.success("Password modificata", "Le altre sessioni sono state chiuse.");
      setCurrent("");
      setNext("");
      setConfirm("");
    } catch (err) {
      toast.error("Modifica non riuscita", errorMessage(err));
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Password attuale" htmlFor="pw-cur">
        <Input id="pw-cur" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nuova password" htmlFor="pw-new" error={next && next.length < PASSWORD_MIN ? `Almeno ${PASSWORD_MIN} caratteri` : null}>
          <Input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Field label="Conferma" htmlFor="pw-conf" error={confirm && confirm !== next ? "Non coincide" : null}>
          <Input id="pw-conf" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
      </div>
      <Button type="submit" variant="primary" loading={busy} disabled={!valid} className="self-start">
        Cambia password
      </Button>
    </form>
  );
}

export function TwoFactor({ enabled }: { enabled: boolean }) {
  const mutate = useMutation();
  const toast = useToast();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<TotpSetupResponse | null>(null);
  const [busy, setBusy] = useState(false);

  async function start(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      setSetup(await mutate<TotpSetupResponse>("POST", "/me/2fa/setup", { password }, { refresh: false }));
      setPassword("");
    } catch (err) {
      toast.error("Configurazione non riuscita", errorMessage(err));
    }
    setBusy(false);
  }

  async function confirm(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await mutate("POST", "/me/2fa/enable", { code });
      toast.success("2FA attivata", "Le altre sessioni sono state chiuse.");
      setSetup(null);
      setCode("");
    } catch (err) {
      toast.error("Codice non valido", errorMessage(err));
    }
    setBusy(false);
  }

  async function disable(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await mutate("POST", "/me/2fa/disable", { password, code });
      toast.success("2FA disattivata");
      setPassword("");
      setCode("");
    } catch (err) {
      toast.error("Disattivazione non riuscita", errorMessage(err));
    }
    setBusy(false);
  }

  if (enabled) {
    return (
      <form onSubmit={disable} className="flex flex-col gap-4">
        <p className="flex items-center gap-2 text-[13.5px] font-semibold">
          <ShieldCheck className="h-5 w-5 text-blood-bright" /> Attiva: ogni accesso richiede il codice dell&apos;app.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Password" htmlFor="2fa-d-pw">
            <Input id="2fa-d-pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Field label="Codice attuale" htmlFor="2fa-d-code">
            <Input id="2fa-d-code" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="font-mono tracking-[0.3em]" />
          </Field>
        </div>
        <Button type="submit" variant="danger" icon={<ShieldOff className="h-4 w-4" />} loading={busy} disabled={!password || code.length !== 6} className="self-start">
          Disattiva 2FA
        </Button>
      </form>
    );
  }

  if (setup) {
    return (
      <form onSubmit={confirm} className="flex flex-col gap-4 sm:flex-row sm:items-start">
        {/* Rendered as an image: SVG markup inside <img> cannot run scripts. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`data:image/svg+xml;utf8,${encodeURIComponent(setup.qrSvg)}`} alt="QR code per l'app di autenticazione" width={168} height={168} className="shrink-0 rounded-[12px]" />
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <p className="text-[13px] text-bone/60">Scansiona il QR con Google Authenticator, Aegis, 1Password… oppure inserisci la chiave a mano.</p>
          <div className="flex items-center gap-2 rounded-[10px] border border-line bg-black/30 px-3 py-2">
            <code className="min-w-0 flex-1 truncate font-mono text-[12px] text-bone/80">{setup.secret}</code>
            <CopyButton value={setup.secret} label="Copia chiave" />
          </div>
          <Field label="Codice generato dall'app" htmlFor="2fa-code">
            <Input id="2fa-code" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} autoFocus className="font-mono tracking-[0.3em]" />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="primary" loading={busy} disabled={code.length !== 6}>
              Attiva
            </Button>
            <Button variant="ghost" onClick={() => setSetup(null)}>
              Annulla
            </Button>
          </div>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={start} className="flex flex-col gap-4">
      <p className="text-[13px] text-bone/55">Aggiunge un codice temporaneo dall&apos;app di autenticazione a ogni accesso. Fortemente consigliata per i gradi alti.</p>
      <Field label="Conferma la password per iniziare" htmlFor="2fa-pw">
        <Input id="2fa-pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <Button type="submit" variant="primary" icon={<ShieldCheck className="h-4 w-4" />} loading={busy} disabled={!password} className="self-start">
        Configura 2FA
      </Button>
    </form>
  );
}

export function SessionsList({ sessions }: { sessions: ActiveSession[] }) {
  const mutate = useMutation();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const others = sessions.filter((s) => !s.current).length;

  return (
    <div>
      <ul className="divide-y divide-line">
        {sessions.map((s) => (
          <li key={s.id} className="flex items-center gap-3 py-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] border border-line bg-white/[0.03]">
              <MonitorSmartphone className="h-[18px] w-[18px] text-bone/55" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-semibold">
                {describeUserAgent(s.userAgent)} {s.current && <span className="ml-1 rounded-full bg-blood-bright/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em] text-[#ff6b74]">Questa</span>}
              </p>
              <p className="mt-0.5 text-[12px] text-bone/40">
                {s.ip && <span className="mr-2 font-mono">{s.ip}</span>}
                Aperta {formatDate(s.createdAt)} {formatTime(s.createdAt)} · attiva <RelativeTime iso={s.lastSeenAt} />
              </p>
            </div>
            {!s.current && (
              <Button
                size="sm"
                variant="ghost"
                loading={busy === s.id}
                onClick={async () => {
                  setBusy(s.id);
                  try {
                    await mutate("DELETE", `/me/sessions/${s.id}`);
                    toast.success("Sessione chiusa");
                  } catch (err) {
                    toast.error("Operazione non riuscita", errorMessage(err));
                  }
                  setBusy(null);
                }}
              >
                Chiudi
              </Button>
            )}
          </li>
        ))}
      </ul>
      {others > 0 && (
        <Button
          className="mt-4"
          icon={<LogOut className="h-4 w-4" />}
          loading={busy === "all"}
          onClick={async () => {
            setBusy("all");
            try {
              await mutate("POST", "/me/sessions/revoke-others");
              toast.success("Altre sessioni chiuse");
            } catch (err) {
              toast.error("Operazione non riuscita", errorMessage(err));
            }
            setBusy(null);
          }}
        >
          Chiudi le altre {others} sessioni
        </Button>
      )}
    </div>
  );
}

export function MinecraftLink({ status, canSelfUnlink }: { status: LinkStatus; canSelfUnlink: boolean }) {
  const mutate = useMutation();
  const toast = useToast();
  const router = useRouter();
  const [nickname, setNickname] = useState("");
  const [code, setCode] = useState<StartLinkResponse | null>(null);
  const [busy, setBusy] = useState(false);

  if (status.linked) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <SkinHead uuid={status.linked.uuid} name={status.linked.nickname} size={52} round ring />
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[16px] font-black">
              {status.linked.nickname} <BadgeCheck className="h-4 w-4 text-blood-bright" />
            </p>
            <p className="truncate font-mono text-[11px] text-bone/40">{status.linked.uuid}</p>
            <p className="text-[12px] text-bone/45">Collegato il {formatDate(status.linked.linkedAt)}</p>
          </div>
        </div>
        <p className="text-[12.5px] text-bone/45">Se cambi nome su Minecraft il portale lo aggiorna da solo: il collegamento usa l&apos;UUID.</p>
        {canSelfUnlink && (
          <Button
            variant="ghost"
            icon={<Unlink className="h-4 w-4" />}
            loading={busy}
            className="self-start"
            onClick={async () => {
              setBusy(true);
              try {
                await mutate("DELETE", "/me/minecraft");
                toast.success("Account scollegato");
              } catch (err) {
                toast.error("Operazione non riuscita", errorMessage(err));
              }
              setBusy(false);
            }}
          >
            Scollega
          </Button>
        )}
      </div>
    );
  }

  if (!status.selfService) {
    return <p className="text-[13.5px] text-bone/55">Il tuo account Minecraft non è ancora collegato. Chiedi a un amministratore di collegarlo dal tuo profilo membro: basta il tuo nickname.</p>;
  }

  if (code) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-[13.5px] text-bone/65">
          Entra nel server come <span className="font-bold text-bone">{code.nickname}</span> e scrivi in chat:
        </p>
        <div className="flex items-center justify-between gap-3 rounded-[12px] border border-blood/60 bg-black/30 px-4 py-3">
          <code className="font-mono text-[17px] tracking-[0.06em]">/hybris link {code.code}</code>
          <CopyButton value={`/hybris link ${code.code}`} label="Copia comando" />
        </div>
        <p className="text-[12px] text-bone/40">Il codice scade alle {formatTime(code.expiresAt)} e funziona una sola volta.</p>
        <Button variant="ghost" icon={<Copy className="h-4 w-4" />} className="self-start" onClick={() => router.refresh()}>
          Ho inserito il codice
        </Button>
      </div>
    );
  }

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          setCode(await mutate<StartLinkResponse>("POST", "/me/minecraft/link", { nickname: nickname.trim() }, { refresh: false }));
        } catch (err) {
          toast.error("Impossibile generare il codice", errorMessage(err));
        }
        setBusy(false);
      }}
      className="flex flex-col gap-3"
    >
      <Field label="Il tuo nickname Minecraft" htmlFor="mc-nick">
        <Input id="mc-nick" value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={16} spellCheck={false} />
      </Field>
      <Button type="submit" variant="primary" loading={busy} disabled={!/^[A-Za-z0-9_]{3,16}$/.test(nickname.trim())} className="self-start">
        Genera codice di collegamento
      </Button>
    </form>
  );
}
