import AppError from "../lib/AppError.js";
import { logger } from "../lib/logger.js";

// Registered last. Turns every error into { error: { code, message, fields? } }
// and never leaks stack traces or database messages to the client.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return;
  if (err instanceof AppError) {
    const body = { code: err.code, message: err.message };
    if (err.fields) body.fields = err.fields;
    return res.status(err.status).json({ error: body });
  }
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ error: { code: "INVALID_JSON", message: "The request body is not valid JSON." } });
  }
  if (err?.name === "CastError") {
    return res.status(400).json({ error: { code: "INVALID_ID", message: "The id in the request is not valid." } });
  }
  if (err?.message === "Not allowed by CORS") {
    return res.status(403).json({ error: { code: "CORS", message: "Origin not allowed." } });
  }
  logger.error("Unhandled error", { path: req.path, err: err?.stack || String(err) });
  res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Something went wrong on our side. Please try again." } });
}

export function notFound(req, res, next) {
  next(new AppError(404, "NOT_FOUND", "There is no such API endpoint."));
}
