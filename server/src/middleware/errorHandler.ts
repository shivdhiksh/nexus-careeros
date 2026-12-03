import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export class AppHttpError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function redactSensitiveText(input: string): string {
  return input
    .replace(/AIza[0-9A-Za-z\-_]{10,}/g, '[REDACTED_GOOGLE_KEY]')
    .replace(/nvapi-[0-9A-Za-z\-_]{10,}/g, '[REDACTED_NVIDIA_KEY]')
    .replace(/gh[pousr]_[0-9A-Za-z_]{10,}/g, '[REDACTED_GITHUB_TOKEN]')
    .replace(/Bearer\s+[0-9A-Za-z\-_.]{10,}/gi, 'Bearer [REDACTED_TOKEN]')
    .slice(0, 320);
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const requestId = randomUUID().slice(0, 8);

  if (err instanceof AppHttpError) {
    console.error(
      `[NEXUS-ERR] reqId=${requestId} method=${req.method} path=${req.path} status=${String(err.statusCode)} code=${err.code} msg=${redactSensitiveText(err.message)}`,
    );
    res.status(err.statusCode).json({
      error: err.code,
      message: redactSensitiveText(err.message),
      requestId,
    });
    return;
  }

  const rawMsg = err instanceof Error ? err.message : 'Unknown internal error';
  console.error(
    `[NEXUS-ERR] reqId=${requestId} method=${req.method} path=${req.path} status=500 code=INTERNAL_SERVER_ERROR msg=${redactSensitiveText(rawMsg)}`,
  );

  // Never leak stack traces or internal secrets to the client
  const message =
    err instanceof Error && process.env.NODE_ENV !== 'production'
      ? redactSensitiveText(err.message)
      : 'An unexpected internal server error occurred.';

  res.status(500).json({
    error: 'INTERNAL_SERVER_ERROR',
    message,
    requestId,
  });
}
