"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function CopyButton({ value, label = "Copia" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          setDone(false);
        }
      }}
      className="inline-flex h-6 w-6 items-center justify-center rounded-xs text-bone/45 transition-colors hover:bg-ink-3 hover:text-bone"
      aria-label={done ? "Copiato" : label}
      title={done ? "Copiato" : label}
    >
      {done ? <Check className="h-3.5 w-3.5 text-blood-bright" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}
