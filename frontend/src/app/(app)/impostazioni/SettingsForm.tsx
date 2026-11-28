"use client";

import { useState } from "react";
import type { SettingEntry } from "@hybris/shared";
import { useMutation } from "@/components/providers/SessionProvider";
import { Button } from "@/components/ui/Button";
import { Checkbox, Input } from "@/components/ui/Field";
import { RelativeTime } from "@/components/ui/RelativeTime";
import { useToast } from "@/components/ui/Toast";
import { errorMessage } from "@/lib/api";

function SettingRow({ s }: { s: SettingEntry }) {
  const mutate = useMutation();
  const toast = useToast();
  const [value, setValue] = useState<unknown>(s.value);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(value) !== JSON.stringify(s.value);

  async function save(v: unknown) {
    setBusy(true);
    try {
      await mutate("PUT", `/settings/${encodeURIComponent(s.key)}`, { value: v });
      toast.success("Impostazione salvata");
    } catch (err) {
      toast.error("Salvataggio non riuscito", errorMessage(err));
      setValue(s.value);
    }
    setBusy(false);
  }

  return (
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
      <div className="min-w-0 sm:w-[340px] sm:shrink-0">
        <p className="text-[13.5px] font-semibold">{s.label}</p>
        <p className="font-mono text-[11px] text-bone/35">
          {s.key}
          {s.updatedAt && (
            <>
              {" "}
              · modificato <RelativeTime iso={s.updatedAt} />
            </>
          )}
        </p>
      </div>
      {typeof s.value === "boolean" ? (
        <Checkbox
          label={value ? "Attivo" : "Disattivato"}
          checked={Boolean(value)}
          disabled={busy}
          onChange={(e) => {
            setValue(e.target.checked);
            void save(e.target.checked);
          }}
        />
      ) : (
        <div className="flex flex-1 gap-2">
          <Input value={String(value ?? "")} onChange={(e) => setValue(e.target.value)} maxLength={200} aria-label={s.label} />
          <Button loading={busy} disabled={!dirty} onClick={() => save(value)}>
            Salva
          </Button>
        </div>
      )}
    </li>
  );
}

export function SettingsForm({ settings }: { settings: SettingEntry[] }) {
  return (
    <ul className="divide-y divide-line">
      {settings.map((s) => (
        <SettingRow key={s.key} s={s} />
      ))}
    </ul>
  );
}
