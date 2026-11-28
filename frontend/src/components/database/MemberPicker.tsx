"use client";

import { useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import { SkinHead } from "@/components/minecraft/SkinHead";
import type { MemberOption } from "@/lib/members";

/** Multi-select of members shown as avatar chips. */
export function MemberPicker({ members, value, onChange, max = 15 }: {
  members: MemberOption[];
  value: string[];
  onChange: (ids: string[]) => void;
  max?: number;
}) {
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? members.filter((m) => m.displayName.toLowerCase().includes(s) || m.nickname?.toLowerCase().includes(s)) : members;
  }, [members, q]);

  const toggle = (id: string) => {
    if (value.includes(id)) onChange(value.filter((v) => v !== id));
    else if (value.length < max) onChange([...value, id]);
  };

  if (members.length === 0) return <p className="text-[12.5px] text-bone/40">Elenco membri non disponibile.</p>;

  return (
    <div>
      {members.length > 8 && (
        <div className="relative mb-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-bone/35" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filtra membri"
            className="h-9 w-full rounded-[9px] border border-line bg-white/[0.03] pl-8 pr-3 text-[13px] placeholder:text-bone/30 focus:border-blood-bright/60 focus:outline-none"
          />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {list.map((m) => {
          const on = value.includes(m.id);
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => toggle(m.id)}
              aria-pressed={on}
              className={`inline-flex h-9 items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-[12.5px] font-semibold transition-colors ${on ? "border-blood-bright/60 bg-blood-bright/15 text-white" : "border-line bg-white/[0.03] text-bone/70 hover:border-line-strong hover:text-bone"}`}
            >
              <SkinHead uuid={m.minecraftUuid} name={m.displayName} size={26} round />
              {m.displayName}
              {on && <Check className="h-3.5 w-3.5 text-blood-bright" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
