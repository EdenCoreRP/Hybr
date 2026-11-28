import type { PermissionKey } from "@hybris/shared";

export type AuthContext = {
  userId: string;
  sessionId: string;
  publicSessionId: string;
  csrfToken: string;
  mustChangePassword: boolean;
};

export type Actor = {
  id: string;
  rank: number;
  permissions: Set<PermissionKey>;
};

declare module "express-serve-static-core" {
  interface Request {
    auth?: AuthContext;
    actorPromise?: Promise<Actor>;
    rawBody?: Buffer;
    pluginKeyId?: string;
  }
}
