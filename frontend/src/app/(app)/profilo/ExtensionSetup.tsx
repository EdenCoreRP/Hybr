"use client";

import { useState } from "react";
import { Download, KeyRound, Trash2 } from "lucide-react";
import type { IntegrationTokenItem } from "@hybris/shared";
import { useMutation } from "@/components/providers/SessionProvider";
import { Button, buttonClass } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { Modal } from "@/components/ui/Modal";
import { RelativeTime } from "@/components/ui/RelativeTime";
import { useToast } from "@/components/ui/Toast";
import { errorMessage } from "@/lib/api";
import { formatDate } from "@/lib/format";

const STEPS = [
  "Scarica l'estensione ed estrai lo zip.",
  "Apri chrome://extensions (o edge://extensions), attiva «Modalità sviluppatore» e premi «Carica estensione non pacchettizzata»: scegli la cartella estratta.",
  "Genera qui il tuo token e incollalo nelle opzioni dell'estensione, insieme all'indirizzo di questo sito.",
  "Apri un topic di richiesta sul forum: l'estensione legge la pagina e ti chiede se aggiungerla a HYBRIS.",
];

export function ExtensionSetup({ tokens }: { tokens: IntegrationTokenItem[] }) {
  const mutate = useMutation();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);

  async function create() {
    setBusy("new");
    try {
      const r = await mutate<{ token: string }>("POST", "/me/tokens", { name: "Estensione forum", expiresInDays: 180 });
      setFresh(r.token);
    } catch (err) {
      toast.error("Token non creato", errorMessage(err));
    }
    setBusy(null);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <ol className="stagger space-y-3">
        {STEPS.map((s, i) => (
          <li key={s} className="flex gap-3">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blood-bright text-[11px] font-black text-white">{i + 1}</span>
            <p className="pt-0.5 text-[13.5px] leading-relaxed text-bone/70">{s}</p>
          </li>
        ))}
        <li className="pl-9 text-[12px] text-bone/40">L&apos;estensione legge soltanto le pagine del forum che apri: non invia nulla a ZeroRoleplay e non scrive sul forum.</li>
      </ol>
      <div className="flex flex-col gap-3">
        <a href="/downloads/hybris-forum-extension.zip" download className={buttonClass("secondary", "md", "w-full")}>
          <Download className="h-4 w-4" /> Scarica l&apos;estensione
        </a>
        <Button variant="primary" icon={<KeyRound className="h-4 w-4" />} loading={busy === "new"} onClick={create} className="w-full">
          Genera token
        </Button>
        {tokens.length > 0 && (
          <ul className="mt-1 divide-y divide-line rounded-[12px] border border-line">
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
                  aria-label="Revoca token"
                  icon={<Trash2 className="h-3.5 w-3.5" />}
                  loading={busy === t.id}
                  onClick={async () => {
                    setBusy(t.id);
                    try {
                      await mutate("DELETE", `/me/tokens/${t.id}`);
                      toast.success("Token revocato");
                    } catch (err) {
                      toast.error("Operazione non riuscita", errorMessage(err));
                    }
                    setBusy(null);
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      <Modal
        open={fresh !== null}
        onClose={() => setFresh(null)}
        title="Il tuo token"
        description="Copialo ora nelle opzioni dell'estensione: non verrà più mostrato."
        footer={
          <Button variant="primary" onClick={() => setFresh(null)}>
            Fatto
          </Button>
        }
      >
        <div className="flex items-center gap-2 rounded-[12px] border border-blood/60 bg-black/30 px-3.5 py-3">
          <code className="min-w-0 flex-1 break-all font-mono text-[12.5px]">{fresh}</code>
          {fresh && <CopyButton value={fresh} label="Copia token" />}
        </div>
        <p className="mt-3 text-[12px] text-bone/45">Chi ha questo token può importare richieste a tuo nome: non condividerlo. Puoi revocarlo in qualsiasi momento.</p>
      </Modal>
    </div>
  );
}
