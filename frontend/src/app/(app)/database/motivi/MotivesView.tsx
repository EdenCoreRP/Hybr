"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ExternalLink, FileWarning, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import type { MotiveItem } from "@hybris/shared";
import { SeverityPill, StatusPill } from "@/components/database/badges";
import { MotiveModal } from "@/components/database/MotiveModal";
import { SkinHead } from "@/components/minecraft/SkinHead";
import { SkinModel } from "@/components/minecraft/SkinModel";
import { useMutation } from "@/components/providers/SessionProvider";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Layout";
import { Modal } from "@/components/ui/Modal";
import { MenuItem, Popover } from "@/components/ui/Popover";
import { useToast } from "@/components/ui/Toast";
import { errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { MemberOption } from "@/lib/members";

/** `showList={false}`: only the "Nuovo motivo" button and its form (used above the player folders). */
export function MotivesView({ items, members, canCreate, filtered, showList = true, defaultTarget }: { items: MotiveItem[]; members: MemberOption[]; canCreate: boolean; filtered: boolean; showList?: boolean; defaultTarget?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const mutate = useMutation();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<MotiveItem | null>(null);
  const [deleting, setDeleting] = useState<MotiveItem | null>(null);
  const [busy, setBusy] = useState(false);

  // /database/motivi?nuovo=1 opens the form directly (dashboard shortcut).
  useEffect(() => {
    if (params.get("nuovo") === "1" && canCreate) {
      setCreating(true);
      const next = new URLSearchParams(params.toString());
      next.delete("nuovo");
      const s = next.toString();
      router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
    }
  }, [params, pathname, router, canCreate]);

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await mutate("DELETE", `/database/motives/${deleting.id}`);
      toast.success("Motivo eliminato", deleting.code);
      setDeleting(null);
    } catch (err) {
      toast.error("Eliminazione non riuscita", errorMessage(err));
    }
    setBusy(false);
  }

  return (
    <>
      {canCreate && (
        <div className="mb-4 flex justify-end">
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>
            Nuovo motivo
          </Button>
        </div>
      )}

      {!showList ? null : items.length === 0 ? (
        <EmptyState
          icon={<FileWarning />}
          title={filtered ? "Nessun motivo corrisponde ai filtri." : "Nessun motivo registrato."}
          description={filtered ? "Modifica la ricerca o rimuovi i filtri." : "Registra il primo motivo con la sua prova video."}
        />
      ) : (
        <ul className="stagger grid gap-3">
          {items.map((m) => (
            <li key={m.id} className="glass flex flex-col gap-4 px-4 py-4 sm:flex-row sm:items-center sm:px-5">
              <Link href={`/database/motivi?target=${encodeURIComponent(m.target.nickname)}`} className="flex min-w-0 items-center gap-3 sm:w-52 sm:shrink-0" title={`Tutti i motivi su ${m.target.nickname}`}>
                <SkinModel uuid={m.target.uuid} name={m.target.nickname} width={46} height={46} framing="head" className="shrink-0 rounded-full border-2 border-blood-bright/30 bg-white/[0.04]" />
                <span className="min-w-0">
                  <span className="block truncate text-[14.5px] font-black">{m.target.nickname}</span>
                  <span className="font-mono text-[10.5px] text-bone/35">{m.code}</span>
                </span>
              </Link>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <SeverityPill severity={m.severity} size="sm" />
                  <span className="truncate text-[14px] font-bold">{m.title}</span>
                </div>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-bone/40">
                  {m.takenBy && (
                    <span className="inline-flex items-center gap-1.5">
                      <SkinHead uuid={m.takenBy.minecraftUuid} name={m.takenBy.displayName} size={18} round />
                      Preso da <span className="font-semibold text-bone/70">{m.takenBy.displayName}</span>
                    </span>
                  )}
                  <span>{formatDateTime(m.occurredAt)}</span>
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2 self-start sm:self-center">
                {m.usedIn ? (
                  <Link href={`/database/abbattimenti/${m.usedIn.killId}`} className="inline-flex items-center gap-2 rounded-full border border-line bg-white/[0.03] py-1 pl-3 pr-1 text-[11.5px] font-semibold hover:border-line-strong">
                    {m.usedIn.code} <StatusPill status={m.usedIn.status} size="sm" />
                  </Link>
                ) : (
                  <span className="rounded-full border border-dashed border-line-strong px-3 py-1 text-[11px] font-semibold text-bone/45">Libero</span>
                )}
                <a href={m.videoUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line px-3 text-[11.5px] font-semibold text-bone/70 transition-colors hover:border-blood-bright/50 hover:text-bone">
                  Video <ExternalLink className="h-3 w-3" />
                </a>
                {m.canEdit && (
                  <Popover
                    className="w-44"
                    trigger={({ toggle, open }) => (
                      <button type="button" onClick={toggle} aria-expanded={open} aria-label={`Azioni su ${m.code}`} className="grid h-8 w-8 place-items-center rounded-full text-bone/45 hover:bg-white/[0.06] hover:text-bone">
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    )}
                  >
                    {(close) => (
                      <div className="py-1.5">
                        <MenuItem
                          icon={<Pencil className="h-4 w-4 text-bone/50" />}
                          onSelect={() => {
                            close();
                            setEditing(m);
                          }}
                        >
                          Modifica
                        </MenuItem>
                        <MenuItem
                          danger
                          icon={<Trash2 className="h-4 w-4" />}
                          onSelect={() => {
                            close();
                            setDeleting(m);
                          }}
                        >
                          Elimina
                        </MenuItem>
                      </div>
                    )}
                  </Popover>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <MotiveModal open={creating} onClose={() => setCreating(false)} members={members} lockedTarget={defaultTarget} onSaved={() => router.refresh()} />
      <MotiveModal open={editing !== null} onClose={() => setEditing(null)} members={members} editing={editing} onSaved={() => router.refresh()} />
      <Modal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={deleting ? `Eliminare ${deleting.code}?` : ""}
        description={deleting?.usedIn ? `È allegato a ${deleting.usedIn.code}: va prima rimosso dalla richiesta.` : "Il motivo sparisce dall'elenco; l'operazione resta nel registro attività."}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              Annulla
            </Button>
            <Button variant="danger" loading={busy} onClick={remove} disabled={Boolean(deleting?.usedIn)} icon={<Trash2 className="h-4 w-4" />}>
              Elimina
            </Button>
          </>
        }
      >
        {deleting && (
          <p className="text-[13.5px] text-bone/65">
            {deleting.target.nickname} · {deleting.title}
          </p>
        )}
      </Modal>
    </>
  );
}
