import { LINK_CODE_ALPHABET, LINK_CODE_LENGTH, type LinkStatus, type StartLinkResponse } from "@hybris/shared";
import { env } from "../../config/env.js";
import { prisma, Prisma } from "../../lib/db.js";
import { offlineUuid, randomCode, sha256Hex } from "../../lib/crypto.js";
import { conflict, forbidden, notFound } from "../../lib/errors.js";
import { audit } from "../audit/service.js";
import { minecraftSelect, toMinecraft } from "../members/serialize.js";
import { notifyUser } from "../notifications/service.js";
import { lookupProfileByName } from "./mojang.js";

export function hashLinkCode(code: string): string {
  return sha256Hex(`hybris-link:${code.toUpperCase()}`);
}

export async function startLink(userId: string, nickname: string): Promise<StartLinkResponse> {
  const existing = await prisma.minecraftAccount.findUnique({ where: { userId }, select: { id: true } });
  if (existing) throw conflict("already_linked", "Il tuo account è già collegato a Minecraft.");

  let profile: { uuid: string; name: string };
  if (env.MINECRAFT_ONLINE_MODE) {
    const found = await lookupProfileByName(nickname);
    if (!found) throw notFound("nickname_not_found", "Nessun account Minecraft premium con questo nickname.");
    profile = found;
  } else {
    profile = { uuid: offlineUuid(nickname), name: nickname };
  }

  const taken = await prisma.minecraftAccount.findUnique({ where: { uuid: profile.uuid }, select: { userId: true } });
  if (taken) throw conflict("uuid_already_linked", "Questo account Minecraft è già collegato a un altro membro.");

  const expiresAt = new Date(Date.now() + env.LINK_CODE_TTL_SECONDS * 1000);
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = randomCode(LINK_CODE_ALPHABET, LINK_CODE_LENGTH);
    try {
      await prisma.$transaction(async (tx) => {
        await tx.accountLinkCode.deleteMany({ where: { userId, consumedAt: null } });
        await tx.accountLinkCode.create({
          data: { userId, codeHash: hashLinkCode(code), uuid: profile.uuid, nickname: profile.name, expiresAt },
        });
        await audit(
          {
            action: "minecraft.link_started",
            actorId: userId,
            targetType: "minecraft",
            targetId: profile.uuid,
            meta: { nickname: profile.name },
          },
          tx,
        );
      });
      return { code, nickname: profile.name, uuid: profile.uuid, expiresAt: expiresAt.toISOString() };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") continue;
      throw err;
    }
  }
  throw new Error("could not allocate a unique link code");
}

export async function getLinkStatus(userId: string): Promise<LinkStatus> {
  const [account, pending] = await Promise.all([
    prisma.minecraftAccount.findUnique({ where: { userId }, select: minecraftSelect }),
    prisma.accountLinkCode.findFirst({
      where: { userId, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      select: { nickname: true, uuid: true, expiresAt: true },
    }),
  ]);
  return {
    linked: toMinecraft(account),
    pending: !account && pending ? { ...pending, expiresAt: pending.expiresAt.toISOString() } : null,
    onlineMode: env.MINECRAFT_ONLINE_MODE,
    selfService: env.pluginKeys.some((k) => k.scopes.includes("link")),
  };
}

/**
 * Called by the Paper plugin. The UUID comes from the server (authenticated by Mojang at join in
 * online mode) and must match the UUID bound to the code when it was issued.
 */
export async function consumeLinkCode(input: { code: string; uuid: string; nickname: string }) {
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    const row = await tx.accountLinkCode.findUnique({ where: { codeHash: hashLinkCode(input.code) } });
    if (!row || row.consumedAt || row.expiresAt <= now) throw notFound("invalid_code", "Codice non valido o scaduto.");
    if (row.uuid !== input.uuid) throw forbidden("uuid_mismatch", "Il codice appartiene a un altro account Minecraft.");

    const claimed = await tx.accountLinkCode.updateMany({ where: { id: row.id, consumedAt: null }, data: { consumedAt: now } });
    if (claimed.count !== 1) throw notFound("invalid_code", "Codice non valido o scaduto.");

    const user = await tx.user.findUnique({
      where: { id: row.userId },
      select: { id: true, displayName: true, status: true, deletedAt: true, minecraft: { select: { id: true } } },
    });
    if (!user || user.deletedAt || user.status !== "ACTIVE") throw forbidden("account_disabled", "Account non attivo.");
    if (user.minecraft) throw conflict("already_linked", "Account già collegato.");
    const other = await tx.minecraftAccount.findUnique({ where: { uuid: input.uuid }, select: { id: true } });
    if (other) throw conflict("uuid_already_linked", "Questo account Minecraft è già collegato.");

    await tx.minecraftAccount.create({
      data: {
        userId: user.id,
        uuid: input.uuid,
        nickname: input.nickname,
        online: true,
        lastSeenAt: now,
        lastJoinAt: now,
      },
    });
    await audit(
      {
        action: "minecraft.linked",
        actorId: user.id,
        targetType: "user",
        targetId: user.id,
        meta: { uuid: input.uuid, nickname: input.nickname },
      },
      tx,
    );
    await notifyUser(
      user.id,
      { kind: "MINECRAFT", title: "Account Minecraft collegato", body: `${input.nickname} è ora associato al tuo profilo.`, link: "/profilo" },
      tx,
    );
    return { userId: user.id, displayName: user.displayName };
  });
}
