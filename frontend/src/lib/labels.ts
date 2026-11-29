import type { ActionKind, ActionStatus, GradeChange, MemberStatus, MotiveSeverity, NotificationKind } from "@hybris/shared";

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
