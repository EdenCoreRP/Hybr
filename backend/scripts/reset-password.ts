// Resets an account from the terminal, like "Reimposta password" on a member's page (needed for the
// top grade, whom nobody above can reset):
//   npm run reset-password -w @hybris/backend -- <username>
// New temporary password (to change at first login), account unlocked, open sessions closed, audit
// entry. The password is written to bootstrap/reset-<username>.local.txt (git-ignored), never printed.
import { mkdirSync, writeFileSync } from "node:fs";
import { prisma } from "../src/lib/db.js";
import { generateTemporaryPassword, hashPassword } from "../src/lib/password.js";
import { audit } from "../src/modules/audit/service.js";
import { revokeAllUserSessions } from "../src/modules/auth/session.js";

async function main() {
  const username = (process.argv[2] ?? "").trim().toLowerCase();
  if (!username) throw new Error("Usage: npm run reset-password -w @hybris/backend -- <username>");
  const user = await prisma.user.findUnique({ where: { username }, select: { id: true, displayName: true, deletedAt: true } });
  if (!user || user.deletedAt) throw new Error(`No account "${username}"`);

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { passwordHash, mustChangePassword: true, failedLoginCount: 0, lockedUntil: null } });
    await revokeAllUserSessions(user.id, "password_reset", undefined, tx);
    await audit({ action: "account.password_reset", targetType: "user", targetId: user.id, meta: { member: user.displayName, source: "cli" }, ip: null }, tx);
  });

  const dir = new URL("../../bootstrap/", import.meta.url);
  mkdirSync(dir, { recursive: true });
  const file = new URL(`reset-${username}.local.txt`, dir);
  writeFileSync(file, `Username: ${username}\nPassword temporanea: ${temporaryPassword}\n\nAl primo accesso il sito chiede di sceglierne una nuova. Poi elimina questo file.\n`, { mode: 0o600 });
  process.stdout.write(`Password of ${username} reset. Temporary password written to bootstrap/reset-${username}.local.txt\n`);
}

main()
  .catch((err: unknown) => {
    process.stderr.write(`Reset failed: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
