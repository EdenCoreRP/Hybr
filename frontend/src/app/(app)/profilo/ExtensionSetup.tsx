"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Download, KeyRound, Link2, Puzzle, Trash2 } from "lucide-react";
import type { IntegrationTokenItem } from "@hybris/shared";
import { useMutation } from "@/components/providers/SessionProvider";
import { Button, buttonClass } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { Modal } from "@/components/ui/Modal";
import { RelativeTime } from "@/components/ui/RelativeTime";
import { useToast } from "@/components/ui/Toast";
import { errorMessage } from "@/lib/api";
import { formatDate } from "@/lib/format";

// The extension's bridge (only on this site) answers these window messages: it reports whether it
// is installed and linked, and takes the token from here, so nobody copies it by hand.
type ExtState = { status: "checking" } | { status: "missing" } | { status: "installed"; connected: boolean; version: string | null };
type FromExtension = { source: "hybris-extension"; type: "hello"; connected: boolean; version: string | null } | { source: "hybris-extension"; type: "connected"; ok: boolean; error: string | null };

const EXT_ERRORS: Record<string, string> = {
  invalid_token: "Il token non è stato accettato.",
  no_permission: "Il tuo account non può valutare gli abbattimenti.",
  unreachable: "L'estensione non riesce a raggiungere HYBRIS.",
};

const INSTALL = [
  "Scarica l'estensione ed estrai lo zip.",
  "Apri chrome://extensions (o edge://extensions), attiva «Modalità sviluppatore» e premi «Carica estensione non pacchettizzata»: scegli la cartella estratta.",
  "Torna qui: si collega con un clic, senza copiare niente.",
];

