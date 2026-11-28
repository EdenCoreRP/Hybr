export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Caricamento" className="animate-fade">
      <div className="mb-8">
        <div className="h-3 w-28 rounded-full bg-white/[0.06]" />
        <div className="mt-4 h-10 w-80 max-w-full rounded-[10px] bg-white/[0.05]" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="glass h-24 animate-pulse" />
        ))}
      </div>
      <div className="glass mt-6 h-72 animate-pulse" />
    </div>
  );
}
