"use client";

import { useEffect, useState } from "react";
import type { ServerStatusInfo } from "@hybris/shared";
import { StatusDot } from "@/components/ui/StatusDot";
import { Tooltip } from "@/components/ui/Tooltip";
import { api } from "@/lib/api";
import { formatTime } from "@/lib/format";

const POLL_MS = 30_000;

export function ServerIndicator({ initial }: { initial: ServerStatusInfo }) {
  const [s, setS] = useState(initial);

  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      api<ServerStatusInfo>("/dashboard/server").then(setS).catch(() => undefined);
    }, POLL_MS);
    return () => clearInterval(t);
  }, []);

  // Without a reporting plugin there is never a heartbeat: show nothing rather than a false "offline".
  if (!s.lastHeartbeatAt) return null;

  const detail = s.online
    ? `${s.version ?? "Server"}${s.tps != null ? ` · TPS ${s.tps.toFixed(1)}` : ""} · agg. ${formatTime(s.lastHeartbeatAt)}`
    : `Ultimo segnale ${formatTime(s.lastHeartbeatAt)}`;

  return (
    <Tooltip content={detail} side="bottom">
      <span className="hidden h-10 items-center gap-2 rounded-full border border-line bg-white/[0.03] px-3 sm:flex" tabIndex={0}>
        <StatusDot key={String(s.online)} online={s.online} />
        <span className="text-[12px] font-semibold text-bone/70">
          {s.online ? (
            <>
              <span className="text-bone">{s.playerCount}</span>/{s.maxPlayers}
            </>
          ) : (
            "Offline"
          )}
        </span>
      </span>
    </Tooltip>
  );
}
