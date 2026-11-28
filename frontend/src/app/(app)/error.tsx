"use client";

import { useEffect } from "react";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="glass flex max-w-lg flex-col gap-3 px-7 py-9">
      <span className="grid h-11 w-11 place-items-center rounded-full bg-blood-bright/15">
        <TriangleAlert className="h-5 w-5 text-blood-bright" />
      </span>
      <h1 className="text-2xl font-black tracking-tight">Qualcosa non ha funzionato</h1>
      <p className="text-sm text-bone/55">
        Il portale non è riuscito a caricare questa pagina. Riprova; se il problema persiste avvisa la Direzione{error.digest ? ` indicando il codice ${error.digest}` : ""}.
      </p>
      <div className="mt-2">
        <Button onClick={reset} icon={<RotateCcw className="h-4 w-4" />}>
          Riprova
        </Button>
      </div>
    </div>
  );
}
