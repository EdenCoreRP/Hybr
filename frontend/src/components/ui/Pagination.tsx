import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

export function pageHref(basePath: string, params: Record<string, string | undefined>, page: number) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  if (page > 1) q.set("page", String(page));
  else q.delete("page");
  const s = q.toString();
  return s ? `${basePath}?${s}` : basePath;
}

export function Pagination({ page, pageSize, total, basePath, params }: {
  page: number;
  pageSize: number;
  total: number;
  basePath: string;
  params: Record<string, string | undefined>;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize && page === 1) return null;
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const btn = "inline-flex h-9 w-9 items-center justify-center rounded-[9px] border border-line bg-white/[0.03] text-bone/70 transition-colors hover:border-line-strong hover:text-bone";
  const off = "inline-flex h-9 w-9 items-center justify-center rounded-[9px] border border-line text-bone/20";
  return (
    <nav className="mt-5 flex items-center justify-between gap-4" aria-label="Paginazione">
      <p className="text-[12.5px] text-bone/45">
        <span className="font-semibold text-bone/70">
          {from}–{to}
        </span>{" "}
        di {total}
      </p>
      <div className="flex items-center gap-2">
        {page > 1 ? (
          <Link href={pageHref(basePath, params, page - 1)} className={btn} aria-label="Pagina precedente" scroll={false}>
            <ChevronLeft className="h-4 w-4" />
          </Link>
        ) : (
          <span className={off} aria-hidden="true">
            <ChevronLeft className="h-4 w-4" />
          </span>
        )}
        <span className="min-w-16 text-center text-[12.5px] font-semibold text-bone/60">
          {page} / {pages}
        </span>
        {page < pages ? (
          <Link href={pageHref(basePath, params, page + 1)} className={btn} aria-label="Pagina successiva" scroll={false}>
            <ChevronRight className="h-4 w-4" />
          </Link>
        ) : (
          <span className={off} aria-hidden="true">
            <ChevronRight className="h-4 w-4" />
          </span>
        )}
      </div>
    </nav>
  );
}
