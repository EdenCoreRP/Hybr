import Link from "next/link";
import { LogoMark } from "@/components/brand/Logo";
import { buttonClass } from "@/components/ui/Button";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-5 text-center">
      <LogoMark size={88} className="opacity-80" />
      <div>
        <p className="eyebrow !text-blood-bright">Errore 404</p>
        <h1 className="mt-2 text-[34px] font-black tracking-tight">Questa pagina non esiste</h1>
        <p className="mt-2 text-sm text-bone/50">O non ti è concesso sapere che esiste.</p>
      </div>
      <Link href="/dashboard" className={buttonClass("secondary")}>
        Torna alla dashboard
      </Link>
    </main>
  );
}
