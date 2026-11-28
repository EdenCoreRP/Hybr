"use client";

import { useEffect, useState } from "react";
import { formatDateTime, relative } from "@/lib/format";

/** Absolute time on the server, relative once mounted (avoids hydration mismatches), refreshed every minute. */
export function RelativeTime({ iso, className = "" }: { iso: string | null; className?: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  if (!iso) return <span className={className}>mai</span>;
  return (
    <time dateTime={iso} title={formatDateTime(iso)} className={className}>
      {now === null ? formatDateTime(iso) : relative(iso, now)}
    </time>
  );
}
