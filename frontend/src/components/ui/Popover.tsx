"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Dropdown container: closes on outside click, Escape, or when the content calls close(). */
export function Popover({ trigger, children, align = "end", className = "" }: {
  trigger: (state: { open: boolean; toggle: () => void }) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: "start" | "end";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {open && (
        <div
          role="menu"
          className={`absolute top-full z-40 mt-2 animate-pop overflow-hidden rounded-[14px] border border-line-strong bg-[#121212]/95 shadow-[0_24px_70px_rgb(0_0_0/0.65)] backdrop-blur-md ${align === "end" ? "right-0" : "left-0"} ${className}`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function MenuItem({ onSelect, children, danger = false, icon }: { onSelect: () => void; children: ReactNode; danger?: boolean; icon?: ReactNode }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onSelect}
      className={`flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[13px] font-medium transition-colors hover:bg-white/[0.05] ${danger ? "text-[#ff6b74]" : "text-bone/85 hover:text-bone"}`}
    >
      {icon}
      {children}
    </button>
  );
}
