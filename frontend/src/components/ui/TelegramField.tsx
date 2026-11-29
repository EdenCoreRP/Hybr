"use client";

import { Send } from "lucide-react";
import { TELEGRAM_RE } from "@hybris/shared";
import { Field, Input } from "./Field";

/** Same normalisation as the server: "@name", "name" or a t.me link all become "name". */
export function cleanTelegram(raw: string): string {
  return raw
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?(t\.me|telegram\.me)\//i, "")
    .replace(/^@/, "");
}

export function TelegramField({ id, value, onChange, label = "Telegram" }: { id: string; value: string; onChange: (v: string) => void; label?: string }) {
  const clean = cleanTelegram(value);
  const invalid = clean !== "" && !TELEGRAM_RE.test(clean);
  return (
    <Field label={label} htmlFor={id} hint="Facoltativo · il @ apre direttamente la chat Telegram" error={invalid ? "Username Telegram non valido (5-32 caratteri: lettere, numeri, _)" : null}>
      <Input id={id} icon={<Send />} value={value} onChange={(e) => onChange(e.target.value)} placeholder="@username" maxLength={64} autoComplete="off" spellCheck={false} className="font-mono" />
    </Field>
  );
}
