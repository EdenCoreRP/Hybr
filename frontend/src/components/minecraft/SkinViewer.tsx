"use client";

import { Move3d } from "lucide-react";
import { SkinModel } from "./SkinModel";

/** Full-body player on a floor shadow: enters with a spin, idles, and can be spun by dragging. */
export function SkinViewer({ uuid, name = "giocatore", height = 300, controls = true }: { uuid: string | null | undefined; name?: string; height?: number; controls?: boolean }) {
  const width = Math.round(height * 0.62);
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative" style={{ width, height }}>
        <div className="pointer-events-none absolute bottom-1 left-1/2 h-5 w-2/3 -translate-x-1/2 rounded-[50%] bg-black/65 blur-md" aria-hidden="true" />
        <SkinModel uuid={uuid} name={name} width={width} height={height} framing="full" animate="idle" yaw={-30} />
      </div>
      {controls && uuid && (
        <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-bone/35">
          <Move3d className="h-3 w-3" /> Trascina per ruotare
        </p>
      )}
    </div>
  );
}
