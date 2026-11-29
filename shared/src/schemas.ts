import { z } from "zod";
import {
  LINK_CODE_RE,
  NICKNAME_RE,
  PAGE_SIZE_DEFAULT,
  PAGE_SIZE_MAX,
  PASSWORD_MAX,
  PASSWORD_MIN,
  TELEGRAM_RE,
  USERNAME_RE,
  UUID_RE,
} from "./constants.js";
import { PERMISSION_KEYS } from "./permissions.js";

const trimmed = (min: number, max: number) => z.string().trim().min(min).max(max);

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(USERNAME_RE, "Username non valido (3-32 caratteri: a-z, 0-9, _ . -)");

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN, `Almeno ${PASSWORD_MIN} caratteri`)
  .max(PASSWORD_MAX, `Al massimo ${PASSWORD_MAX} caratteri`);

export const displayNameSchema = trimmed(2, 48);
export const nicknameSchema = z.string().trim().regex(NICKNAME_RE, "Nickname Minecraft non valido");
/** Accepts "@name", "name" or a t.me link; stores the bare name. Empty clears it. */
export const telegramSchema = z
  .string()
  .trim()
  .max(64)
  .transform((v) => v.replace(/^(https?:\/\/)?(www\.)?(t\.me|telegram\.me)\//i, "").replace(/^@/, ""))
  .refine((v) => v === "" || TELEGRAM_RE.test(v), "Username Telegram non valido (5-32 caratteri: lettere, numeri, _)")
  .transform((v) => (v === "" ? null : v))
  .nullable();
export const uuidSchema = z.string().trim().toLowerCase().regex(UUID_RE, "UUID non valido");
export const totpCodeSchema = z.string().trim().regex(/^\d{6}$/, "Codice a 6 cifre");
export const idSchema = z.string().trim().min(1).max(64).regex(/^[a-z0-9]+$/i);
export const permissionKeySchema = z.enum(PERMISSION_KEYS as [string, ...string[]]);
export const colorSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Colore esadecimale #RRGGBB");

// --- auth ---
export const loginSchema = z.object({
  username: z.string().trim().toLowerCase().min(1).max(64),
  password: z.string().min(1).max(PASSWORD_MAX),
});

export const totpLoginSchema = z.object({ code: totpCodeSchema });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(PASSWORD_MAX),
    newPassword: passwordSchema,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: "La nuova password deve essere diversa da quella attuale",
    path: ["newPassword"],
  });

export const totpSetupSchema = z.object({ password: z.string().min(1).max(PASSWORD_MAX) });
export const totpEnableSchema = z.object({ code: totpCodeSchema });
export const totpDisableSchema = z.object({ password: z.string().min(1).max(PASSWORD_MAX), code: totpCodeSchema });

// --- profile ---
export const updateOwnProfileSchema = z.object({
  displayName: displayNameSchema.optional(),
  about: z.string().trim().max(500).nullable().optional(),
  telegram: telegramSchema.optional(),
});

export const startLinkSchema = z.object({ nickname: nicknameSchema });

// --- pagination ---
export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(PAGE_SIZE_MAX).default(PAGE_SIZE_DEFAULT),
});

// --- members ---
export const memberStatusSchema = z.enum(["ACTIVE", "SUSPENDED", "REMOVED"]);

export const memberListQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().max(64).optional(),
  gradeId: idSchema.optional(),
  status: memberStatusSchema.optional(),
  online: z.enum(["1", "0"]).optional(),
  sort: z.enum(["rank", "name", "joinedAt", "lastLoginAt", "lastSeenAt"]).default("rank"),
  order: z.enum(["asc", "desc"]).default("asc"),
});

export const createMemberSchema = z.object({
  username: usernameSchema,
  displayName: displayNameSchema,
  gradeId: idSchema,
  telegram: telegramSchema.optional(),
  /** Optional Minecraft account to link right away (resolved through Mojang). */
  nickname: nicknameSchema.optional(),
});

export const updateMemberSchema = z.object({
  displayName: displayNameSchema.optional(),
  about: z.string().trim().max(500).nullable().optional(),
  telegram: telegramSchema.optional(),
  joinedAt: z.coerce.date().optional(),
});

export const setGradeSchema = z.object({
  gradeId: idSchema.nullable(),
  reason: z.string().trim().max(300).optional(),
});

