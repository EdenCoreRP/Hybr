/** Online = red (active), offline = hollow grey. The ring animates once whenever the state flips. */
export function StatusDot({ online, label = false, className = "" }: { online: boolean; label?: boolean; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <span className="relative inline-flex h-2 w-2" aria-hidden="true">
        {online && <span key="ping" className="absolute inset-0 animate-ping-once rounded-full bg-blood-bright" />}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${online ? "bg-blood-bright" : "border border-bone/35"}`} />
      </span>
      {label ? (
        <span className={`text-[12.5px] ${online ? "text-bone" : "text-bone/45"}`}>{online ? "Online" : "Offline"}</span>
      ) : (
        <span className="sr-only">{online ? "Online" : "Offline"}</span>
      )}
    </span>
  );
}
