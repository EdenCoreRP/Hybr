import { CardsSkeleton, HeaderSkeleton, Skeleton } from "@/components/ui/Skeleton";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Caricamento">
      <HeaderSkeleton />
      {[6, 4].map((n, i) => (
        <div key={i} className="glass mb-6 p-5 sm:p-6">
          <Skeleton className="mb-5 h-5 w-40 rounded-full" />
          <CardsSkeleton count={n} />
        </div>
      ))}
    </div>
  );
}
