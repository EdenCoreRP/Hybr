import type { ActionKind, ActionStatus, MotiveSeverity, SeverityCounts } from "@hybris/shared";
import { tint } from "@/components/ui/Badge";
import { ACTION_KIND_LABEL, ACTION_STATUS_COLOR, ACTION_STATUS_LABEL, SEVERITIES, SEVERITY_COLOR, SEVERITY_LABEL } from "@/lib/labels";

export function SeverityPill({ severity, size = "md" }: { severity: MotiveSeverity; size?: "sm" | "md" }) {
  const c = SEVERITY_COLOR[severity];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border font-bold uppercase tracking-[0.08em] ${size === "sm" ? "h-5 px-2 text-[9.5px]" : "h-6 px-2.5 text-[10.5px]"}`}
      style={{ backgroundColor: tint(c, 0.14), borderColor: tint(c, 0.45), color: "#F2F2F2" }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: c }} aria-hidden="true" />
      {SEVERITY_LABEL[severity]}
    </span>
  );
}

export function StatusPill({ status, size = "md" }: { status: ActionStatus; size?: "sm" | "md" | "lg" }) {
  const c = ACTION_STATUS_COLOR[status];
  const sz = size === "sm" ? "h-5 px-2 text-[9.5px]" : size === "lg" ? "h-8 px-3.5 text-[12px]" : "h-6 px-2.5 text-[10.5px]";
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border font-bold uppercase tracking-[0.08em] ${sz} ${status === "ANNULLATA" ? "line-through decoration-1" : ""}`}
      style={{ backgroundColor: tint(c, 0.15), borderColor: tint(c, 0.5), color: status === "ANNULLATA" ? "#8A8A8A" : "#F2F2F2" }}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${status === "IN_ESECUZIONE" ? "animate-pulse" : ""}`} style={{ backgroundColor: c }} aria-hidden="true" />
      {ACTION_STATUS_LABEL[status]}
    </span>
  );
}

/** "Fino al 4/12" while a request is in esecuzione; amber in the last 48 hours, red once expired. */
export function ExpiryPill({ status, expiresAt, size = "md" }: { status: ActionStatus; expiresAt: string | null; size?: "sm" | "md" }) {
  if (status !== "IN_ESECUZIONE" || !expiresAt) return null;
  const at = new Date(expiresAt);
  const left = at.getTime() - Date.now();
  const day = at.toLocaleDateString("it-IT", { day: "numeric", month: "numeric", timeZone: "Europe/Rome" });
  const expired = left <= 0;
  const soon = !expired && left < 48 * 3_600_000;
  const hours = Math.max(1, Math.round(left / 3_600_000));
  const c = expired ? "#E5383B" : soon ? "#E0A030" : "#8A8A8A";
  const text = expired ? `Scaduta il ${day}` : soon ? `Scade il ${day} · ${hours < 24 ? `tra ${hours} h` : "domani"}` : `Fino al ${day}`;
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border font-bold uppercase tracking-[0.08em] ${size === "sm" ? "h-5 px-2 text-[9.5px]" : "h-6 px-2.5 text-[10.5px]"}`}
      style={{ backgroundColor: tint(c, 0.12), borderColor: tint(c, 0.45), color: expired ? "#ff8a8f" : soon ? "#f0c060" : "#BDBDBD" }}
      title={`Valida fino al ${at.toLocaleString("it-IT", { timeZone: "Europe/Rome", dateStyle: "short", timeStyle: "short" })}`}
      suppressHydrationWarning
    >
      {text}
    </span>
  );
}

export function KindLabel({ kind }: { kind: ActionKind }) {
  return <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-bone/45">{ACTION_KIND_LABEL[kind]}</span>;
}

/** Three compact counters: grave / aggravante / lieve. */
export function SeverityCounter({ counts, hideZero = false }: { counts: SeverityCounts; hideZero?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      {SEVERITIES.filter((s) => !hideZero || counts[s] > 0).map((s) => (
        <span key={s} className="inline-flex items-center gap-1 text-[12px] font-bold tabular-nums" title={SEVERITY_LABEL[s]}>
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: SEVERITY_COLOR[s] }} aria-hidden="true" />
          <span className={counts[s] > 0 ? "text-bone" : "text-bone/30"}>{counts[s]}</span>
          <span className="sr-only">{SEVERITY_LABEL[s]}</span>
        </span>
      ))}
    </span>
  );
}
