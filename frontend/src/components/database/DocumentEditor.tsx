"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
import type { DocumentDetail, RoleDetail } from "@hybris/shared";
import { useCan, useMutation, useSession } from "@/components/providers/SessionProvider";
import { Button } from "@/components/ui/Button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api";

export function DocumentEditor({ folderId, grades, initial }: { folderId: string | null; grades: RoleDetail[]; initial?: DocumentDetail }) {
  const router = useRouter();
  const mutate = useMutation();
  const toast = useToast();
  const session = useSession();
  const can = useCan();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [audience, setAudience] = useState<string>(initial?.audienceRank != null ? String(initial.audienceRank) : "");
  const [pinned, setPinned] = useState(initial?.pinned ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const myRank = session.user.rank ?? Number.MAX_SAFE_INTEGER;
  const audienceOptions = grades.filter((g) => g.rank >= myRank);
  const valid = title.trim().length >= 2 && body.trim().length > 0;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    const payload = {
      title: title.trim(),
      body,
      audienceRank: audience ? Number(audience) : null,
      ...(can("documents.manage") ? { pinned } : {}),
    };
    try {
      if (initial) {
        await mutate("PATCH", `/database/documents/${initial.id}`, payload, { refresh: false });
        toast.success("Documento salvato");
        router.push(`/database/documenti/${initial.id}`);
      } else {
        const r = await mutate<{ id: string }>("POST", "/database/documents", { ...payload, folderId }, { refresh: false });
        toast.success("Documento creato");
        router.push(`/database/documenti/${r.id}`);
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Salvataggio non riuscito.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]" noValidate>
      <div className="glass flex flex-col gap-5 p-5 sm:p-6">
        <Field label="Titolo" htmlFor="doc-title">
          <Input id="doc-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} autoFocus={!initial} className="!h-12 !text-[16px] font-bold" />
        </Field>
        <Field label="Contenuto" htmlFor="doc-body" hint={`${body.length.toLocaleString("it-IT")} / 50.000 caratteri`}>
          <Textarea id="doc-body" value={body} onChange={(e) => setBody(e.target.value)} maxLength={50000} className="min-h-[420px] font-[450]" />
        </Field>
      </div>
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="glass flex flex-col gap-5 p-5">
          <Field label="Visibilità" htmlFor="doc-aud" hint="Chi può aprire il documento.">
            <Select id="doc-aud" value={audience} onChange={(e) => setAudience(e.target.value)}>
              <option value="">Tutti i membri</option>
              {audienceOptions.map((g) => (
                <option key={g.id} value={g.rank}>
                  Da {g.name} in su
                </option>
              ))}
            </Select>
          </Field>
          {can("documents.manage") && <Checkbox label="Fissa in cima alla cartella" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />}
          {error && (
            <p role="alert" className="rounded-[10px] border border-blood-bright/30 bg-blood-bright/10 px-3 py-2.5 text-[12.5px] font-medium text-[#ff6b74]">
              {error}
            </p>
          )}
          <Button type="submit" variant="primary" loading={busy} disabled={!valid} icon={<Save className="h-4 w-4" />} className="w-full">
            {initial ? "Salva modifiche" : "Crea documento"}
          </Button>
        </div>
      </aside>
    </form>
  );
}
