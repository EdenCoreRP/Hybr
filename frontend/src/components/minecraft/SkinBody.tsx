"use client";

import { useEffect, useRef, useState } from "react";
import { drawBody, loadSkin } from "@/lib/skin";

/** Flat front render of the full skin; neutral silhouette when the skin is unavailable. */
export function SkinBody({ uuid, height = 256, className = "" }: { uuid: string | null | undefined; height?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing">(uuid ? "loading" : "missing");

  useEffect(() => {
    if (!uuid) {
      setState("missing");
      return;
    }
    let alive = true;
    loadSkin(uuid).then((skin) => {
      if (!alive) return;
      const ctx = ref.current?.getContext("2d");
      if (!skin || !ctx) {
        setState("missing");
        return;
      }
      drawBody(ctx, skin);
      setState("ready");
    });
    return () => {
      alive = false;
    };
  }, [uuid]);

  const width = height / 2;
  return (
    <div className={`relative ${className}`} style={{ width, height }}>
      {state === "missing" ? (
        <Silhouette width={width} height={height} />
      ) : (
        <canvas ref={ref} width={16} height={32} className={`pixelated transition-opacity duration-500 ${state === "ready" ? "opacity-100" : "opacity-0"}`} style={{ width, height }} />
      )}
    </div>
  );
}

function Silhouette({ width, height }: { width: number; height: number }) {
  return (
    <svg viewBox="0 0 16 32" width={width} height={height} aria-label="Skin non disponibile" role="img" shapeRendering="crispEdges">
      <g fill="#191919" stroke="#242424" strokeWidth="0.25">
        <rect x="4" y="0" width="8" height="8" />
        <rect x="4" y="8" width="8" height="12" />
        <rect x="0" y="8" width="4" height="12" />
        <rect x="12" y="8" width="4" height="12" />
        <rect x="4" y="20" width="4" height="12" />
        <rect x="8" y="20" width="4" height="12" />
      </g>
    </svg>
  );
}
