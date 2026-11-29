import { env } from "../../config/env.js";
import { prisma } from "../../lib/db.js";
import { logger } from "../../lib/logger.js";
import { audit } from "../audit/service.js";
import { fetchSessionProfile, lookupProfileByName } from "./mojang.js";
import { playerKey } from "./players.js";

// Mojang allows roughly 600 profile requests per 10 minutes per IP; one per second keeps far below it.
const DELAY_MS = 1100;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function renameEverywhere(uuid: string, name: string) {
  const key = playerKey(name);
  const account = await prisma.minecraftAccount.findUnique({ where: { uuid }, select: { id: true, userId: true, nickname: true } });
  await prisma.$transaction(async (tx) => {
    if (account && account.nickname !== name) {
      await tx.minecraftAccount.update({ where: { id: account.id }, data: { nickname: name } });
      await audit(
        { action: "minecraft.nickname_changed", actorId: account.userId, targetType: "user", targetId: account.userId, meta: { from: account.nickname, to: name, source: "mojang" }, ip: null },
        tx,
      );
    }
    await tx.motive.updateMany({ where: { targetUuid: uuid, NOT: { targetNickname: name } }, data: { targetNickname: name, targetKey: key } });
    await tx.killRecord.updateMany({ where: { targetUuid: uuid, NOT: { targetNickname: name } }, data: { targetNickname: name, targetKey: key } });
  });
}

/**
 * Follows renames: every known UUID is looked up on Mojang and the stored nickname updated.
 * Records saved while Mojang was unreachable (no UUID yet) get their UUID filled in by name.
 */
export async function syncMinecraftNames(
  opts: { maxLookups?: number; budgetMs?: number } = {},
): Promise<{ checked: number; renamed: number; resolved: number }> {
  const maxLookups = opts.maxLookups ?? 300;
  const deadline = Date.now() + (opts.budgetMs ?? Number.POSITIVE_INFINITY);
  const outOfBudget = (checked: number) => checked >= maxLookups || Date.now() >= deadline;
  if (!env.MINECRAFT_ONLINE_MODE) return { checked: 0, renamed: 0, resolved: 0 };
  const [accounts, motiveUuids, killUuids, unresolvedMotives, unresolvedKills] = await Promise.all([
    prisma.minecraftAccount.findMany({ select: { uuid: true, nickname: true } }),
    prisma.motive.findMany({ where: { targetUuid: { not: null } }, distinct: ["targetUuid"], select: { targetUuid: true, targetNickname: true } }),
    prisma.killRecord.findMany({ where: { targetUuid: { not: null } }, distinct: ["targetUuid"], select: { targetUuid: true, targetNickname: true } }),
    prisma.motive.findMany({ where: { targetUuid: null, deletedAt: null }, distinct: ["targetKey"], select: { targetKey: true } }),
    prisma.killRecord.findMany({ where: { targetUuid: null, deletedAt: null }, distinct: ["targetKey"], select: { targetKey: true } }),
  ]);

  const known = new Map<string, string>();
  for (const a of accounts) known.set(a.uuid, a.nickname);
  for (const m of [...motiveUuids, ...killUuids]) if (m.targetUuid && !known.has(m.targetUuid)) known.set(m.targetUuid, m.targetNickname);

  let checked = 0;
  let renamed = 0;
  let resolved = 0;
  const order = [...known].sort(() => Math.random() - 0.5);
  for (const [uuid, stored] of order) {
    if (outOfBudget(checked)) break;
    checked++;
    try {
      const profile = await fetchSessionProfile(uuid);
      if (profile?.name && profile.name !== stored) {
        await renameEverywhere(uuid, profile.name);
        renamed++;
      }
    } catch (err) {
      logger.warn({ err, uuid }, "name_sync_lookup_failed");
    }
    await sleep(DELAY_MS);
  }

  const keys = [...new Set([...unresolvedMotives, ...unresolvedKills].map((r) => r.targetKey))].sort(() => Math.random() - 0.5);
  for (const key of keys) {
    if (outOfBudget(checked)) break;
    checked++;
    try {
      const p = await lookupProfileByName(key);
      if (p) {
        await prisma.motive.updateMany({ where: { targetUuid: null, targetKey: key }, data: { targetUuid: p.uuid, targetNickname: p.name, targetKey: playerKey(p.name) } });
        await prisma.killRecord.updateMany({ where: { targetUuid: null, targetKey: key }, data: { targetUuid: p.uuid, targetNickname: p.name, targetKey: playerKey(p.name) } });
        resolved++;
      }
    } catch (err) {
      logger.warn({ err, key }, "name_sync_resolve_failed");
    }
    await sleep(DELAY_MS);
  }

  logger.info({ checked, renamed, resolved }, "minecraft_name_sync_completed");
  return { checked, renamed, resolved };
}

export function scheduleNameSync(): () => void {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await syncMinecraftNames();
    } catch (err) {
      logger.error({ err }, "minecraft_name_sync_failed");
    } finally {
      running = false;
    }
  };
  const first = setTimeout(run, 60_000);
  const every = setInterval(run, 6 * 60 * 60 * 1000);
  first.unref();
  every.unref();
  return () => {
    clearTimeout(first);
    clearInterval(every);
  };
}
