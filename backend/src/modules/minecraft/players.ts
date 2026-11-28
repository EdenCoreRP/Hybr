import { env } from "../../config/env.js";
import { offlineUuid } from "../../lib/crypto.js";
import { HttpError } from "../../lib/errors.js";
import { lookupProfileByName } from "./mojang.js";

export type ResolvedPlayer = { nickname: string; key: string; uuid: string | null; verified: boolean };

const TTL_FOUND_MS = 10 * 60 * 1000;
const TTL_MISSING_MS = 2 * 60 * 1000;
const cache = new Map<string, { value: ResolvedPlayer; expires: number }>();

export function playerKey(nickname: string): string {
  return nickname.trim().toLowerCase();
}

/**
 * Turns a typed nickname into a stable identity. Online mode: canonical name + UUID from Mojang, so
 * records keep following the player after a rename. If Mojang is down the record is still saved
 * with the typed name (verified=false) and the name sync job fills the UUID in later.
 */
export async function resolvePlayer(nickname: string): Promise<ResolvedPlayer> {
  const key = playerKey(nickname);
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;

  let value: ResolvedPlayer;
  if (!env.MINECRAFT_ONLINE_MODE) {
    value = { nickname, key, uuid: offlineUuid(nickname), verified: false };
  } else {
    try {
      const p = await lookupProfileByName(nickname);
      value = p ? { nickname: p.name, key: playerKey(p.name), uuid: p.uuid, verified: true } : { nickname, key, uuid: null, verified: false };
    } catch (err) {
      if (err instanceof HttpError && err.code === "mojang_unavailable") return { nickname, key, uuid: null, verified: false };
      throw err;
    }
  }
  cache.set(key, { value, expires: Date.now() + (value.uuid ? TTL_FOUND_MS : TTL_MISSING_MS) });
  return value;
}

export function clearPlayerCache() {
  cache.clear();
}
