export const PERMISSIONS = {
  "dashboard.view": "Visualizzare la dashboard",
  "members.read": "Visualizzare i membri e la gerarchia",
  "members.update": "Modificare i profili dei membri",
  "grade.assign": "Modificare i gradi",
  "assignment.manage": "Gestire gli incarichi",
  "announcements.read": "Leggere le comunicazioni",
  "announcements.write": "Pubblicare comunicazioni",
  "announcements.manage": "Moderare, fissare ed eliminare qualsiasi comunicazione",
  "database.read": "Consultare il database (abbattimenti, motivi, documenti)",
  "kills.write": "Inviare richieste di abbattimento e modificare le proprie",
  "kills.manage": "Valutare abbattimenti: cambiare stato, modificare ed eliminare",
  "motives.write": "Registrare motivi e modificare i propri",
  "motives.manage": "Modificare ed eliminare qualsiasi motivo",
  "documents.write": "Creare documenti e cartelle e modificare i propri",
  "documents.manage": "Modificare ed eliminare qualsiasi documento o cartella",
  "audit.read": "Visualizzare il registro attività",
  "audit.ip": "Visualizzare gli indirizzi IP nei registri",
  "account.manage": "Gestire gli account (creazione, sospensione, reset)",
  "permission.manage": "Gestire ruoli e permessi",
  "minecraft.self_unlink": "Scollegare autonomamente il proprio account Minecraft",
  "admin.config": "Modificare le configurazioni",
} as const;

export type PermissionKey = keyof typeof PERMISSIONS;

export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as PermissionKey[];

export function isPermissionKey(value: string): value is PermissionKey {
  return Object.hasOwn(PERMISSIONS, value);
}

export type DefaultRole = {
  name: string;
  kind: "GRADE" | "ASSIGNMENT";
  rank: number;
  color: string;
  description: string;
  permissions: PermissionKey[];
};

// Lower rank = higher authority. Only applied when the roles table is empty.
export const DEFAULT_ROLES: DefaultRole[] = [
  {
    name: "Fondatore",
    kind: "GRADE",
    rank: 10,
    color: "#C1121F",
    description: "Vertice dell'organizzazione.",
    permissions: [...PERMISSION_KEYS],
  },
  {
    name: "Direzione",
    kind: "GRADE",
    rank: 20,
    color: "#8B0000",
    description: "Guida operativa e decisioni strategiche.",
    permissions: [
      "dashboard.view",
      "members.read",
      "members.update",
      "grade.assign",
      "assignment.manage",
      "announcements.read",
      "announcements.write",
      "announcements.manage",
      "database.read",
      "kills.write",
      "kills.manage",
      "motives.write",
      "motives.manage",
      "documents.write",
      "documents.manage",
      "audit.read",
      "account.manage",
      "minecraft.self_unlink",
      "admin.config",
    ],
  },
  {
    name: "Amministratore",
    kind: "GRADE",
    rank: 30,
    color: "#5C0000",
    description: "Gestione dei membri e degli account.",
    permissions: [
      "dashboard.view",
      "members.read",
      "members.update",
      "grade.assign",
      "assignment.manage",
      "announcements.read",
      "announcements.write",
      "database.read",
      "kills.write",
      "kills.manage",
      "motives.write",
      "motives.manage",
      "documents.write",
      "documents.manage",
      "audit.read",
      "account.manage",
    ],
  },
  {
    name: "Responsabile",
    kind: "GRADE",
    rank: 40,
    color: "#E5E5E5",
    description: "Coordinamento di un gruppo operativo.",
    permissions: ["dashboard.view", "members.read", "announcements.read", "announcements.write", "database.read", "motives.write", "kills.write", "documents.write"],
  },
  {
    name: "Membro",
    kind: "GRADE",
    rank: 50,
    color: "#7A7A7A",
    description: "Membro effettivo.",
    permissions: ["dashboard.view", "members.read", "announcements.read", "database.read", "motives.write", "kills.write"],
  },
];
