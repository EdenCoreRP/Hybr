import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Spinner } from "./Spinner";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  primary:
    "bg-gradient-to-b from-blood-bright to-blood text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_6px_20px_-8px_rgb(193_18_31/0.7)] hover:brightness-110",
  secondary: "border border-line-strong bg-white/[0.04] text-bone hover:border-white/20 hover:bg-white/[0.07]",
  ghost: "text-bone/70 hover:bg-white/[0.05] hover:text-bone",
  danger: "border border-blood-bright/40 bg-blood-bright/10 text-[#ff6b74] hover:bg-blood-bright/20",
};

const SIZES: Record<Size, string> = {
  sm: "h-8 px-3 text-[12.5px]",
  md: "h-10 px-5 text-[13.5px]",
  lg: "h-12 px-6 text-[14.5px]",
};

export function buttonClass(variant: Variant = "secondary", size: Size = "md", extra = "") {
  return [
    "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-[9px] font-bold",
    "transition-[filter,background-color,border-color,color,transform] duration-150 active:translate-y-px",
    "disabled:pointer-events-none disabled:opacity-45",
    VARIANTS[variant],
    SIZES[size],
    extra,
  ].join(" ");
}

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
};

export function Button({ variant = "secondary", size = "md", loading = false, icon, className = "", children, disabled, type = "button", ...rest }: Props) {
  return (
    <button type={type} className={buttonClass(variant, size, className)} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <Spinner className="h-4 w-4" /> : icon}
      {children}
    </button>
  );
}
