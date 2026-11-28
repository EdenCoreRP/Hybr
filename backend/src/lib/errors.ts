import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { Prisma } from "./db.js";
import { logger } from "./logger.js";

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message?: string,
    public readonly headers?: Record<string, string>,
  ) {
    super(message ?? code);
  }
}

export const badRequest = (code: string, message?: string) => new HttpError(400, code, message);
export const unauthorized = (code = "unauthorized", message?: string) => new HttpError(401, code, message);
export const forbidden = (code = "forbidden", message?: string) => new HttpError(403, code, message);
export const notFound = (code = "not_found", message?: string) => new HttpError(404, code, message);
export const conflict = (code: string, message?: string) => new HttpError(409, code, message);
export const tooMany = (retryAfterSeconds: number, code = "rate_limited") =>
  new HttpError(429, code, "Troppe richieste, riprova più tardi.", { "Retry-After": String(retryAfterSeconds) });

type BodyParserError = Error & { type?: string; status?: number };

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof HttpError) {
    if (err.headers) res.set(err.headers);
    res.status(err.status).json({ error: err.code, message: err.message !== err.code ? err.message : undefined });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({
      error: "validation_error",
      issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
    return;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      res.status(409).json({ error: "conflict" });
      return;
    }
    if (err.code === "P2025") {
      res.status(404).json({ error: "not_found" });
      return;
    }
  }
  const bp = err as BodyParserError;
  if (bp.type === "entity.parse.failed") {
    res.status(400).json({ error: "invalid_json" });
    return;
  }
  if (bp.type === "entity.too.large") {
    res.status(413).json({ error: "payload_too_large" });
    return;
  }
  logger.error({ err, method: req.method, path: req.path, requestId: res.locals.requestId }, "unhandled_error");
  res.status(500).json({ error: "internal_error" });
};

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: "not_found" });
};
