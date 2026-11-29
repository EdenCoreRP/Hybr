import Link from "next/link";
import type { ReactNode } from "react";
import { SkinModel } from "./SkinModel";

/** Member card: banner strip, animated 3D bust (walks and turns on hover), names and pills. */
export function PlayerCard({ href, uuid, nickname, subtitle, banner = "HYBRIS", children, dim = false, corner }: {
  href?: string;
  uuid: string | null | undefined;
  nickname: string;
  subtitle?: string | null;
  banner?: string;
  children?: ReactNode;
  dim?: boolean;
  corner?: ReactNode;
}) {
  const body = (
    <>
      <div className="flex h-7 items-center justify-between bg-gradient-to-r from-blood to-blood-deep px-3">
        <span className="truncate text-[9px] font-black uppercase tracking-[0.16em] text-white/90">{banner}</span>
        {corner ?? <span className="h-1.5 w-1.5 rounded-full bg-white/70" aria-hidden="true" />}
      </div>
      <div className="relative">
        <div className="pointer-events-none absolute inset-x-6 bottom-2 h-10 rounded-[50%] bg-blood/25 blur-2xl transition-opacity duration-300 group-hover:opacity-100 sm:opacity-60" aria-hidden="true" />
        <SkinModel uuid={uuid} name={nickname} width={176} height={148} framing="bust" className="mx-auto" />
      </div>
      <div className="flex flex-col items-center border-t border-line px-3 pb-4 pt-3 text-center">
        <p className="max-w-full truncate text-[14.5px] font-black tracking-tight">{nickname}</p>
        {subtitle && <p className="mt-0.5 max-w-full truncate text-[12px] italic text-bone/45">{subtitle}</p>}
        {children && <div className="mt-2.5 flex max-w-full flex-wrap items-center justify-center gap-1.5">{children}</div>}
      </div>
    </>
  );
  // Solid background, not "glass": a backdrop blur behind animated 3D avatars is redrawn every frame.
  const cls = `group block overflow-hidden rounded-[var(--radius-card)] border border-line bg-[#111111] shadow-[0_1px_3px_rgb(0_0_0/0.4)] transition-[transform,border-color,box-shadow] duration-300 ${dim ? "opacity-55" : ""} ${href ? "hover:-translate-y-1 hover:border-blood-bright/40 hover:shadow-[0_18px_50px_-20px_rgb(193_18_31/0.55)]" : ""}`;
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
