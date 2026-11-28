import type { ActionKind, ActionStatus, AnnouncementKind, AuditEntry, GradeChange, MemberStatus, MotiveSeverity, NotificationKind } from "@hybris/shared";

export const SEVERITY_LABEL: Record<MotiveSeverity, string> = { GRAVE: "Grave", AGGRAVANTE: "Aggravante", LIEVE: "Lieve" };
export const SEVERITY_COLOR: Record<MotiveSeverity, string> = { GRAVE: "#E5383B", AGGRAVANTE: "#B5171F", LIEVE: "#8A8A8A" };
export const SEVERITIES: MotiveSeverity[] = ["GRAVE", "AGGRAVANTE", "LIEVE"];

export const STATUS_FLOW: ActionStatus[] = ["DA_VALUTARE", "IN_ESECUZIONE", "APPROVATA"];
export const ACTION_STATUS_LABEL: Record<ActionStatus, string> = {
  DA_VALUTARE: "Da valutare",
  IN_ESECUZIONE: "In esecuzione",
  APPROVATA: "Approvata",
  ANNULLATA: "Annullata",
};
export const ACTION_STATUS_COLOR: Record<ActionStatus, string> = {
  DA_VALUTARE: "#A3A3A3",
  IN_ESECUZIONE: "#E0A030",
  APPROVATA: "#E5383B",
  ANNULLATA: "#525252",
};
export const ACTION_KIND_LABEL: Record<ActionKind, string> = { ABBATTIMENTO: "Abbattimento", RAPIMENTO: "Rapimento", ALTRO: "Altro" };

export const STATUS_LABEL: Record<MemberStatus, string> = {
  ACTIVE: "Attivo",
  SUSPENDED: "Sospeso",
  REMOVED: "Rimosso",
};

export const KIND_LABEL: Record<AnnouncementKind, string> = {
  OFFICIAL: "Ufficiale",
  ALERT: "Avviso",
  NEWS: "Annuncio",
};

export const CHANGE_LABEL: Record<GradeChange, string> = {
  PROMOTION: "Promozione",
  DEMOTION: "Retrocessione",
  ASSIGNED: "Assegnazione",
  REMOVED: "Rimozione",
  LATERAL: "Trasferimento",
};

export const NOTIFICATION_LABEL: Record<NotificationKind, string> = {
  ANNOUNCEMENT: "Comunicazione",
  GRADE: "Grado",
  ACCOUNT: "Account",
  SECURITY: "Sicurezza",
  MINECRAFT: "Minecraft",
  DATABASE: "Database",
};

export const ACTION_LABEL: Record<string, string> = {
  "auth.login": "Accesso",
  "auth.login_failed": "Accesso fallito",
  "auth.mfa_failed": "Codice 2FA errato",
  "auth.logout": "Uscita",
  "auth.password_changed": "Password modificata",
  "auth.totp_enabled": "2FA attivata",
  "auth.totp_disabled": "2FA disattivata",
  "auth.session_revoked": "Sessione revocata",
  "account.bootstrap": "Account iniziale creato",
  "account.created": "Account creato",
  "account.status_changed": "Stato account modificato",
  "account.password_reset": "Password reimpostata",
  "account.sessions_revoked": "Sessioni revocate",
  "member.updated": "Profilo membro modificato",
  "member.grade_changed": "Grado modificato",
  "member.assignment_added": "Incarico assegnato",
  "member.assignment_removed": "Incarico rimosso",
  "member.permissions_changed": "Permessi modificati",
  "profile.updated": "Profilo aggiornato",
  "minecraft.link_started": "Collegamento Minecraft avviato",
  "minecraft.linked": "Account Minecraft collegato",
  "minecraft.link_failed": "Collegamento Minecraft rifiutato",
  "minecraft.unlinked": "Account Minecraft scollegato",
  "minecraft.nickname_changed": "Nickname cambiato",
  "role.created": "Ruolo creato",
  "role.updated": "Ruolo modificato",
  "role.deleted": "Ruolo eliminato",
  "announcement.created": "Comunicazione pubblicata",
  "announcement.updated": "Comunicazione modificata",
  "announcement.deleted": "Comunicazione eliminata",
  "announcement.pinned": "Comunicazione fissata",
  "settings.updated": "Configurazione modificata",
  "plugin.auth_failed": "Richiesta plugin rifiutata",
  "motive.created": "Motivo registrato",
  "motive.updated": "Motivo modificato",
  "motive.deleted": "Motivo eliminato",
  "kill.created": "Richiesta inviata",
  "kill.updated": "Richiesta modificata",
  "kill.status_changed": "Stato richiesta aggiornato",
  "kill.deleted": "Richiesta eliminata",
  "folder.created": "Cartella creata",
  "folder.updated": "Cartella modificata",
  "folder.deleted": "Cartella eliminata",
  "document.created": "Documento creato",
  "document.updated": "Documento modificato",
  "document.deleted": "Documento eliminato",
};

