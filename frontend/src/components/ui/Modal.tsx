"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

/**
 * Native <dialog> (focus trap, Escape, top layer) rendered through a portal on <body>, so a modal
 * containing its own <form> is never nested inside the page's form.
 */
export function Modal({ open, onClose, title, description, children, footer, wide = false }: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open, mounted]);

  if (!mounted) return null;

  return createPortal(
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(var(--w),calc(100vw-1.5rem))] overflow-hidden rounded-[16px] border border-line-strong bg-[#121212] p-0 text-bone shadow-[0_30px_100px_rgb(0_0_0/0.7)] open:animate-pop"
      style={{ ["--w" as string]: wide ? "780px" : "520px" }}
      aria-labelledby="modal-title"
    >
      {open && (
        <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
          <header className="flex items-start justify-between gap-4 px-6 pb-4 pt-5">
            <div>
              <h2 id="modal-title" className="text-[20px] font-black tracking-tight">
                {title}
              </h2>
              {description && <p className="mt-1 text-[13px] text-bone/55">{description}</p>}
            </div>
            <button type="button" onClick={onClose} className="-mr-1 rounded-[8px] p-1.5 text-bone/50 transition-colors hover:bg-white/[0.06] hover:text-bone" aria-label="Chiudi">
              <X className="h-4 w-4" />
            </button>
          </header>
          <div className="overflow-y-auto px-6 pb-6">{children}</div>
          {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line bg-black/30 px-6 py-4">{footer}</footer>}
        </div>
      )}
    </dialog>,
    document.body,
  );
}
