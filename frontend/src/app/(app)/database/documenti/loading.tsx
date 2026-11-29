import { HeaderSkeleton, RowsSkeleton, Skeleton } from "@/components/ui/Skeleton";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Caricamento">
      <HeaderSkeleton />
      <Skeleton className="mb-5 h-[68px] rounded-[14px]" />
      <RowsSkeleton />
    </div>
  );
}
