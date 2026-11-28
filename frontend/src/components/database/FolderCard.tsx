import Link from "next/link";
import type { ReactNode } from "react";

/** Folder-shaped tile: a tab on the top edge over a glass body. */
export function FolderCard({ href, title, icon, count, countLabel, meta, accent = "#C1121F", children }: {
  href: string;
  title: string;
  icon: ReactNode;
  count?: number;
  countLabel?: string;
  meta?: ReactNode;
  accent?: string;
  children?: ReactNode;
}) {
  return (
    <Link href={href} className="group relative block pt-4 focus-visible:outline-none">
      <span
        className="absolute left-0 top-0 h-6 w-[42%] rounded-t-[12px] border border-b-0 border-line bg-[#141414] transition-colors group-hover:border-blood-bright/40"
        aria-hidden="true"
      >
        <span className="absolute left-3 top-2 h-1 w-8 rounded-full" style={{ backgroundColor: accent }} />
      </span>
      <span className="glass relative block !rounded-tl-none px-5 pb-5 pt-5 transition-[transform,border-color] duration-200 group-hover:-translate-y-1 group-hover:border-blood-bright/40 group-focus-visible:border-blood-bright">
        <span className="flex items-start justify-between gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-[12px] border border-line bg-white/[0.04] text-bone/80 [&>svg]:h-5 [&>svg]:w-5">{icon}</span>
          {count !== undefined && (
            <span className="text-right">
              <span className="block text-[30px] font-black leading-none tabular-nums">{count}</span>
              {countLabel && <span className="mt-1 block text-[10px] font-bold uppercase tracking-[0.12em] text-bone/45">{countLabel}</span>}
            </span>
          )}
        </span>
        <span className="mt-5 block text-[18px] font-black tracking-tight">{title}</span>
        {meta && <span className="mt-1 block text-[12.5px] text-bone/45">{meta}</span>}
        {children && <span className="mt-4 block">{children}</span>}
      </span>
    </Link>
  );
}
