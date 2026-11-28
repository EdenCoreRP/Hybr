import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight, ShieldOff } from "lucide-react";

export function PageHeader({ title, eyebrow, description, actions, crumbs }: {
  title: string;
  eyebrow?: string;
  description?: ReactNode;
  actions?: ReactNode;
  crumbs?: Array<{ label: string; href?: string }>;
}) {
  return (
    <header className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {crumbs && crumbs.length > 0 && (
          <nav className="mb-3 flex flex-wrap items-center gap-1 text-[12.5px] font-medium text-bone/45" aria-label="Percorso">
            {crumbs.map((c, i) => (
              <span key={`${c.label}-${i}`} className="flex items-center gap-1">
                {i > 0 && <ChevronRight className="h-3.5 w-3.5 text-bone/25" />}
                {c.href ? (
                  <Link href={c.href} className="transition-colors hover:text-bone">
                    {c.label}
                  </Link>
                ) : (
                  <span className="text-bone/70">{c.label}</span>
                )}
              </span>
            ))}
          </nav>
        )}
        {eyebrow && <p className="eyebrow mb-2 !text-blood-bright">{eyebrow}</p>}
        <h1 className="truncate text-[34px] font-black leading-[1.05] tracking-[-0.02em] sm:text-[42px]">{title}</h1>
        {description && <p className="mt-3 max-w-2xl text-[14.5px] leading-relaxed text-bone/55">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Card({ children, className = "", as: Tag = "div" }: { children: ReactNode; className?: string; as?: "div" | "section" | "article" | "aside" }) {
  return <Tag className={`glass ${className}`}>{children}</Tag>;
}

export function Section({ title, action, children, className = "", bodyClassName = "px-5 pb-4" }: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={`glass ${className}`}>
      <header className="flex min-h-12 items-center justify-between gap-3 px-5 pt-1">
        <h2 className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-[0.08em] text-bone/85">
          <span className="h-1.5 w-1.5 rounded-full bg-blood-bright" aria-hidden="true" />
          {title}
        </h2>
        {action}
      </header>
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-[14px] border border-dashed border-line-strong px-6 py-12 text-center">
      {icon && <div className="mb-1 text-bone/30 [&>svg]:h-7 [&>svg]:w-7">{icon}</div>}
      <p className="text-[14.5px] font-semibold text-bone/85">{title}</p>
      {description && <p className="max-w-md text-[13px] text-bone/45">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function AccessDenied({ what = "questa sezione" }: { what?: string }) {
  return (
    <div className="glass flex max-w-lg flex-col gap-3 px-7 py-9">
      <span className="grid h-11 w-11 place-items-center rounded-full bg-blood-bright/15">
        <ShieldOff className="h-5 w-5 text-blood-bright" />
      </span>
      <h1 className="text-2xl font-black tracking-tight">Accesso negato</h1>
      <p className="text-sm text-bone/55">Il tuo grado non include i permessi necessari per {what}. Se pensi sia un errore, rivolgiti alla Direzione.</p>
    </div>
  );
}

export function KeyValue({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-2.5 last:border-b-0">
      <dt className="shrink-0 text-[12.5px] text-bone/45">{label}</dt>
      <dd className="min-w-0 truncate text-right text-[13.5px] font-medium text-bone/90">{children}</dd>
    </div>
  );
}

export function StatTile({ label, value, color, active = false, href, sub }: {
  label: string;
  value: number | string;
  color?: string;
  active?: boolean;
  href?: string;
  sub?: string;
}) {
  const inner = (
    <>
      <span className="block text-[30px] font-black leading-none tabular-nums" style={{ color: active ? "#fff" : (color ?? "#E5E5E5") }}>
        {value}
      </span>
      <span className={`mt-2 block text-[10.5px] font-bold uppercase tracking-[0.12em] ${active ? "text-white/85" : "text-bone/50"}`}>{label}</span>
      {sub && <span className={`mt-1 block text-[11.5px] ${active ? "text-white/70" : "text-bone/35"}`}>{sub}</span>}
      {color && !active && <span className="absolute inset-x-4 bottom-0 h-[2px] rounded-full opacity-70" style={{ backgroundColor: color }} aria-hidden="true" />}
    </>
  );
  const cls = `relative block min-w-[120px] rounded-[14px] border px-5 py-4 text-center transition-[transform,border-color] duration-200 ${
    active
      ? "border-blood-bright/50 bg-gradient-to-br from-blood-bright to-blood-deep shadow-[0_12px_36px_-12px_rgb(193_18_31/0.75)]"
      : "border-line bg-surface backdrop-blur-[8px] hover:-translate-y-0.5 hover:border-line-strong"
  }`;
  return href ? (
    <Link href={href} className={cls} scroll={false}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

/** Circular gauge: number in the middle, ring filled to value/max. */
export function StatRing({ value, max, label, size = 104 }: { value: number; max: number; label: string; size?: number }) {
  const r = (size - 10) / 2;
  const c = 2 * Math.PI * r;
  const ratio = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="rgb(0 0 0 / 0.35)" stroke="rgb(255 255 255 / 0.1)" strokeWidth="4" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="url(#ring-grad)"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - ratio)}
          style={{ transition: "stroke-dashoffset 900ms cubic-bezier(.22,1,.36,1)" }}
        />
        <defs>
          <linearGradient id="ring-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ff4d5a" />
            <stop offset="1" stopColor="#8B0000" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[24px] font-black leading-none tabular-nums">{value}</span>
        <span className="mt-1 max-w-[70%] text-[8.5px] font-bold uppercase leading-tight tracking-[0.1em] text-bone/60">{label}</span>
      </div>
    </div>
  );
}
