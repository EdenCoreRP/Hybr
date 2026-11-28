import type { Request } from "express";
import type { ZodType } from "zod";
import { idSchema } from "@hybris/shared";
import { badRequest } from "./errors.js";

// req.ip honours the `trust proxy` setting, so X-Forwarded-For is only used when set by a trusted hop.
export function clientIp(req: Request): string | null {
  return req.ip ?? req.socket.remoteAddress ?? null;
}

export function userAgent(req: Request): string | null {
  const ua = req.get("user-agent");
  return ua ? ua.slice(0, 300) : null;
}

export function parseBody<T>(schema: ZodType<T>, req: Request): T {
  return schema.parse(req.body ?? {});
}

export function parseQuery<T>(schema: ZodType<T>, req: Request): T {
  return schema.parse(req.query);
}

export function idParam(req: Request, name = "id"): string {
  const raw = req.params[name];
  const parsed = idSchema.safeParse(raw);
  if (!parsed.success) throw badRequest("invalid_id");
  return parsed.data;
}

export function iso(d: Date | null | undefined): string | null {
  return d ? d.toISOString() : null;
}
