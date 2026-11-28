// Fixed time zone so server-rendered and hydrated output match exactly.
const TZ = "Europe/Rome";

const dateTime = new Intl.DateTimeFormat("it-IT", { timeZone: TZ, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const dateOnly = new Intl.DateTimeFormat("it-IT", { timeZone: TZ, day: "2-digit", month: "short", year: "numeric" });
const timeOnly = new Intl.DateTimeFormat("it-IT", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const inputDate = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });

export function formatDateTime(iso: string | null | undefined): string {
  return iso ? dateTime.format(new Date(iso)) : "—";
}

export function formatDate(iso: string | null | undefined): string {
  return iso ? dateOnly.format(new Date(iso)) : "—";
}

export function formatTime(iso: string | null | undefined): string {
  return iso ? timeOnly.format(new Date(iso)) : "—";
}

/** YYYY-MM-DD in the organisation's time zone, for <input type="date">. */
export function toDateInput(iso: string | null | undefined): string {
  return iso ? inputDate.format(new Date(iso)) : "";
}

export function relative(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "mai";
  const diff = Math.round((now - new Date(iso).getTime()) / 1000);
  if (diff < 45) return "adesso";
  if (diff < 3600) return `${Math.round(diff / 60)} min fa`;
  if (diff < 86_400) return `${Math.round(diff / 3600)} h fa`;
  if (diff < 86_400 * 7) {
    const d = Math.round(diff / 86_400);
    return d === 1 ? "ieri" : `${d} giorni fa`;
  }
  return formatDate(iso);
}

export function formatPlaytime(seconds: number | null | undefined): string {
  if (seconds == null) return "—";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

export function shortUuid(uuid: string): string {
  return `${uuid.slice(0, 8)}…${uuid.slice(-4)}`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/[\s._-]+/).filter(Boolean);
  return (parts.length > 1 ? `${parts[0]![0]}${parts[1]![0]}` : name.slice(0, 2)).toUpperCase();
}

export function describeUserAgent(ua: string | null): string {
  if (!ua) return "Dispositivo sconosciuto";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} · ${os}` : browser;
}
