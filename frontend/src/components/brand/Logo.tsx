/* eslint-disable @next/next/no-img-element */

// The original HYBRIS artwork, extracted from the official intro clip with a luminance alpha channel.

export function LogoMark({ size = 40, className = "" }: { size?: number; className?: string }) {
  return <img src="/brand/logo-mark.png" alt="HYBRIS" width={size} height={size} className={`logo-art select-none ${className}`} draggable={false} />;
}


export function Lockup({ subtitle = "Portale riservato", className = "" }: { subtitle?: string; className?: string }) {
  return (
    <span className={`flex items-center gap-2.5 ${className}`}>
      <LogoMark size={38} className="-my-1 shrink-0" />
      <span className="flex flex-col leading-none">
        <span className="text-[17px] font-black tracking-[0.08em] text-bone">HYBRIS</span>
        <span className="mt-1 text-[9.5px] font-bold uppercase tracking-[0.16em] text-blood-bright">{subtitle}</span>
      </span>
    </span>
  );
}
