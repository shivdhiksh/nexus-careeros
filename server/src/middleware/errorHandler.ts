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

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppHttpError) {
    res.status(err.statusCode).json({
      error: err.code,
      message: err.message,
    });
    return;
  }

  // Never leak stack traces or internal secrets to the client
  const message =
    err instanceof Error && process.env.NODE_ENV !== 'production'
      ? err.message
      : 'An unexpected internal server error occurred.';

  res.status(500).json({
    error: 'INTERNAL_SERVER_ERROR',
    message,
  });
}