export function actionLabel(action: string): string {
  return ACTION_LABEL[action] ?? action;
}

const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

/** One-line human summary of an audit event, built only from non-sensitive metadata. */
export function describeEvent(e: AuditEntry): string {
  const m = e.meta ?? {};
  switch (e.action) {
    case "member.grade_changed":
      return `${str(m.member)}: ${str(m.from) || "nessun grado"} → ${str(m.to) || "nessun grado"}${m.reason ? ` · ${str(m.reason)}` : ""}`;
    case "account.created":
    case "account.bootstrap":
      return `${str(m.displayName || m.username)}${m.grade ? ` · ${str(m.grade)}` : ""}`;
    case "account.status_changed":
      return `${str(m.member)}: ${STATUS_LABEL[str(m.from) as MemberStatus] ?? str(m.from)} → ${STATUS_LABEL[str(m.to) as MemberStatus] ?? str(m.to)}`;
    case "minecraft.linked":
    case "minecraft.link_started":
      return str(m.nickname);
    case "minecraft.unlinked":
      return `${str(m.nickname)}${m.reason ? ` · ${str(m.reason)}` : ""}`;
    case "minecraft.nickname_changed":
      return `${str(m.from)} → ${str(m.to)}`;
    case "minecraft.link_failed":
      return `${str(m.nickname)} · ${str(m.reason)}`;
    case "announcement.created":
    case "announcement.updated":
    case "announcement.deleted":
      return str(m.title);
    case "member.assignment_added":
    case "member.assignment_removed":
      return `${str(m.member)} · ${str(m.role)}`;
    case "member.permissions_changed": {
      const added = Array.isArray(m.added) ? (m.added as string[]) : [];
      const removed = Array.isArray(m.removed) ? (m.removed as string[]) : [];
      return `${str(m.member)} · +${added.length} / −${removed.length}`;
    }
    case "role.created":
    case "role.updated":
    case "role.deleted":
      return str(m.name);
    case "settings.updated":
      return str(m.key);
    case "motive.created":
    case "motive.updated":
    case "motive.deleted":
      return [str(m.code), str(m.target), m.severity ? SEVERITY_LABEL[str(m.severity) as MotiveSeverity] : "", str(m.title)].filter(Boolean).join(" · ");
    case "kill.created":
    case "kill.updated":
    case "kill.deleted":
      return [str(m.code), str(m.target)].filter(Boolean).join(" · ");
    case "kill.status_changed":
      return `${str(m.code)} · ${str(m.target)}: ${ACTION_STATUS_LABEL[str(m.from) as ActionStatus] ?? str(m.from)} → ${ACTION_STATUS_LABEL[str(m.to) as ActionStatus] ?? str(m.to)}`;
    case "folder.created":
    case "folder.updated":
    case "folder.deleted":
      return str(m.name);
    case "document.created":
    case "document.updated":
    case "document.deleted":
      return str(m.title);
    case "auth.login_failed":
      if (m.reason === "unknown_user") return `utente inesistente: ${str(m.username)}`;
      if (m.reason === "bad_password") return `password errata${typeof m.failures === "number" ? ` · tentativo ${m.failures}` : ""}`;
      if (m.reason === "account_not_active") return `account ${STATUS_LABEL[str(m.status) as MemberStatus]?.toLowerCase() ?? "non attivo"}`;
      return str(m.reason);
    case "account.password_reset":
    case "account.sessions_revoked":
    case "member.updated":
      return str(m.member);
    case "plugin.auth_failed":
      return `${str(m.reason)}${m.keyId ? ` · ${str(m.keyId)}` : ""}`;
    default:
      return "";
  }
}
