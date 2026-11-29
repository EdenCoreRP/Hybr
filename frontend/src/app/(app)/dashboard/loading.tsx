import { Skeleton } from "@/components/ui/Skeleton";

export default function Loading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Caricamento">
      <div className="glass grid gap-8 px-6 py-8 sm:px-10 sm:py-10 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <Skeleton className="h-6 w-28 rounded-full" />
          <Skeleton className="mt-5 h-12 w-72 max-w-full" />
          <Skeleton className="mt-3 h-12 w-56 max-w-full" />
          <div className="mt-8 flex gap-5">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-[104px] w-[104px] rounded-full" />
            ))}
          </div>
        </div>
        <Skeleton className="hidden h-[320px] w-[200px] lg:block" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="glass space-y-3 p-5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="h-11 w-11 rounded-full" />
              <Skeleton className="h-4 flex-1 rounded-full" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
          ))}
        </div>
        <Skeleton className="h-48" />
      </div>
    </div>
  );
}
