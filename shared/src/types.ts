import type { PermissionKey } from "./permissions.js";

export type MemberStatus = "ACTIVE" | "SUSPENDED" | "REMOVED";
export type RoleKind = "GRADE" | "ASSIGNMENT";
export type NotificationKind = "ANNOUNCEMENT" | "GRADE" | "ACCOUNT" | "SECURITY" | "MINECRAFT" | "DATABASE";
export type GradeChange = "PROMOTION" | "DEMOTION" | "ASSIGNED" | "REMOVED" | "LATERAL";

export type ApiError = {
  error: string;
  message?: string;
  issues?: Array<{ path: string; message: string }>;
};

export type Paginated<T> = {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
};

export type RoleRef = {
  id: string;
  name: string;
  rank: number;
  color: string;
  kind: RoleKind;
};

export type MinecraftSummary = {
  uuid: string;
  nickname: string;
  online: boolean;
  lastSeenAt: string | null;
  linkedAt: string;
  playtimeSeconds: number | null;
};

export type SessionUser = {
  id: string;
  username: string;
  displayName: string;
  mustChangePassword: boolean;
  totpEnabled: boolean;
  grade: RoleRef | null;
  rank: number | null;
  minecraft: MinecraftSummary | null;
};

export type SessionInfo = {
  user: SessionUser;
  permissions: PermissionKey[];
  csrfToken: string;
  unreadNotifications: number;
};

export type LoginResponse = { stage: "ok"; mustChangePassword: boolean } | { stage: "mfa" };

export type MemberRow = {
  id: string;
  username: string;
  displayName: string;
  /** Telegram username without "@", links to https://t.me/<telegram>. */
  telegram: string | null;
  status: MemberStatus;
  grade: RoleRef | null;
  joinedAt: string;
  lastLoginAt: string | null;
  minecraft: MinecraftSummary | null;
  activeWarns: number;
};

export type WarnType = "INATTIVITA";

export type WarnItem = {
  id: string;
  type: WarnType;
  createdAt: string;
  issuedBy: { id: string; displayName: string } | null;
  revokedAt: string | null;
};

export type MemberProfile = MemberRow & {
  warns: WarnItem[];
  about: string | null;
  createdAt: string;
  totpEnabled: boolean;
  assignments: RoleRef[];
  directPermissions: PermissionKey[];
  effectivePermissions: PermissionKey[] | null;
  canManage: boolean;
};

export type RoleHistoryEntry = {
  id: string;
  change: GradeChange;
  fromRole: string | null;
  toRole: string | null;
  reason: string | null;
  createdAt: string;
  subject: { id: string; displayName: string } | null;
  actor: { id: string; displayName: string } | null;
};

export type AuditEntry = {
  id: string;
  action: string;
  success: boolean;
  targetType: string | null;
  targetId: string | null;
  meta: Record<string, unknown> | null;
  ip: string | null;
  createdAt: string;
  actor: { id: string; displayName: string; username: string } | null;
};

export type NotificationItem = {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
};

export type ServerStatusInfo = {
  online: boolean;
  playerCount: number;
  maxPlayers: number;
  motd: string | null;
  version: string | null;
  tps: number | null;
  lastHeartbeatAt: string | null;
};

export type LoginRecord = {
  id: string;
  success: boolean;
  reason: string | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  user: { id: string; displayName: string } | null;
};

export type DashboardData = {
  welcome: string;
  stats: {
    members: number;
    linked: number;
    openKills: number | null;
    freeMotives: number | null;
  };
  recentKills: KillRecordSummary[] | null;
  myWarns: number;
  extension: { tokens: number; lastUsedAt: string | null } | null;
};

export type HierarchyGrade = RoleRef & {
  description: string | null;
  members: Array<{
    id: string;
    displayName: string;
    username: string;
    status: MemberStatus;
    minecraft: { uuid: string; nickname: string; online: boolean } | null;
  }>;
};

export type RoleDetail = RoleRef & {
  description: string | null;
  permissions: PermissionKey[] | null;
  memberCount: number;
  editable: boolean;
};

export type ActiveSession = {
  id: string;
  current: boolean;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  ip: string | null;
  userAgent: string | null;
};

export type LinkStatus = {
  linked: MinecraftSummary | null;
  pending: { nickname: string; uuid: string; expiresAt: string } | null;
  onlineMode: boolean;
  /** True when a Paper plugin key is configured, so members can link themselves with an in-game code. */
  selfService: boolean;
};

export type StartLinkResponse = {
  code: string;
  nickname: string;
  uuid: string;
  expiresAt: string;
};

export type TotpSetupResponse = {
  secret: string;
  otpauthUrl: string;
  qrSvg: string;
};

export type SettingEntry = {
  key: string;
  label: string;
  value: unknown;
  updatedAt: string | null;
};

// --- database ---
export type MotiveSeverity = "LIEVE" | "AGGRAVANTE" | "GRAVE";
export type ActionKind = "ABBATTIMENTO" | "RAPIMENTO" | "ALTRO";
export type ActionStatus = "DA_VALUTARE" | "IN_ESECUZIONE" | "APPROVATA" | "ANNULLATA";

