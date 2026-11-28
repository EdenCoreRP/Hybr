"use client";

import { useEffect, useRef, useState } from "react";
import { Box, Square } from "lucide-react";
import { loadSkin } from "@/lib/skin";
import { SkinBody } from "./SkinBody";

/**
 * 3D avatar (skinview3d, loaded only when this component mounts) with a 2D fallback.
 * Falls back automatically when WebGL or the skin is unavailable.
 */
export function SkinViewer({ uuid, height = 300, controls = true }: { uuid: string | null | undefined; height?: number; controls?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<"3d" | "2d">("3d");
  const [failed, setFailed] = useState(false);
  const width = Math.round(height * 0.62);

  useEffect(() => {
    setFailed(false);
  }, [uuid]);

  useEffect(() => {
    if (!uuid || mode !== "3d") return;
    let disposed = false;
    let viewer: { dispose(): void } | null = null;
    (async () => {
      try {
        const skin = await loadSkin(uuid);
        if (!skin || disposed || !canvasRef.current) {
          if (!disposed) setFailed(true);
          return;
        }
        const sv = await import("skinview3d");
        if (disposed || !canvasRef.current) return;
        const v = new sv.SkinViewer({ canvas: canvasRef.current, width, height });
        viewer = v;
        await v.loadSkin(skin.objectUrl, { model: skin.model === "slim" ? "slim" : "default" });
        v.animation = new sv.IdleAnimation();
        v.autoRotate = true;
        v.autoRotateSpeed = 0.55;
        v.zoom = 0.82;
        v.controls.enableZoom = false;
        v.controls.enablePan = false;
        v.globalLight.intensity = 2.4;
      } catch {
        if (!disposed) setFailed(true);
      }
    })();
    return () => {
      disposed = true;
      viewer?.dispose();
    };
  }, [uuid, mode, width, height]);

  const show3d = mode === "3d" && !failed && !!uuid;
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative grid place-items-center" style={{ width, height }}>
        <div className="pointer-events-none absolute bottom-2 left-1/2 h-6 w-2/3 -translate-x-1/2 rounded-[50%] bg-black/60 blur-md" aria-hidden="true" />
        {show3d ? (
          <canvas key={uuid} ref={canvasRef} className="relative animate-fade cursor-grab active:cursor-grabbing" style={{ width, height }} aria-label="Avatar 3D, trascina per ruotare" />
        ) : (
          <SkinBody uuid={uuid} height={Math.round(height * 0.86)} />
        )}
      </div>
      {controls && uuid && !failed && (
        <div className="inline-flex rounded-full border border-line bg-white/[0.03] p-0.5" role="group" aria-label="Vista avatar">
          {(["3d", "2d"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              aria-pressed={mode === m}
              className={`inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[10.5px] font-bold uppercase tracking-[0.12em] transition-colors ${mode === m ? "bg-white/[0.1] text-bone" : "text-bone/45 hover:text-bone"}`}
            >
              {m === "3d" ? <Box className="h-3 w-3" /> : <Square className="h-3 w-3" />}
              {m}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
