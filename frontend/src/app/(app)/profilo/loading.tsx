import { HeaderSkeleton, Skeleton } from "@/components/ui/Skeleton";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Caricamento">
      <HeaderSkeleton />
      <Skeleton className="h-[330px] rounded-[14px]" />
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-56 rounded-[14px]" />
        ))}
      </div>
    </div>
  );
}
