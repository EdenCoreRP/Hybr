import type { AnnouncementKind, MemberStatus, RoleRef } from "@hybris/shared";
import { KIND_LABEL, STATUS_LABEL } from "@/lib/labels";

/** Hex color with alpha, for tinting pills with a role's own color. */
export function tint(hex: string, alpha: number): string {
  const n = parseInt(hex.replace("#", ""), 16);
  return `rgb(${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255} / ${alpha})`;
}

export function GradeBadge({ grade, size = "md" }: { grade: Pick<RoleRef, "name" | "color"> | null; size?: "sm" | "md" }) {
  if (!grade) return <span className="text-[12px] text-bone/35">Senza grado</span>;
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border font-bold uppercase tracking-[0.08em] ${size === "sm" ? "h-5 px-2 text-[9.5px]" : "h-6 px-2.5 text-[10.5px]"}`}
      style={{ backgroundColor: tint(grade.color, 0.14), borderColor: tint(grade.color, 0.4), color: "#E5E5E5" }}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: grade.color }} aria-hidden="true" />
      {grade.name}
    </span>
  );
}

export function StatusBadge({ status }: { status: MemberStatus }) {
  const tone =
    status === "ACTIVE"
      ? "border-line text-bone/55"
      : status === "SUSPENDED"
        ? "border-blood-bright/40 bg-blood-bright/10 text-[#ff6b74]"
        : "border-line text-bone/30 line-through";
  return <span className={`inline-flex h-5 items-center rounded-full border px-2 text-[9.5px] font-bold uppercase tracking-[0.1em] ${tone}`}>{STATUS_LABEL[status]}</span>;
}

export function KindTag({ kind }: { kind: AnnouncementKind }) {
  const tone =
    kind === "ALERT"
      ? "border-blood-bright/50 bg-blood-bright/15 text-[#ff6b74]"
      : kind === "OFFICIAL"
        ? "border-white/20 bg-white/[0.06] text-bone"
        : "border-line text-bone/55";
  return <span className={`inline-flex h-6 items-center rounded-full border px-2.5 text-[10px] font-bold uppercase tracking-[0.1em] ${tone}`}>{KIND_LABEL[kind]}</span>;
}

export function Pill({ children, color }: { children: React.ReactNode; color?: string | null }) {
  return (
    <span
      className="inline-flex h-6 max-w-full items-center gap-1.5 truncate rounded-full border px-2.5 text-[11.5px] font-semibold"
      style={color ? { backgroundColor: tint(color, 0.14), borderColor: tint(color, 0.42) } : { borderColor: "rgb(255 255 255 / 0.13)", backgroundColor: "rgb(255 255 255 / 0.04)" }}
    >
      {color && <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />}
      <span className="truncate">{children}</span>
    </span>
  );
}
