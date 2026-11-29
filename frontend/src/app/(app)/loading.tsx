import { HeaderSkeleton, RowsSkeleton } from "@/components/ui/Skeleton";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Caricamento">
      <HeaderSkeleton />
      <RowsSkeleton />
    </div>
  );
}
