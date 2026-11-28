import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { sessionCookieName, type SessionInfo } from "@hybris/shared";

const SESSION_COOKIE = sessionCookieName(process.env.NODE_ENV === "production");

/**
 * Base URL of the backend service. In a deployment this is the URL injected by the service
 * binding; locally it falls back to the dev server.
 */
function backendBase(): string {
  const bound = process.env.BACKEND_INTERNAL_URL;
  if (bound) return bound.replace(/\/$/, "");
  if (process.env.NODE_ENV === "production") {
    throw new Error("BACKEND_INTERNAL_URL is not set: the backend service binding is missing");
  }
  return "http://127.0.0.1:4000";
}

export type ServerResult<T> = { status: number; data: T | null };

/** Server-side call to the backend on behalf of the current browser session. */
export async function backendFetch<T>(path: string): Promise<ServerResult<T>> {
  const jar = await cookies();
  const hdrs = await headers();
  const token = jar.get(SESSION_COOKIE)?.value;
  const forward: Record<string, string> = { accept: "application/json" };
  if (token) forward.cookie = `${SESSION_COOKIE}=${token}`;
  const xff = hdrs.get("x-forwarded-for");
  if (xff) forward["x-forwarded-for"] = xff;
  const ua = hdrs.get("user-agent");
  if (ua) forward["user-agent"] = ua;

  const res = await fetch(`${backendBase()}/api${path}`, { headers: forward, cache: "no-store" });
  if (res.status === 204) return { status: 204, data: null };
  const data = res.headers.get("content-type")?.includes("application/json") ? ((await res.json()) as T) : null;
  return { status: res.status, data };
}

export const getSession = cache(async (): Promise<SessionInfo | null> => {
  const r = await backendFetch<SessionInfo>("/auth/session");
  return r.status === 200 ? r.data : null;
});

/** For app pages: unauthenticated users go to /login, first-login users to the password change. */
export async function requireSession(): Promise<SessionInfo> {
  const s = await getSession();
  if (!s) redirect("/login");
  if (s.user.mustChangePassword) redirect("/password");
  return s;
}

/** Loads page data; 401 sends the user to /login, 403 returns null so the page can render "access denied". */
export async function loadOrNull<T>(path: string): Promise<T | null> {
  const r = await backendFetch<T>(path);
  if (r.status === 401) redirect("/login");
  if (r.status === 403 || r.status === 404) return null;
  if (r.status >= 400 || r.data === null) throw new Error(`Backend ${path} responded ${r.status}`);
  return r.data;
}

export function query(params: Record<string, string | number | undefined | null>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : "";
}

export function firstParam(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}
