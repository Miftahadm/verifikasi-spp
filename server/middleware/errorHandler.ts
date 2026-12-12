import type { NextFunction, Request, Response } from 'express';
import { reportCriticalError } from '../services/monitoring.ts';

export interface HttpError extends Error {
  statusCode?: number;
}

export function errorHandler(
  err: HttpError,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const statusCode = typeof err.statusCode === 'number' && err.statusCode >= 400 ? err.statusCode : 500;

  if (statusCode >= 500) {
    void reportCriticalError(err, `${req.method} ${req.path}`);
  }

  res.status(statusCode).json({
    error: statusCode >= 500 ? 'Terjadi kesalahan internal pada server.' : err.message,
  });
}
