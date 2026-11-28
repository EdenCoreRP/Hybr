import Link from "next/link";
import type { ReactNode } from "react";
import { SkinHead } from "./SkinHead";

/** Card used for members and players: banner strip, circular head, names, pills. */
export function PlayerCard({ href, uuid, nickname, subtitle, banner = "HYBRIS", children, dim = false }: {
  href?: string;
  uuid: string | null | undefined;
  nickname: string;
  subtitle?: string | null;
  banner?: string;
  children?: ReactNode;
  dim?: boolean;
}) {
  const body = (
    <>
      <div className="flex h-7 items-center justify-between rounded-t-[13px] bg-gradient-to-r from-blood to-blood-deep px-3">
        <span className="text-[9px] font-black uppercase tracking-[0.16em] text-white/90">{banner}</span>
        <span className="h-1.5 w-1.5 rounded-full bg-white/70" aria-hidden="true" />
      </div>
      <div className="flex flex-col items-center px-3 pb-4 pt-4 text-center">
        <SkinHead uuid={uuid} name={nickname} size={74} round ring />
        <p className="mt-3 max-w-full truncate text-[14.5px] font-black tracking-tight">{nickname}</p>
        {subtitle && <p className="mt-0.5 max-w-full truncate text-[12px] italic text-bone/45">{subtitle}</p>}
        {children && <div className="mt-3 flex max-w-full flex-col items-center gap-1.5">{children}</div>}
      </div>
    </>
  );
  const cls = `glass block overflow-hidden transition-[transform,border-color] duration-200 ${dim ? "opacity-55" : ""} ${href ? "hover:-translate-y-1 hover:border-blood-bright/40" : ""}`;
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
