import Link from "next/link";
import type { ReactNode, TdHTMLAttributes } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";

export function Table({ children, minWidth = 760 }: { children: ReactNode; minWidth?: number }) {
  return (
    <div className="glass overflow-x-auto">
      <table className="w-full border-collapse text-[13.5px]" style={{ minWidth }}>
        {children}
      </table>
    </div>
  );
}

export function THead({ children }: { children: ReactNode }) {
  return (
    <thead>
      <tr className="border-b border-line bg-white/[0.02]">{children}</tr>
    </thead>
  );
}

export function Th({ children, className = "", sortHref, sortState }: {
  children?: ReactNode;
  className?: string;
  sortHref?: string;
  sortState?: "asc" | "desc" | null;
}) {
  const content = sortHref ? (
    <Link href={sortHref} scroll={false} className="inline-flex items-center gap-1 transition-colors hover:text-bone">
      {children}
      {sortState === "asc" && <ArrowUp className="h-3 w-3 text-blood-bright" />}
      {sortState === "desc" && <ArrowDown className="h-3 w-3 text-blood-bright" />}
    </Link>
  ) : (
    children
  );
  return (
    <th scope="col" className={`eyebrow h-11 px-4 text-left ${className}`} aria-sort={sortState === "asc" ? "ascending" : sortState === "desc" ? "descending" : undefined}>
      {content}
    </th>
  );
}

export function Tr({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <tr className={`border-b border-line transition-colors last:border-b-0 hover:bg-white/[0.025] ${className}`}>{children}</tr>;
}

export function Td({ children, className = "", ...rest }: TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td className={`h-14 px-4 align-middle ${className}`} {...rest}>
      {children}
    </td>
  );
}
