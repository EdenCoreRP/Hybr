"use client";

import { createContext, useCallback, useContext } from "react";
import { useRouter } from "next/navigation";
import type { PermissionKey, SessionInfo } from "@hybris/shared";
import { api, ApiError } from "@/lib/api";

const SessionContext = createContext<SessionInfo | null>(null);

export function SessionProvider({ value, children }: { value: SessionInfo; children: React.ReactNode }) {
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionInfo {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
}

export function useCan() {
  const s = useSession();
  return useCallback((...keys: PermissionKey[]) => keys.every((k) => s.permissions.includes(k)), [s.permissions]);
}

type Method = "POST" | "PATCH" | "PUT" | "DELETE";

/**
 * Mutation helper bound to the session's CSRF token. After a successful call the server
 * components are re-rendered so every view reflects the new state.
 */
export function useMutation() {
  const s = useSession();
  const router = useRouter();
  return useCallback(
    async <T = unknown,>(method: Method, path: string, body?: unknown, opts: { refresh?: boolean } = {}): Promise<T> => {
      try {
        const result = await api<T>(path, { method, body, csrf: s.csrfToken });
        if (opts.refresh !== false) router.refresh();
        return result;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) router.replace("/login");
        if (err instanceof ApiError && err.code === "csrf_invalid") router.refresh();
        throw err;
      }
    },
    [s.csrfToken, router],
  );
}
