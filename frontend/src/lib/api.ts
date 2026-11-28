"use client";

import { CSRF_HEADER, type ApiError as ApiErrorBody } from "@hybris/shared";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly issues: Array<{ path: string; message: string }> = [],
  ) {
    super(message);
  }
}

const FALLBACK: Record<string, string> = {
  unauthorized: "Sessione scaduta. Accedi di nuovo.",
  csrf_invalid: "Sessione aggiornata, riprova.",
  bad_origin: "Richiesta non consentita.",
  missing_permission: "Non hai i permessi per questa operazione.",
  rank_insufficient: "Il tuo grado non consente questa operazione.",
  self_management: "Non puoi modificare i tuoi privilegi.",
  rate_limited: "Troppe richieste, riprova tra poco.",
  too_many_attempts: "Troppi tentativi. Attendi qualche minuto.",
  validation_error: "Controlla i campi evidenziati.",
  conflict: "Esiste già un elemento con questi dati.",
  not_found: "Elemento non trovato.",
  internal_error: "Errore del server. Riprova.",
  network: "Portale non raggiungibile. Controlla la connessione.",
};

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  return FALLBACK.internal_error!;
}

/** Browser call to the backend through the same-origin /api proxy, with the session's CSRF token. */
export async function api<T = unknown>(
  path: string,
  opts: { method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE"; body?: unknown; csrf?: string } = {},
): Promise<T> {
  const method = opts.method ?? "GET";
  const headers: Record<string, string> = { accept: "application/json" };
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  if (opts.csrf && method !== "GET") headers[CSRF_HEADER] = opts.csrf;

  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      credentials: "same-origin",
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "network", FALLBACK.network!);
  }
  if (res.status === 204) return undefined as T;
  const isJson = res.headers.get("content-type")?.includes("application/json");
  const data = isJson ? ((await res.json()) as unknown) : null;
  if (!res.ok) {
    const body = (data ?? {}) as Partial<ApiErrorBody>;
    const code = body.error ?? "internal_error";
    const message =
      body.issues?.[0]?.message ?? body.message ?? FALLBACK[code] ?? FALLBACK.internal_error!;
    throw new ApiError(res.status, code, message, body.issues ?? []);
  }
  return data as T;
}
