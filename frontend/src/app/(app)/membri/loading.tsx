import { CardsSkeleton, HeaderSkeleton } from "@/components/ui/Skeleton";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Caricamento">
      <HeaderSkeleton />
      <CardsSkeleton />
    </div>
  );
}
