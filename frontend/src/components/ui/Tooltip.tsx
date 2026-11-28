import type { ReactNode } from "react";

export function Tooltip({ content, children, side = "top" }: { content: ReactNode; children: ReactNode; side?: "top" | "bottom" }) {
  return (
    <span className="group/tt relative inline-flex">
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none absolute left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-xs border border-ink-4 bg-ink-3 px-2 py-1 font-mono text-[11px] text-bone opacity-0 shadow-lg transition-opacity delay-150 duration-150 group-hover/tt:opacity-100 group-focus-within/tt:opacity-100 ${side === "top" ? "bottom-full mb-2" : "top-full mt-2"}`}
      >
        {content}
      </span>
    </span>
  );
}
