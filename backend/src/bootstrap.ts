import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { displayNameSchema, nicknameSchema, telegramSchema, usernameSchema } from "@hybris/shared";
import { prisma } from "./lib/db.js";
import { hashPassword, isArgon2idHash, passwordPolicyError } from "./lib/password.js";
import { audit } from "./modules/audit/service.js";
import { resolvePlayer } from "./modules/minecraft/players.js";
import { seedDefaultRolesIfEmpty, syncPermissionCatalog } from "./modules/system/seed.js";

const accountSchema = z
  .object({
    username: usernameSchema,
    displayName: displayNameSchema,
    grade: z.string().trim().min(1),
    minecraft: nicknameSchema.nullable().optional(),
    telegram: telegramSchema.optional(),
    password: z.string().optional(),
    passwordHash: z.string().optional(),
  })
  .refine((a) => Boolean(a.password) !== Boolean(a.passwordHash), {
    message: "provide exactly one of `password` or `passwordHash`",
  });

const fileSchema = z.array(accountSchema).max(100);

function out(line: string) {
  process.stdout.write(`${line}\n`);
}

/** Links a Minecraft account resolved through Mojang. Returns a short status for the report. */
async function linkMinecraft(userId: string, nickname: string): Promise<string> {
  const existing = await prisma.minecraftAccount.findUnique({ where: { userId } });
  if (existing) return `already linked to ${existing.nickname}`;
  const p = await resolvePlayer(nickname);
  if (!p.uuid) return `NOT linked: "${nickname}" not found on Mojang (or Mojang unreachable)`;
  const taken = await prisma.minecraftAccount.findUnique({ where: { uuid: p.uuid }, select: { userId: true } });
  if (taken) return `NOT linked: ${p.nickname} already belongs to another account`;
  await prisma.$transaction(async (tx) => {
    await tx.minecraftAccount.create({ data: { userId, uuid: p.uuid!, nickname: p.nickname } });
    await audit({ action: "minecraft.linked", targetType: "user", targetId: userId, meta: { uuid: p.uuid, nickname: p.nickname, source: "bootstrap" }, ip: null }, tx);
  });
  return `linked ${p.nickname} (${p.uuid})`;
}

async function main() {
  const file = path.resolve(process.argv[2] ?? process.env.BOOTSTRAP_FILE ?? "../bootstrap/accounts.json");

  await syncPermissionCatalog();
  const seeded = await seedDefaultRolesIfEmpty();
  out(seeded ? "Default hierarchy created." : "Roles already present: hierarchy left untouched.");

  if (!fs.existsSync(file)) {
    out(`No bootstrap file at ${file}: no accounts created.`);
    return;
  }
  if (process.platform !== "win32" && (fs.statSync(file).mode & 0o077) !== 0) {
    out(`WARNING: ${file} is readable by group/others. Run: chmod 600 ${file}`);
  }

  const accounts = fileSchema.parse(JSON.parse(fs.readFileSync(file, "utf8")));
  let created = 0;
  let skipped = 0;

  for (const a of accounts) {
    // Existing usernames (including soft-deleted ones) are never recreated or modified.
    const existing = await prisma.user.findUnique({ where: { username: a.username }, select: { id: true } });
    if (existing) {
      out(`  skip   ${a.username} (already exists)`);
      skipped++;
      continue;
    }
    const grade = await prisma.role.findFirst({ where: { name: a.grade, kind: "GRADE" } });
    if (!grade) throw new Error(`Grade "${a.grade}" for ${a.username} does not exist`);

    let passwordHash: string;
    if (a.passwordHash) {
      if (!isArgon2idHash(a.passwordHash)) throw new Error(`passwordHash for ${a.username} is not an Argon2id PHC string`);
      passwordHash = a.passwordHash;
    } else {
      const policy = passwordPolicyError(a.password!, a.username);
      if (policy) throw new Error(`Password for ${a.username} rejected: ${policy}`);
      passwordHash = await hashPassword(a.password!);
    }

    const userId = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { username: a.username, displayName: a.displayName, telegram: a.telegram ?? null, passwordHash, mustChangePassword: true, gradeId: grade.id },
      });
      await tx.roleHistory.create({ data: { subjectId: user.id, change: "ASSIGNED", toRoleId: grade.id, toRoleName: grade.name, reason: "bootstrap" } });
      await audit({ action: "account.bootstrap", targetType: "user", targetId: user.id, meta: { username: user.username, grade: grade.name }, ip: null }, tx);
      return user.id;
    });
    const mc = a.minecraft ? ` · ${await linkMinecraft(userId, a.minecraft)}` : "";
    out(`  create ${a.username} (${grade.name})${mc}`);
    created++;
  }

  out(`Done: ${created} created, ${skipped} skipped.`);
  if (created > 0) {
    out("Every new account must change its password at first login.");
    out(`Delete or securely store ${file} now: it is no longer needed.`);
  }
}

main()
  .catch((err: unknown) => {
    process.stderr.write(`Bootstrap failed: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