export function ExtensionSetup({ tokens }: { tokens: IntegrationTokenItem[] }) {
  const mutate = useMutation();
  const toast = useToast();
  const [ext, setExt] = useState<ExtState>({ status: "checking" });
  const [busy, setBusy] = useState<string | null>(null);
  const [manual, setManual] = useState<string | null>(null);
  const pending = useRef<((r: { ok: boolean; error: string | null }) => void) | null>(null);
  const autoTried = useRef(false);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window || e.origin !== window.location.origin) return;
      const m = e.data as FromExtension | null;
      if (!m || m.source !== "hybris-extension") return;
      if (m.type === "hello") setExt({ status: "installed", connected: m.connected, version: m.version });
      if (m.type === "connected" && pending.current) {
        pending.current({ ok: m.ok, error: m.error });
        pending.current = null;
      }
    };
    window.addEventListener("message", onMessage);
    window.postMessage({ source: "hybris-site", type: "ping" }, window.location.origin);
    const missing = setTimeout(() => setExt((s) => (s.status === "checking" ? { status: "missing" } : s)), 1500);
    return () => {
      window.removeEventListener("message", onMessage);
      clearTimeout(missing);
    };
  }, []);

  const link = useCallback(async () => {
    setBusy("link");
    try {
      const { token } = await mutate<{ token: string }>("POST", "/me/tokens", { name: "Estensione forum", expiresInDays: 180 });
      const result = await new Promise<{ ok: boolean; error: string | null }>((resolve) => {
        pending.current = resolve;
        window.postMessage({ source: "hybris-site", type: "connect", token }, window.location.origin);
        setTimeout(() => resolve({ ok: false, error: "timeout" }), 10_000);
      });
      if (result.ok) {
        setExt((s) => (s.status === "installed" ? { ...s, connected: true } : s));
        toast.success("Estensione collegata", "Da ora fa tutto da sola sul forum.");
      } else {
        toast.error("Collegamento non riuscito", EXT_ERRORS[result.error ?? ""] ?? "Riprova tra poco.");
      }
    } catch (err) {
      toast.error("Collegamento non riuscito", errorMessage(err));
    }
    setBusy(null);
  }, [mutate, toast]);

  // Coming from the extension's popup ("Collega con HYBRIS"): link straight away.
  useEffect(() => {
    if (autoTried.current || ext.status !== "installed" || ext.connected || window.location.hash !== "#collega") return;
    autoTried.current = true;
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#estensione`);
    void link();
  }, [ext, link]);

  async function manualToken() {
    setBusy("manual");
    try {
      const r = await mutate<{ token: string }>("POST", "/me/tokens", { name: "Estensione forum (manuale)", expiresInDays: 180 });
      setManual(r.token);
    } catch (err) {
      toast.error("Token non creato", errorMessage(err));
    }
    setBusy(null);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div>
        {ext.status === "installed" ? (
          <div className="flex items-start gap-3 rounded-[14px] border border-line bg-white/[0.03] p-4">
            {ext.connected ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#3fb950]" /> : <Puzzle className="mt-0.5 h-5 w-5 shrink-0 text-blood-bright" />}
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-black">{ext.connected ? "Estensione collegata" : "Estensione installata"}</p>
              <p className="mt-0.5 text-[12.5px] text-bone/55">
                {ext.connected ? "Fa tutto da sola sul forum: non c'è niente da configurare." : "Manca solo il collegamento: un clic e fa tutto da sola."}
                {ext.version && <span className="text-bone/35"> · v{ext.version}</span>}
              </p>
              {!ext.connected && (
                <Button variant="primary" icon={<Link2 className="h-4 w-4" />} loading={busy === "link"} onClick={link} className="mt-3">
                  Collega l&apos;estensione
                </Button>
              )}
            </div>
          </div>
        ) : (
          <ol className="stagger space-y-3">
            {INSTALL.map((s, i) => (
              <li key={s} className="flex gap-3">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blood-bright text-[11px] font-black text-white">{i + 1}</span>
                <p className="pt-0.5 text-[13.5px] leading-relaxed text-bone/70">{s}</p>
              </li>
            ))}
          </ol>
        )}
        <p className="mt-4 text-[12px] text-bone/40">L&apos;estensione legge soltanto le pagine del forum che apri: non invia nulla a ZeroRoleplay e non scrive sul forum.</p>
      </div>

      <div className="flex flex-col gap-3">
        <a href="/downloads/hybris-forum-extension.zip" download className={buttonClass("secondary", "md", "w-full")}>
          <Download className="h-4 w-4" /> Scarica l&apos;estensione
        </a>
        {tokens.length > 0 && (
          <div>
            <p className="mb-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-bone/40">Browser collegati</p>
            <ul className="divide-y divide-line rounded-[12px] border border-line">
              {tokens.map((t) => (
                <li key={t.id} className="flex items-center gap-3 px-3.5 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-[12.5px]">{t.prefix}…</p>
                    <p className="text-[11px] text-bone/40">
                      {t.lastUsedAt ? (
                        <>
                          usato <RelativeTime iso={t.lastUsedAt} />
                        </>
                      ) : (
                        "mai usato"
                      )}
                      {t.expiresAt && ` · scade ${formatDate(t.expiresAt)}`}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Scollega questo browser"
                    icon={<Trash2 className="h-3.5 w-3.5" />}
                    loading={busy === t.id}
                    onClick={async () => {
                      setBusy(t.id);
                      try {
                        await mutate("DELETE", `/me/tokens/${t.id}`);
                        toast.success("Browser scollegato");
                      } catch (err) {
                        toast.error("Operazione non riuscita", errorMessage(err));
                      }
                      setBusy(null);
                    }}
                  />
                </li>
              ))}
            </ul>
          </div>
        )}
        <button type="button" onClick={manualToken} disabled={busy === "manual"} className="inline-flex items-center gap-1.5 self-start text-[12px] font-semibold text-bone/40 transition-colors hover:text-bone">
          <KeyRound className="h-3.5 w-3.5" /> Token manuale
        </button>
      </div>

      <Modal
        open={manual !== null}
        onClose={() => setManual(null)}
        title="Token manuale"
        description="Solo se il collegamento automatico non funziona: incollalo nel riquadro dell'estensione (icona HYBRIS in alto a destra). Non verrà più mostrato."
        footer={
          <Button variant="primary" onClick={() => setManual(null)}>
            Fatto
          </Button>
        }
      >
        <div className="flex items-center gap-2 rounded-[12px] border border-blood/60 bg-black/30 px-3.5 py-3">
          <code className="min-w-0 flex-1 break-all font-mono text-[12.5px]">{manual}</code>
          {manual && <CopyButton value={manual} label="Copia token" />}
        </div>
        <p className="mt-3 text-[12px] text-bone/45">Chi ha questo token può importare richieste a tuo nome: non condividerlo.</p>
      </Modal>
    </div>
  );
}
