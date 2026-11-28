"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import { useMutation } from "@/components/providers/SessionProvider";
import { Button, buttonClass } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { errorMessage } from "@/lib/api";

export function DocumentActions({ id, title, folderId }: { id: string; title: string; folderId: string | null }) {
  const mutate = useMutation();
  const toast = useToast();
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    try {
      await mutate("DELETE", `/database/documents/${id}`, undefined, { refresh: false });
      toast.success("Documento eliminato", title);
      router.push(folderId ? `/database/documenti?folder=${folderId}` : "/database/documenti");
      router.refresh();
    } catch (err) {
      toast.error("Eliminazione non riuscita", errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <>
      <Link href={`/database/documenti/${id}/modifica`} className={buttonClass("secondary")}>
        <Pencil className="h-4 w-4" /> Modifica
      </Link>
      <Button variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={() => setConfirm(true)}>
        Elimina
      </Button>
      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Eliminare il documento?"
        description={title}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              Annulla
            </Button>
            <Button variant="danger" loading={busy} onClick={remove} icon={<Trash2 className="h-4 w-4" />}>
              Elimina
            </Button>
          </>
        }
      >
        <p className="text-[13.5px] text-bone/60">Il documento sparisce dall&apos;archivio; l&apos;operazione resta nel registro attività.</p>
      </Modal>
    </>
  );
}
