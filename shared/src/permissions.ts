export const PERMISSIONS = {
  "dashboard.view": "Visualizzare la dashboard",
  "members.read": "Visualizzare l'elenco dei membri",
  "hierarchy.read": "Visualizzare la gerarchia",
  "members.update": "Modificare i profili dei membri",
  "grade.assign": "Modificare i gradi",
  "assignment.manage": "Gestire gli incarichi",
  "warns.manage": "Assegnare e togliere warn",
  "database.read": "Vedere abbattimenti, motivi e documenti",
  "kills.write": "Inviare richieste di abbattimento (anche dall'estensione)",
  "kills.manage": "Valutare abbattimenti: cambiare stato, modificare ed eliminare",
  "motives.write": "Registrare motivi e modificare i propri",
  "motives.manage": "Modificare ed eliminare qualsiasi motivo",
  "documents.write": "Creare documenti e cartelle e modificare i propri",
  "documents.manage": "Modificare ed eliminare qualsiasi documento o cartella",
  "audit.read": "Visualizzare lo storico delle operazioni dei membri",
  "audit.ip": "Visualizzare gli indirizzi IP nei registri",
  "account.manage": "Gestire gli account (creazione, rimozione, reset)",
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

const DATABASE: PermissionKey[] = ["database.read", "kills.write", "motives.write", "documents.write"];

// Lower rank = higher authority. Only applied when the roles table is empty.
// Membro sees members and its own profile only: no database, no hierarchy.
export const DEFAULT_ROLES: DefaultRole[] = [
  {
    name: "Boss",
    kind: "GRADE",
    rank: 10,
    color: "#C1121F",
    description: "Vertice dell'organizzazione.",
    permissions: [...PERMISSION_KEYS],
  },
  {
    name: "Vice Boss",
    kind: "GRADE",
    rank: 20,
    color: "#8B0000",
    description: "Braccio destro del Boss.",
    permissions: [
      "dashboard.view",
      "members.read",
      "hierarchy.read",
      "members.update",
      "grade.assign",
      "assignment.manage",
      "warns.manage",
      ...DATABASE,
      "kills.manage",
      "motives.manage",
      "documents.manage",
      "audit.read",
      "account.manage",
    ],
  },
  {
    name: "Gestione",
    kind: "GRADE",
    rank: 30,
    color: "#E31C1C",
    description: "Gestione operativa.",
    permissions: ["dashboard.view", "members.read", "hierarchy.read", "warns.manage", ...DATABASE],
  },
  {
    name: "Membro",
    kind: "GRADE",
    rank: 50,
    color: "#7A7A7A",
    description: "Membro effettivo.",
    permissions: ["dashboard.view", "members.read"],
  },
];