// No suspensions: a member is either active or removed. Inactivity is handled with warns.
export const setStatusSchema = z.object({
  status: z.enum(["ACTIVE", "REMOVED"]),
  reason: z.string().trim().max(300).optional(),
});

export const warnTypeSchema = z.enum(["INATTIVITA"]);
export const addWarnSchema = z.object({ type: warnTypeSchema.default("INATTIVITA") });

export const addAssignmentSchema = z.object({ roleId: idSchema });

export const setDirectPermissionsSchema = z.object({
  permissions: z.array(permissionKeySchema).max(64),
});

// --- roles ---
export const roleKindSchema = z.enum(["GRADE", "ASSIGNMENT"]);

export const createRoleSchema = z.object({
  name: trimmed(2, 40),
  kind: roleKindSchema,
  rank: z.number().int().min(1).max(10000),
  color: colorSchema,
  description: z.string().trim().max(300).optional(),
  permissions: z.array(permissionKeySchema).max(64).default([]),
});

export const updateRoleSchema = z.object({
  name: trimmed(2, 40).optional(),
  rank: z.number().int().min(1).max(10000).optional(),
  color: colorSchema.optional(),
  description: z.string().trim().max(300).nullable().optional(),
  permissions: z.array(permissionKeySchema).max(64).optional(),
});

