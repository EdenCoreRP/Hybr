import Link from "next/link";
import { Pin, XCircle } from "lucide-react";
import type { Announcement, AuditEntry, LoginRecord } from "@hybris/shared";
import { KindTag } from "@/components/ui/Badge";
import { RelativeTime } from "@/components/ui/RelativeTime";
import { describeUserAgent } from "@/lib/format";
import { actionLabel, describeEvent } from "@/lib/labels";

export function ActivityList({ items, empty = "Nessuna attività registrata.", showIp = false }: { items: AuditEntry[]; empty?: string; showIp?: boolean }) {
  if (items.length === 0) return <p className="py-6 text-center text-[13px] text-bone/40">{empty}</p>;
  return (
    <ol>
      {items.map((e) => {
        const detail = describeEvent(e);
        return (
          <li key={e.id} className="flex gap-3 border-b border-line py-3 last:border-b-0">
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${e.success ? "bg-bone/25" : "bg-blood-bright"}`} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] leading-snug">
                {!e.success && <XCircle className="mr-1 inline h-3.5 w-3.5 -translate-y-px text-blood-bright" aria-label="Fallito" />}
                <span className={`font-semibold ${e.success ? "text-bone" : "text-[#ff6b74]"}`}>{actionLabel(e.action)}</span>
                {e.actor && (
                  <>
                    <span className="text-bone/30"> · </span>
                    <Link href={`/membri/${e.actor.id}`} className="text-bone/65 transition-colors hover:text-bone">
                      {e.actor.displayName}
                    </Link>
                  </>
                )}
              </p>
              {(detail || (showIp && e.ip)) && (
                <p className="mt-0.5 truncate text-[12.5px] text-bone/45">
                  {detail}
                  {showIp && e.ip && <span className="ml-2 font-mono text-[11px] text-bone/30">{e.ip}</span>}
                </p>
              )}
            </div>
            <RelativeTime iso={e.createdAt} className="shrink-0 pt-0.5 text-[11.5px] text-bone/35" />
          </li>
        );
      })}
    </ol>
  );
}

const REASON: Record<string, string> = {
  bad_password: "password errata",
  unknown_user: "utente inesistente",
  bad_totp: "codice 2FA errato",
  locked: "bloccato",
  status_suspended: "account sospeso",
  status_removed: "account rimosso",
};

export function LoginList({ items, showUser = false }: { items: LoginRecord[]; showUser?: boolean }) {
  if (items.length === 0) return <p className="py-6 text-center text-[13px] text-bone/40">Nessun accesso registrato.</p>;
  return (
    <ul>
      {items.map((l) => (
        <li key={l.id} className="flex items-start justify-between gap-3 border-b border-line py-3 last:border-b-0">
          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium">
              {showUser && l.user ? (
                <Link href={`/membri/${l.user.id}`} className="text-bone hover:underline">
                  {l.user.displayName}
                </Link>
              ) : (
                <span className={l.success ? "text-bone/85" : "text-[#ff6b74]"}>{l.success ? "Accesso riuscito" : `Fallito · ${REASON[l.reason ?? ""] ?? l.reason ?? ""}`}</span>
              )}
            </p>
            <p className="mt-0.5 truncate text-[12px] text-bone/40">
              {describeUserAgent(l.userAgent)}
              {l.ip && <span className="ml-2 font-mono text-[11px]">{l.ip}</span>}
            </p>
          </div>
          <RelativeTime iso={l.createdAt} className="shrink-0 text-[11.5px] text-bone/35" />
        </li>
      ))}
    </ul>
  );
}

export function AnnouncementPreview({ a }: { a: Announcement }) {
  return (
    <article className="border-b border-line py-4 last:border-b-0">
      <div className="flex items-center gap-2">
        <KindTag kind={a.kind} />
        {a.pinned && <Pin className="h-3.5 w-3.5 text-blood-bright" aria-label="Fissata" />}
        <RelativeTime iso={a.createdAt} className="ml-auto text-[11.5px] text-bone/35" />
      </div>
      <Link href="/comunicazioni" className="mt-2.5 block text-[15.5px] font-bold text-bone transition-colors hover:text-white">
        {a.title}
      </Link>
      <p className="mt-1 line-clamp-2 whitespace-pre-line text-[13px] leading-relaxed text-bone/50">{a.body}</p>
      {a.author && <p className="mt-2 text-[12px] text-bone/35">— {a.author.displayName}</p>}
    </article>
  );
}
