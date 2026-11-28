import type { InputHTMLAttributes, ReactNode, Ref, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

const control =
  "w-full rounded-[10px] border border-line bg-white/[0.03] text-[14px] text-bone placeholder:text-bone/30 transition-[border-color,background-color,box-shadow] " +
  "hover:border-line-strong focus:border-blood-bright/70 focus:bg-white/[0.05] focus:shadow-[0_0_0_3px_rgb(193_18_31/0.15)] focus:outline-none " +
  "aria-[invalid=true]:border-blood-bright/80 disabled:cursor-not-allowed disabled:opacity-50";

export function Field({ label, hint, error, htmlFor, children, className = "" }: {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <label htmlFor={htmlFor} className="text-[12.5px] font-semibold text-bone/80">
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-[12.5px] text-[#ff6b74]" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[12.5px] text-bone/45">{hint}</p>
      ) : null}
    </div>
  );
}

export function Input({ className = "", icon, ref, ...rest }: InputHTMLAttributes<HTMLInputElement> & { icon?: ReactNode; ref?: Ref<HTMLInputElement> }) {
  if (!icon) return <input ref={ref} className={`${control} h-11 px-3.5 ${className}`} {...rest} />;
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-bone/35 [&>svg]:h-4 [&>svg]:w-4">{icon}</span>
      <input ref={ref} className={`${control} h-11 pl-10 pr-3.5 ${className}`} {...rest} />
    </div>
  );
}

export function Textarea({ className = "", ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`${control} min-h-28 px-3.5 py-3 leading-relaxed ${className}`} {...rest} />;
}

export function Select({ className = "", children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`${control} h-11 appearance-none bg-[length:10px] bg-[right_14px_center] bg-no-repeat pl-3.5 pr-9 ${className}`}
      style={{
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%23E5E5E5' stroke-opacity='.55' fill='none' stroke-width='1.5'/%3E%3C/svg%3E\")",
      }}
      {...rest}
    >
      {children}
    </select>
  );
}

export function Checkbox({ label, description, className = "", ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; description?: ReactNode }) {
  return (
    <label className={`group flex cursor-pointer items-start gap-3 ${rest.disabled ? "cursor-not-allowed opacity-45" : ""} ${className}`}>
      <input type="checkbox" className="peer sr-only" {...rest} />
      <span
        aria-hidden="true"
        className="mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[5px] border border-line-strong bg-white/[0.03] transition-colors group-hover:border-white/25 peer-checked:border-blood-bright peer-checked:bg-blood-bright peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blood-bright/70 [&>svg]:opacity-0 peer-checked:[&>svg]:opacity-100"
      >
        <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none">
          <path d="M2 6.5 4.8 9 10 3" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="text-[13.5px] text-bone">{label}</span>
        {description && <span className="text-[12.5px] text-bone/45">{description}</span>}
      </span>
    </label>
  );
}
