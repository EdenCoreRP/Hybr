"use client";

import { useEffect, useState } from "react";
import { BadgeCheck, CircleAlert } from "lucide-react";
import type { PlayerLookup } from "@hybris/shared";
import { SkinHead } from "@/components/minecraft/SkinHead";
import { Spinner } from "@/components/ui/Spinner";
import { api } from "@/lib/api";
import { SeverityCounter } from "./badges";

export function usePlayerLookup(nickname: string, delayMs = 0) {
  const [state, setState] = useState<{ loading: boolean; data: PlayerLookup | null; error: string | null }>({ loading: false, data: null, error: null });
  useEffect(() => {
    const n = nickname.trim();
    if (!/^[A-Za-z0-9_]{3,16}$/.test(n)) {
      setState({ loading: false, data: null, error: null });
      return;
    }
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    const t = setTimeout(() => {
      api<PlayerLookup>(`/database/players/${encodeURIComponent(n)}`)
        .then((data) => alive && setState({ loading: false, data, error: null }))
        .catch(() => alive && setState({ loading: false, data: null, error: "Ricerca non riuscita" }));
    }, delayMs);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [nickname, delayMs]);
  return state;
}

/** Compact player line: head, canonical name, Mojang verification, motive counters. */
export function PlayerInline({ nickname, debounce = false }: { nickname: string; debounce?: boolean }) {
  const { loading, data, error } = usePlayerLookup(nickname, debounce ? 400 : 0);
  return (
    <div className="flex items-center gap-3">
      <SkinHead uuid={data?.uuid} name={data?.nickname ?? nickname} size={40} round />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 truncate text-[14px] font-bold">
          {data?.nickname ?? nickname}
          {loading && <Spinner className="h-3.5 w-3.5 text-bone/40" />}
          {data?.verified && <BadgeCheck className="h-4 w-4 text-blood-bright" aria-label="Verificato su Mojang" />}
        </p>
        {data && !data.verified && !data.uuid && (
          <p className="flex items-center gap-1 text-[11.5px] text-[#E0A030]">
            <CircleAlert className="h-3 w-3" /> Non trovato su Mojang: controlla il nickname
          </p>
        )}
        {data?.uuid && <p className="truncate font-mono text-[10.5px] text-bone/35">{data.uuid}</p>}
        {error && <p className="text-[11.5px] text-bone/40">{error}</p>}
      </div>
      {data && data.motives.available + data.motives.used > 0 && (
        <div className="text-right">
          <SeverityCounter counts={data.motives.bySeverity} />
          <p className="mt-0.5 text-[10.5px] text-bone/40">{data.motives.available} liberi</p>
        </div>
      )}
    </div>
  );
}
