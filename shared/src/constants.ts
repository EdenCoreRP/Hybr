export const CSRF_HEADER = "x-csrf-token";

export function sessionCookieName(production: boolean): string {
  // __Host- forces Secure, Path=/ and no Domain: the cookie cannot be scoped to a sibling subdomain.
  return production ? "__Host-hybris_sid" : "hybris_sid";
}

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

export const USERNAME_RE = /^[a-z0-9_.-]{3,32}$/;
export const NICKNAME_RE = /^[A-Za-z0-9_]{3,16}$/;
/** Telegram username, stored without "@": 5-32 characters, starts with a letter. */
export const TELEGRAM_RE = /^[A-Za-z][A-Za-z0-9_]{4,31}$/;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// No 0/O/1/I: codes are typed by hand in the Minecraft chat.
export const LINK_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const LINK_CODE_LENGTH = 8;
export const LINK_CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/;

export const PAGE_SIZE_DEFAULT = 25;
export const PAGE_SIZE_MAX = 100;

export const SERVER_STALE_SECONDS = 90;

export const PLUGIN_SCOPES = ["link", "presence", "read"] as const;
export type PluginScope = (typeof PLUGIN_SCOPES)[number];

export const INTEGRATION_TOKEN_PREFIX = "hyb_";

/**
 * Canonical form of a forum thread URL, so the link saved on a request and the page the
 * extension is looking at compare equal: lower-case host, no query/fragment, no trailing
 * slash and no trailing pagination segment.
 */
export function forumKey(raw: string): string | null {
  const m = /^(https?):\/\/([^/?#]+)([^?#]*)/i.exec(raw.trim());
  if (!m) return null;
  const host = m[2]!.toLowerCase().replace(/^www\./, "");
  let path = (m[3] ?? "").replace(/\/+$/, "");
  path = path.replace(/\/(?:page|pagina|p)[-/]?\d+$/i, "");
  return `${host}${path.toLowerCase()}`;
}