// --- audit ---
export const auditListQuerySchema = pageQuerySchema.extend({
  action: z.string().trim().max(64).optional(),
  actorId: idSchema.optional(),
  targetId: z.string().trim().max(64).optional(),
  success: z.enum(["1", "0"]).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

// --- settings ---
export const SETTINGS = {
  "org.motto": {
    label: "Motto mostrato nella schermata di accesso",
    schema: z.string().trim().max(120),
    default: "Ciò che è nostro non si chiede. Si prende.",
  },
  "dashboard.welcome": {
    label: "Messaggio di benvenuto della dashboard",
    schema: z.string().trim().max(200),
    default: "Bentornato.",
  },
  "kills.executionDays": {
    label: "Giorni di validità di una richiesta in esecuzione (poi risulta scaduta)",
    schema: z.coerce.number().int().min(1).max(60),
    default: 7,
  },
} as const;

export type SettingKey = keyof typeof SETTINGS;
export const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[];

export const updateSettingSchema = z.object({ value: z.unknown() });

// --- plugin (Paper -> backend) ---
export const pluginLinkConsumeSchema = z.object({
  code: z.string().trim().toUpperCase().regex(LINK_CODE_RE),
  uuid: uuidSchema,
  nickname: nicknameSchema,
});

export const pluginPresenceSchema = z.object({
  event: z.enum(["join", "quit"]),
  uuid: uuidSchema,
  nickname: nicknameSchema,
});

export const pluginHeartbeatSchema = z.object({
  server: z.object({
    motd: z.string().max(256).optional(),
    version: z.string().max(64).optional(),
    maxPlayers: z.number().int().min(0).max(100000),
    tps: z.number().min(0).max(1000).optional(),
  }),
  players: z
    .array(
      z.object({
        uuid: uuidSchema,
        nickname: nicknameSchema,
        playtimeTicks: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
      }),
    )
    .max(5000),
});

// --- database: shared ---
export const motiveSeveritySchema = z.enum(["LIEVE", "AGGRAVANTE", "GRAVE"]);
export const actionKindSchema = z.enum(["ABBATTIMENTO", "RAPIMENTO", "ALTRO"]);
export const actionStatusSchema = z.enum(["DA_VALUTARE", "IN_ESECUZIONE", "APPROVATA", "ANNULLATA"]);

/** Evidence and forum links: absolute http(s) URLs only (no javascript:, data:, relative paths). */
export const httpUrlSchema = z
  .string()
  .trim()
  .max(500)
  .regex(/^https?:\/\/[a-z0-9.-]+\.[a-z]{2,}(?::\d{1,5})?(?:[/?#][^\s<>"'`]*)?$/i, "Inserisci un link valido (https://…)");

// --- database: motivi ---
export const motiveInputSchema = z.object({
  targetNickname: nicknameSchema,
  title: trimmed(3, 120),
  severity: motiveSeveritySchema,
  videoUrl: httpUrlSchema,
  takenById: idSchema.nullable().optional(),
  occurredAt: z.coerce.date(),
});

export const motiveUpdateSchema = motiveInputSchema.partial();

export const motiveListQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().max(64).optional(),
  target: nicknameSchema.optional(),
  severity: motiveSeveritySchema.optional(),
  usage: z.enum(["available", "used"]).optional(),
  takenById: idSchema.optional(),
});

// --- database: abbattimenti ---
export const killRecordInputSchema = z.object({
  kind: actionKindSchema.default("ABBATTIMENTO"),
  targetNickname: nicknameSchema,
  motiveIds: z.array(idSchema).min(1, "Allega almeno un motivo").max(30),
  participantIds: z.array(idSchema).max(15).default([]),
  forumUrl: httpUrlSchema.nullable().optional(),
  /** Deadline of a request in esecuzione; set automatically, editable by managers. */
  expiresAt: z.coerce.date().nullable().optional(),
});

export const killStatusChangeSchema = z.object({
  status: actionStatusSchema,
  forumUrl: httpUrlSchema.nullable().optional(),
});

export const killRecordListQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().max(64).optional(),
  status: actionStatusSchema.optional(),
  kind: actionKindSchema.optional(),
  memberId: idSchema.optional(),
});

// --- database: documenti ---
export const folderInputSchema = z.object({
  name: trimmed(1, 60).refine((v) => !v.includes("/") && !v.includes("\\"), "Il nome non può contenere / o \\"),
  parentId: idSchema.nullable().optional(),
});

export const documentInputSchema = z.object({
  folderId: idSchema.nullable().optional(),
  title: trimmed(2, 140),
  body: trimmed(1, 50000),
  audienceRank: z.number().int().min(1).max(10000).nullable().default(null),
  pinned: z.boolean().default(false),
});

export const documentUpdateSchema = z.object({
  folderId: idSchema.nullable().optional(),
  title: trimmed(2, 140).optional(),
  body: trimmed(1, 50000).optional(),
  audienceRank: z.number().int().min(1).max(10000).nullable().optional(),
  pinned: z.boolean().optional(),
});

export const folderListQuerySchema = z.object({
  folderId: idSchema.optional(),
  q: z.string().trim().max(64).optional(),
});

// --- integrations (forum extension) ---
export const INTEGRATION_SCOPES = ["forum.sync"] as const;
export type IntegrationScope = (typeof INTEGRATION_SCOPES)[number];

export const createTokenSchema = z.object({
  name: trimmed(2, 40),
  expiresInDays: z.number().int().min(1).max(365).nullable().default(90),
});

export const forumSyncSchema = z.object({
  url: httpUrlSchema,
  status: actionStatusSchema,
  title: z.string().trim().max(200).optional(),
});

export const forumLookupQuerySchema = z.object({ url: httpUrlSchema });

/**
 * What the extension read on a forum topic, after the member confirmed it. `candidates` are
 * nickname-like words found on the page: the backend keeps those matching HYBRIS members.
 */
export const forumImportSchema = z.object({
  url: httpUrlSchema,
  status: actionStatusSchema.default("DA_VALUTARE"),
  kind: actionKindSchema.default("ABBATTIMENTO"),
  title: z.string().trim().max(200).optional(),
  targetNickname: nicknameSchema,
  motives: z
    .array(z.object({ title: trimmed(3, 120), severity: motiveSeveritySchema, videoUrl: httpUrlSchema }))
    .min(1, "Serve almeno un motivo con la sua prova video")
    .max(30),
  candidates: z.array(z.string().regex(NICKNAME_RE)).max(300).default([]),
});

/** Topic links visible on a forum list page: which of them are already HYBRIS requests. */
export const forumLookupManySchema = z.object({ urls: z.array(httpUrlSchema).min(1).max(100) });

/** Links a request prepared on HYBRIS to the forum topic the member just published. */
export const forumLinkSchema = z.object({ url: httpUrlSchema, id: idSchema });

/**
 * The staff's reply on a request topic ("l'abbattimento è stato approvato… fino al 04/12/2026"),
 * as read by the extension. `deadline` is the date in the message, as YYYY-MM-DD.
 */
export const forumDecisionSchema = z.object({
  url: httpUrlSchema,
  outcome: z.enum(["APPROVATA", "ANNULLATA"]),
  author: z.string().trim().min(1).max(64),
  role: z.string().trim().max(64).nullable().optional(),
  text: z.string().trim().min(1).max(4000),
  postedAt: z.coerce.date().nullable().optional(),
  postUrl: httpUrlSchema.nullable().optional(),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});
