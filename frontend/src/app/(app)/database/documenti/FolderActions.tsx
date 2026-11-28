"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FilePlus2, FolderPlus, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useMutation } from "@/components/providers/SessionProvider";
import { Button, buttonClass } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { MenuItem, Popover } from "@/components/ui/Popover";
import { useToast } from "@/components/ui/Toast";
import { errorMessage } from "@/lib/api";

function NameModal({ open, title, initial, onClose, onSubmit }: { open: boolean; title: string; initial: string; onClose: () => void; onSubmit: (name: string) => Promise<void> }) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = name.trim().length > 0 && !/[\\/]/.test(name);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(name.trim());
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Annulla
          </Button>
          <Button type="submit" form="folder-name" variant="primary" loading={busy} disabled={!valid}>
            Salva
          </Button>
        </>
      }
    >
      <form id="folder-name" onSubmit={submit}>
        <Field label="Nome cartella" htmlFor="folder-name-input" error={error ?? (name && !valid ? "Il nome non può contenere / o \\" : null)}>
          <Input id="folder-name-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus />
        </Field>
      </form>
    </Modal>
  );
}

export function FolderToolbar({ parentId }: { parentId: string | null }) {
  const mutate = useMutation();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex shrink-0 gap-2">
      <Button icon={<FolderPlus className="h-4 w-4" />} onClick={() => setOpen(true)}>
        Nuova cartella
      </Button>
      <Link href={`/database/documenti/nuovo${parentId ? `?folder=${parentId}` : ""}`} className={buttonClass("primary")}>
        <FilePlus2 className="h-4 w-4" /> Nuovo documento
      </Link>
      {open && (
        <NameModal
          open
          title="Nuova cartella"
          initial=""
          onClose={() => setOpen(false)}
          onSubmit={async (name) => {
            await mutate("POST", "/database/folders", { name, parentId });
            toast.success("Cartella creata", name);
          }}
        />
      )}
    </div>
  );
}

export function FolderMenu({ folder }: { folder: { id: string; name: string; parentId: string | null } }) {
  const mutate = useMutation();
  const toast = useToast();
  const router = useRouter();
  const [renaming, setRenaming] = useState(false);

  async function remove() {
    try {
      await mutate("DELETE", `/database/folders/${folder.id}`, undefined, { refresh: false });
      toast.success("Cartella eliminata", folder.name);
      router.push(folder.parentId ? `/database/documenti?folder=${folder.parentId}` : "/database/documenti");
      router.refresh();
    } catch (err) {
      toast.error("Eliminazione non riuscita", errorMessage(err));
    }
  }

  return (
    <>
      <Popover
        className="w-48"
        trigger={({ toggle, open }) => (
          <Button icon={<MoreHorizontal className="h-4 w-4" />} onClick={toggle} aria-expanded={open}>
            Cartella
          </Button>
        )}
      >
        {(close) => (
          <div className="py-1.5">
            <MenuItem
              icon={<Pencil className="h-4 w-4 text-bone/50" />}
              onSelect={() => {
                close();
                setRenaming(true);
              }}
            >
              Rinomina
            </MenuItem>
            <MenuItem
              danger
              icon={<Trash2 className="h-4 w-4" />}
              onSelect={() => {
                close();
                void remove();
              }}
            >
              Elimina (se vuota)
            </MenuItem>
          </div>
        )}
      </Popover>
      {renaming && (
        <NameModal
          open
          title="Rinomina cartella"
          initial={folder.name}
          onClose={() => setRenaming(false)}
          onSubmit={async (name) => {
            await mutate("PATCH", `/database/folders/${folder.id}`, { name });
            toast.success("Cartella rinominata", name);
          }}
        />
      )}
    </>
  );
}
