import { TriangleAlert } from "lucide-react";
import type { MemberStatus, RoleRef } from "@hybris/shared";
import { STATUS_LABEL } from "@/lib/labels";

/**
 * A role's color as drawn on the dark UI: same hue, but very dark picks (e.g. #290000) are lifted
 * to a readable lightness. The stored color is never changed.
 */
export function shown(hex: string): string {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (l >= 0.4) return hex;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return `hsl(${Math.round(h * 60)} ${Math.round(Math.max(s, d === 0 ? 0 : 0.6) * 100)}% 40%)`;
}

/** Role color with alpha, for tinting pills with a role's own color. */
export function tint(hex: string, alpha: number): string {
  const c = shown(hex);
  return c.startsWith("hsl(") ? c.replace(")", ` / ${alpha})`) : `${c}${Math.round(alpha * 255).toString(16).padStart(2, "0")}`;
}

export function GradeBadge({ grade, size = "md" }: { grade: Pick<RoleRef, "name" | "color"> | null; size?: "sm" | "md" }) {
  if (!grade) return <span className="text-[12px] text-bone/35">Senza grado</span>;
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border font-bold uppercase tracking-[0.08em] ${size === "sm" ? "h-5 px-2 text-[9.5px]" : "h-6 px-2.5 text-[10.5px]"}`}
      style={{ backgroundColor: tint(grade.color, 0.14), borderColor: tint(grade.color, 0.4), color: "#E5E5E5" }}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: shown(grade.color) }} aria-hidden="true" />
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

export function Pill({ children, color }: { children: React.ReactNode; color?: string | null }) {
  return (
    <span
      className="inline-flex h-6 max-w-full items-center gap-1.5 truncate rounded-full border px-2.5 text-[11.5px] font-semibold"
      style={color ? { backgroundColor: tint(color, 0.14), borderColor: tint(color, 0.42) } : { borderColor: "rgb(255 255 255 / 0.13)", backgroundColor: "rgb(255 255 255 / 0.04)" }}
    >
      {color && <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: shown(color) }} aria-hidden="true" />}
      <span className="truncate">{children}</span>
    </span>
  );
}

export function WarnBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="inline-flex h-5 items-center gap-1 rounded-full border border-[#E0A030]/45 bg-[#E0A030]/12 px-2 text-[10px] font-bold uppercase tracking-[0.08em] text-[#f0c060]">
      <TriangleAlert className="h-3 w-3" />
      {count} warn
    </span>
  );
}
