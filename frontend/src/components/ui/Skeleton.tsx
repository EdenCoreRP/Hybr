export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton rounded-[10px] ${className}`} aria-hidden="true" />;
}

/** Page-level skeleton blocks, used by the route loading files. */
export function HeaderSkeleton() {
  return (
    <div className="mb-8">
      <Skeleton className="h-3 w-24 rounded-full" />
      <Skeleton className="mt-4 h-10 w-72 max-w-full" />
      <Skeleton className="mt-3 h-4 w-96 max-w-full rounded-full" />
    </div>
  );
}

export function RowsSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="grid gap-3">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="glass flex items-center gap-4 px-5 py-4" style={{ opacity: 1 - i * 0.12 }}>
          <Skeleton className="h-12 w-12 shrink-0 rounded-full" />
          <div className="flex-1">
            <Skeleton className="h-3 w-20 rounded-full" />
            <Skeleton className="mt-2 h-4 w-48 max-w-full rounded-full" />
          </div>
          <Skeleton className="h-6 w-24 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function CardsSkeleton({ count = 12 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="glass overflow-hidden">
          <Skeleton className="h-7 rounded-none" />
          <div className="flex flex-col items-center px-3 py-4">
            <Skeleton className="h-[120px] w-24" />
            <Skeleton className="mt-4 h-4 w-24 rounded-full" />
            <Skeleton className="mt-2 h-5 w-16 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}
