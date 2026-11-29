import Link from "next/link";
import type { ReactNode } from "react";
import { shown } from "./Badge";

/** Filter pill with optional colored dot and count, as used above lists. */
export function Chip({ href, onClick, active = false, color, count, children }: {
  href?: string;
  onClick?: () => void;
  active?: boolean;
  color?: string;
  count?: number;
  children: ReactNode;
}) {
  const cls = `inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-[12.5px] font-semibold transition-colors ${
    active ? "border-blood-bright/60 bg-blood-bright text-white" : "border-line bg-white/[0.03] text-bone/75 hover:border-line-strong hover:text-bone"
  }`;
  const body = (
    <>
      {color && <span className="h-2 w-2 rounded-full" style={{ backgroundColor: shown(color) }} aria-hidden="true" />}
      {children}
      {count !== undefined && (
        <span className={`rounded-full px-1.5 py-px text-[10.5px] font-bold tabular-nums ${active ? "bg-black/25 text-white" : "bg-white/[0.07] text-bone/60"}`}>{count}</span>
      )}
    </>
  );
  if (href)
    return (
      <Link href={href} className={cls} scroll={false} aria-current={active ? "true" : undefined}>
        {body}
      </Link>
    );
  return (
    <button type="button" onClick={onClick} className={cls} aria-pressed={active}>
      {body}
    </button>
  );
}
