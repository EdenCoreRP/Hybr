import { Send } from "lucide-react";
import { TELEGRAM_RE } from "@hybris/shared";

/** "@handle" that opens the member's Telegram chat. Renders nothing for a missing or malformed handle. */
export function TelegramLink({ handle, className = "" }: { handle: string | null | undefined; className?: string }) {
  if (!handle || !TELEGRAM_RE.test(handle)) return null;
  return (
    <a
      href={`https://t.me/${handle}`}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-1.5 rounded-full border border-[#2AABEE]/35 bg-[#2AABEE]/10 px-2.5 py-1 font-mono text-[12.5px] text-[#7cc8f2] transition-colors hover:border-[#2AABEE]/60 hover:bg-[#2AABEE]/20 hover:text-white ${className}`}
      title={`Apri @${handle} su Telegram`}
    >
      <Send className="h-3.5 w-3.5" />@{handle}
    </a>
  );
}