export type PersonRef = { id: string; displayName: string; minecraftUuid: string | null };

export type PlayerRef = { nickname: string; uuid: string | null };

export type MotiveUsage = { killId: string; code: string; status: ActionStatus };

export type MotiveItem = {
  id: string;
  number: number;
  code: string;
  target: PlayerRef;
  title: string;
  severity: MotiveSeverity;
  videoUrl: string;
  occurredAt: string;
  takenBy: PersonRef | null;
  createdAt: string;
  usedIn: MotiveUsage | null;
  canEdit: boolean;
};

export type SeverityCounts = { GRAVE: number; AGGRAVANTE: number; LIEVE: number };

/** Motivi page: one folder per player. `free` = motives not in an active request. */
export type MotivePlayerFolder = { target: PlayerRef; total: number; free: number; bySeverity: SeverityCounts; lastAt: string };

export type PlayerLookup = {
  nickname: string;
  uuid: string | null;
  verified: boolean;
  motives: { available: number; used: number; bySeverity: SeverityCounts };
};

export type KillStatusEntry = {
  id: string;
  from: ActionStatus | null;
  to: ActionStatus;
  note: string | null;
  actor: PersonRef | null;
  createdAt: string;
};

export type KillRecordSummary = {
  id: string;
  number: number;
  code: string;
  kind: ActionKind;
  status: ActionStatus;
  target: PlayerRef;
  motiveCount: number;
  bySeverity: SeverityCounts;
  participants: PersonRef[];
  createdBy: PersonRef | null;
  createdAt: string;
  updatedAt: string;
  /** Deadline while in esecuzione (past it the request shows as expired). */
  expiresAt: string | null;
};

/** The staff's decision message on the forum topic. */
export type KillDecision = { outcome: "APPROVATA" | "ANNULLATA"; author: string; role: string | null; text: string; postedAt: string | null; url: string | null };

export type KillRecordDetail = KillRecordSummary & {
  forumUrl: string | null;
  decision: KillDecision | null;
  /** Topic title and text in the forum's form layout, while the request is not on the forum yet. */
  forumPost: { title: string; text: string } | null;
  motives: MotiveItem[];
  history: KillStatusEntry[];
  executedAt: string | null;
  canEdit: boolean;
  canChangeStatus: boolean;
  allowedStatuses: ActionStatus[];
};

export type FolderItem = {
  id: string;
  name: string;
  parentId: string | null;
  folderCount: number;
  documentCount: number;
  updatedAt: string;
  canEdit: boolean;
};

export type DocumentSummary = {
  id: string;
  title: string;
  folderId: string | null;
  pinned: boolean;
  audienceRank: number | null;
  excerpt: string;
  updatedAt: string;
  author: PersonRef | null;
};

export type DocumentDetail = Omit<DocumentSummary, "excerpt"> & {
  body: string;
  createdAt: string;
  updatedBy: PersonRef | null;
  path: Array<{ id: string; name: string }>;
  canEdit: boolean;
};

export type FolderListing = {
  folder: { id: string; name: string; parentId: string | null; canEdit: boolean } | null;
  path: Array<{ id: string; name: string }>;
  folders: FolderItem[];
  documents: DocumentSummary[];
  search: string | null;
};

export type DatabaseOverview = {
  kills: { total: number; byStatus: Record<ActionStatus, number>; lastAt: string | null };
  motives: { total: number; available: number; lastAt: string | null };
  documents: { total: number; folders: number; lastAt: string | null };
};

export type IntegrationTokenItem = {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
};

export type ForumLookupResult =
  | { matched: false }
  | { matched: true; id: string; code: string; status: ActionStatus; target: string; link: string; expiresAt: string | null };

export type ForumLookupManyResult = {
  items: Array<{ url: string; id: string; code: string; status: ActionStatus; target: string; link: string; expiresAt: string | null }>;
};

/** A request prepared on HYBRIS and not yet on the forum, with the post ready to paste. */
export type ForumDraft = { id: string; code: string; target: string; kind: ActionKind; status: ActionStatus; title: string; text: string; link: string };

export type ForumLinkResult = { id: string; code: string; status: ActionStatus; link: string };

export type ForumDecisionResult = { matched: false } | { matched: true; code: string; changed: boolean; expiresAt: string | null };

/** `me`: the member's Minecraft nickname, to recognise topics they opened themselves. */
export type ForumDraftsResult = { me: string | null; items: ForumDraft[] };

/** The free motives on a player (not in an active request), for filling the forum's request form. */
export type PlayerMotivesResult = {
  player: PlayerRef;
  motives: Array<{ id: string; code: string; title: string; severity: MotiveSeverity; videoUrl: string; occurredAt: string; takenBy: string | null }>;
};

export type ForumSyncResult =
  | { matched: false }
  | { matched: true; code: string; changed: boolean; status: ActionStatus; reason?: "same_status" | "final_status" | "invalid_transition" };

export type ForumImportResult =
  | { created: true; id: string; code: string; status: ActionStatus; motives: number; participants: string[] }
  | { created: false; reason: "already_linked"; id: string; code: string; status: ActionStatus };
