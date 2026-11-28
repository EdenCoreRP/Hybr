import { env } from "../../config/env.js";
import { dashUuid } from "../../lib/crypto.js";
import { HttpError } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";

const TIMEOUT_MS = 5000;
const TEXTURE_HOST = "textures.minecraft.net";

export type MojangProfile = { uuid: string; name: string };
export type SkinTextures = { skinUrl: string | null; model: "classic" | "slim" };
export type SessionProfile = { name: string; textures: SkinTextures };

function isProfileBody(v: unknown): v is { id: string; name: string } {
  return (
    typeof v === "object" &&
    v !== null &&
    typeof (v as { id?: unknown }).id === "string" &&
    /^[0-9a-f]{32}$/i.test((v as { id: string }).id) &&
    typeof (v as { name?: unknown }).name === "string"
  );
}

async function lookup(url: string): Promise<MojangProfile | null | "error"> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "application/json" } });
    if (res.status === 204 || res.status === 404) return null;
    if (!res.ok) return "error";
    const body: unknown = await res.json();
    if (!isProfileBody(body)) return "error";
    return { uuid: dashUuid(body.id), name: body.name };
  } catch (err) {
    logger.warn({ err, url }, "mojang_lookup_failed");
    return "error";
  }
}

/** Resolves a premium nickname to its UUID through Mojang. Never trusts client-supplied UUIDs. */
export async function lookupProfileByName(nickname: string): Promise<MojangProfile | null> {
  const name = encodeURIComponent(nickname);
  const primary = await lookup(`${env.MOJANG_API_BASE}/users/profiles/minecraft/${name}`);
  if (primary !== "error") return primary;
  const fallback = await lookup(`${env.MINECRAFT_SERVICES_BASE}/minecraft/profile/lookup/name/${name}`);
  if (fallback !== "error") return fallback;
  throw new HttpError(502, "mojang_unavailable", "Servizi Mojang non raggiungibili, riprova tra poco.");
}

type TexturesPayload = { textures?: { SKIN?: { url?: unknown; metadata?: { model?: unknown } } } };

export function parseTexturesProperty(base64: string): SkinTextures {
  const decoded = JSON.parse(Buffer.from(base64, "base64").toString("utf8")) as TexturesPayload;
  const skin = decoded.textures?.SKIN;
  const model = skin?.metadata?.model === "slim" ? "slim" : "classic";
  if (!skin || typeof skin.url !== "string") return { skinUrl: null, model };
  const url = new URL(skin.url);
  if (url.hostname !== TEXTURE_HOST) throw new Error(`unexpected texture host ${url.hostname}`);
  url.protocol = "https:";
  return { skinUrl: url.toString(), model };
}

/** Session server profile (current name + skin) for a UUID; null when the profile does not exist. */
export async function fetchSessionProfile(uuid: string): Promise<SessionProfile | null> {
  const hex = uuid.replace(/-/g, "");
  const res = await fetch(`${env.MOJANG_SESSION_BASE}/session/minecraft/profile/${hex}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { accept: "application/json" },
  });
  if (res.status === 204 || res.status === 404) return null;
  if (!res.ok) throw new Error(`session server responded ${res.status}`);
  const body = (await res.json()) as { name?: unknown; properties?: Array<{ name?: string; value?: string }> };
  const name = typeof body.name === "string" ? body.name : "";
  const prop = body.properties?.find((p) => p.name === "textures");
  return { name, textures: prop?.value ? parseTexturesProperty(prop.value) : { skinUrl: null, model: "classic" } };
}

export async function fetchTextures(uuid: string): Promise<SkinTextures | null> {
  const p = await fetchSessionProfile(uuid);
  return p ? p.textures : null;
}
