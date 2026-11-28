"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck } from "lucide-react";
import type { NotificationItem, Paginated } from "@hybris/shared";
import { useMutation, useSession } from "@/components/providers/SessionProvider";
import { Popover } from "@/components/ui/Popover";
import { RelativeTime } from "@/components/ui/RelativeTime";
import { Spinner } from "@/components/ui/Spinner";
import { api } from "@/lib/api";
import { NOTIFICATION_LABEL } from "@/lib/labels";

export function NotificationsMenu() {
  const session = useSession();
  const mutate = useMutation();
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const unread = session.unreadNotifications;

  const load = useCallback(async () => {
    setItems(null);
    try {
      const r = await api<Paginated<NotificationItem>>("/notifications?pageSize=8");
      setItems(r.items);
    } catch {
      setItems([]);
    }
  }, []);

  async function open(n: NotificationItem, close: () => void) {
    close();
    if (!n.readAt) await mutate("POST", `/notifications/${n.id}/read`).catch(() => undefined);
    if (n.link) router.push(n.link);
  }

  return (
    <Popover
      className="w-[min(380px,calc(100vw-1.5rem))]"
      trigger={({ open: isOpen, toggle }) => (
        <button
          type="button"
          onClick={() => {
            if (!isOpen) void load();
            toggle();
          }}
          className={`relative grid h-10 w-10 place-items-center rounded-full border transition-colors ${isOpen ? "border-line-strong bg-white/[0.06] text-bone" : "border-line bg-white/[0.03] text-bone/65 hover:border-line-strong hover:text-bone"}`}
          aria-label={unread > 0 ? `Notifiche, ${unread} non lette` : "Notifiche"}
          aria-expanded={isOpen}
        >
          <Bell className="h-[17px] w-[17px]" />
          {unread > 0 && (
            <span key={unread} className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] animate-pop place-items-center rounded-full bg-blood-bright px-1 text-[10px] font-bold leading-none text-white ring-2 ring-[#0b0b0b]">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </button>
      )}
    >
      {(close) => (
        <div>
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="text-[13px] font-bold">Notifiche</p>
            {unread > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await mutate("POST", "/notifications/read-all").catch(() => undefined);
                  setItems((list) => list?.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })) ?? null);
                }}
                className="inline-flex items-center gap-1.5 text-[12px] font-medium text-bone/50 transition-colors hover:text-bone"
              >
                <CheckCheck className="h-3.5 w-3.5" /> Segna come lette
              </button>
            )}
          </div>
          <div className="max-h-[420px] overflow-y-auto">
            {items === null ? (
              <div className="grid h-24 place-items-center text-bone/40">
                <Spinner />
              </div>
            ) : items.length === 0 ? (
              <p className="px-4 py-10 text-center text-[13px] text-bone/40">Nessuna notifica.</p>
            ) : (
              <ul>
                {items.map((n) => (
                  <li key={n.id} className="border-b border-line last:border-b-0">
                    <button type="button" onClick={() => open(n, close)} className="flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-white/[0.04]">
                      <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-blood-bright"}`} aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-3">
                          <span className="eyebrow !text-[9.5px]">{NOTIFICATION_LABEL[n.kind]}</span>
                          <RelativeTime iso={n.createdAt} className="text-[11px] text-bone/35" />
                        </span>
                        <span className={`mt-1 block text-[13px] font-medium ${n.readAt ? "text-bone/55" : "text-bone"}`}>{n.title}</span>
                        {n.body && <span className="mt-0.5 block truncate text-[12px] text-bone/40">{n.body}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </Popover>
  );
}
