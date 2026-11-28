import { env } from "../../config/env.js";
import { prisma } from "../../lib/db.js";
import { logger } from "../../lib/logger.js";
import { fetchTextures } from "./mojang.js";

const FRESH_MS = 6 * 60 * 60 * 1000;
const MISSING_FRESH_MS = 60 * 60 * 1000;
const MAX_SKIN_BYTES = 64 * 1024;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export type Skin = { png: Buffer; model: "classic" | "slim" };

/** Accepts only real PNGs in the two Minecraft skin layouts (64x64 modern, 64x32 legacy). */
export function isValidSkinPng(buf: Buffer): boolean {
  if (buf.length < 24 || buf.length > MAX_SKIN_BYTES) return false;
  if (!buf.subarray(0, 8).equals(PNG_SIGNATURE)) return false;
  if (buf.toString("ascii", 12, 16) !== "IHDR") return false;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  return width === 64 && (height === 64 || height === 32);
}

async function download(url: string): Promise<Buffer | null> {
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) return null;
  const declared = Number(res.headers.get("content-length") ?? "0");
  if (declared > MAX_SKIN_BYTES) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  return isValidSkinPng(buf) ? buf : null;
}

const inflight = new Map<string, Promise<Skin | null>>();

async function refresh(uuid: string, stale: Skin | null): Promise<Skin | null> {
  try {
    const textures = await fetchTextures(uuid);
    const png = textures?.skinUrl ? await download(textures.skinUrl) : null;
    const model = textures?.model ?? "classic";
    await prisma.skinCache.upsert({
      where: { uuid },
      create: { uuid, texture: png ? new Uint8Array(png) : null, model, fetchedAt: new Date() },
      update: { texture: png ? new Uint8Array(png) : null, model, fetchedAt: new Date() },
    });
    return png ? { png, model } : null;
  } catch (err) {
    logger.warn({ err, uuid }, "skin_refresh_failed");
    return stale;
  }
}

export async function getSkin(uuid: string): Promise<Skin | null> {
  const cached = await prisma.skinCache.findUnique({ where: { uuid } });
  const stale: Skin | null = cached?.texture
    ? { png: Buffer.from(cached.texture), model: cached.model === "slim" ? "slim" : "classic" }
    : null;
  if (cached) {
    const age = Date.now() - cached.fetchedAt.getTime();
    if (age < (cached.texture ? FRESH_MS : MISSING_FRESH_MS)) return stale;
  }
  if (!env.MINECRAFT_ONLINE_MODE) return stale;

  let p = inflight.get(uuid);
  if (!p) {
    p = refresh(uuid, stale).finally(() => inflight.delete(uuid));
    inflight.set(uuid, p);
  }
  return p;
}
