import { hash, verify, parseOptions, type Algorithm, type Options } from "@node-rs/argon2";
import { PASSWORD_MAX, PASSWORD_MIN } from "@hybris/shared";
import { randomToken } from "./crypto.js";

// OWASP Password Storage Cheat Sheet, Argon2id first option: m=19 MiB, t=2, p=1.
const ARGON2ID = 2 as Algorithm;
export const ARGON_OPTIONS: Options = {
  algorithm: ARGON2ID,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON_OPTIONS);
}

export async function verifyPassword(stored: string, password: string): Promise<boolean> {
  try {
    return await verify(stored, password);
  } catch {
    return false;
  }
}

export function needsRehash(stored: string): boolean {
  try {
    const p = parseOptions(stored);
    return (
      p.algorithm !== ARGON2ID ||
      p.memoryCost < (ARGON_OPTIONS.memoryCost ?? 0) ||
      p.timeCost < (ARGON_OPTIONS.timeCost ?? 0)
    );
  } catch {
    return true;
  }
}

export function isArgon2idHash(value: string): boolean {
  return /^\$argon2id\$v=19\$m=\d+,t=\d+,p=\d+\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/.test(value);
}

let dummyHash: Promise<string> | null = null;

// Verifying against a throwaway hash when the username does not exist keeps response time
// independent of whether the account exists.
export async function burnVerify(password: string): Promise<void> {
  dummyHash ??= hashPassword(randomToken(24));
  await verifyPassword(await dummyHash, password);
}

const COMMON = new Set([
  "password1234",
  "passwordpassword",
  "123456789012",
  "qwertyuiopas",
  "iloveyou1234",
  "minecraft123",
  "minecraft1234",
  "hybrishybris",
  "admin1234567",
  "changemenow!",
]);

export function passwordPolicyError(password: string, username: string): string | null {
  if (password.length < PASSWORD_MIN) return `La password deve contenere almeno ${PASSWORD_MIN} caratteri.`;
  if (password.length > PASSWORD_MAX) return `La password non può superare ${PASSWORD_MAX} caratteri.`;
  const lower = password.toLowerCase();
  if (username.length >= 3 && lower.includes(username.toLowerCase()))
    return "La password non può contenere lo username.";
  if (new Set(password).size < 6) return "La password è troppo ripetitiva.";
  if (COMMON.has(lower)) return "La password è troppo comune.";
  return null;
}

export function generateTemporaryPassword(): string {
  // 18 base64url chars ≈ 108 bits; always passes the policy.
  return randomToken(14).slice(0, 18);
}
