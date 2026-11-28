"use client";

import { useEffect, useRef, useState } from "react";
import { drawHead, loadSkin } from "@/lib/skin";
import { initials } from "@/lib/format";

/** Player face from the real skin (with hat layer). `round` gives the circular avatar used on cards. */
export function SkinHead({ uuid, name, size = 32, round = false, ring = false, className = "" }: {
  uuid: string | null | undefined;
  name: string;
  size?: number;
  round?: boolean;
  ring?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing">(uuid ? "loading" : "missing");

  useEffect(() => {
    if (!uuid) {
      setState("missing");
      return;
    }
    let alive = true;
    setState("loading");
    loadSkin(uuid).then((skin) => {
      if (!alive) return;
      const ctx = ref.current?.getContext("2d");
      if (!skin || !ctx) {
        setState("missing");
        return;
      }
      drawHead(ctx, skin);
      setState("ready");
    });
    return () => {
      alive = false;
    };
  }, [uuid]);

  const shape = round ? "rounded-full" : "rounded-[6px]";
  const inner = round ? Math.round(size * 0.62) : size;
  return (
    <span
      className={`relative inline-grid shrink-0 place-items-center overflow-hidden bg-white/[0.05] ${shape} ${ring ? "border-2 border-blood-bright/35 shadow-[0_0_0_4px_rgb(0_0_0/0.25)]" : ""} ${className}`}
      style={{ width: size, height: size }}
      aria-label={`Avatar di ${name}`}
      role="img"
    >
      {state === "missing" ? (
        <span className="font-bold text-bone/45" style={{ fontSize: Math.max(10, size * 0.3) }}>
          {initials(name)}
        </span>
      ) : (
        <canvas
          ref={ref}
          width={8}
          height={8}
          className={`pixelated transition-opacity duration-300 ${state === "ready" ? "opacity-100" : "opacity-0"} ${round ? "rounded-[3px]" : ""}`}
          style={{ width: inner, height: inner }}
        />
      )}
      {state === "loading" && <span className="absolute inset-0 animate-pulse bg-white/[0.04]" aria-hidden="true" />}
    </span>
  );
}
