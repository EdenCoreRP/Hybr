"use client";

import type { MotiveSeverity } from "@hybris/shared";
import { tint } from "@/components/ui/Badge";
import { SEVERITIES, SEVERITY_COLOR, SEVERITY_LABEL } from "@/lib/labels";

const HINT: Record<MotiveSeverity, string> = {
  GRAVE: "Basta da solo",
  AGGRAVANTE: "Pesa sugli altri",
  LIEVE: "Da sommare",
};

export function SeverityPicker({ value, onChange }: { value: MotiveSeverity | null; onChange: (s: MotiveSeverity) => void }) {
  return (
    <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Gravità">
      {SEVERITIES.map((s) => {
        const on = value === s;
        const c = SEVERITY_COLOR[s];
        return (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={`${SEVERITY_LABEL[s]}: ${HINT[s]}`}
            onClick={() => onChange(s)}
            className="flex flex-col items-start rounded-[12px] border px-3 py-2.5 text-left transition-colors"
            style={on ? { borderColor: tint(c, 0.7), backgroundColor: tint(c, 0.16) } : { borderColor: "rgb(255 255 255 / 0.075)", backgroundColor: "rgb(255 255 255 / 0.02)" }}
          >
            <span className="flex items-center gap-1.5 text-[12.5px] font-bold">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: c }} aria-hidden="true" />
              {SEVERITY_LABEL[s]}
            </span>
            <span className="mt-0.5 text-[11px] text-bone/40">{HINT[s]}</span>
          </button>
        );
      })}
    </div>
  );
}
