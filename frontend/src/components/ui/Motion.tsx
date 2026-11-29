"use client";

import { useEffect, useState } from "react";

/**
 * Eases from 0 to `target` after mount. Server render and hidden tabs (where animation frames don't
 * run) show the final value directly, so a number is never stuck at 0.
 */
function useEased(target: number, duration: number) {
  const [value, setValue] = useState(target);
  useEffect(() => {
    if (document.visibilityState !== "visible" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setValue(target);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      // The first frame can be stamped slightly before `start`: never go below zero.
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      setValue(target * (1 - Math.pow(1 - t, 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);
  return value;
}

/** Number that counts up from zero when it appears. */
export function CountUp({ value, duration = 900, className = "" }: { value: number; duration?: number; className?: string }) {
  const v = useEased(value, duration);
  return <span className={`tabular-nums ${className}`}>{Math.round(v)}</span>;
}

/** Circular gauge that fills on mount: number in the middle, ring at value/max. */
export function StatRing({ value, max, label, size = 104 }: { value: number; max: number; label: string; size?: number }) {
  const r = (size - 10) / 2;
  const c = 2 * Math.PI * r;
  const ratio = max > 0 ? Math.min(1, value / max) : 0;
  const shown = useEased(ratio, 1100);
  const id = `ring-${label.replace(/\W+/g, "-")}`;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="rgb(0 0 0 / 0.35)" stroke="rgb(255 255 255 / 0.1)" strokeWidth="4" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#${id})`} strokeWidth="4" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - shown)} />
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ff4d5a" />
            <stop offset="1" stopColor="#8B0000" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <CountUp value={value} className="text-[24px] font-black leading-none" />
        <span className="mt-1 max-w-[72%] text-[8.5px] font-bold uppercase leading-tight tracking-[0.1em] text-bone/60">{label}</span>
      </div>
    </div>
  );
}
