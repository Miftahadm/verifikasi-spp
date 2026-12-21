import type { NextFunction, Request, Response } from 'express';
import { reportCriticalError } from '../services/monitoring.ts';

export interface HttpError extends Error {
  statusCode?: number;
  status?: number;
  type?: string;
}

export function errorHandler(
  err: HttpError,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const rawStatus = typeof err.statusCode === 'number' ? err.statusCode : err.status;
  const statusCode = typeof rawStatus === 'number' && rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;

  if (statusCode >= 500) {
    void reportCriticalError(err, `${req.method} ${req.path}`);
  }

  let message = 'Terjadi kesalahan internal pada server.';
  if (err.type === 'entity.parse.failed') {
    message = 'Format JSON tidak valid.';
  } else if (err.type === 'entity.too.large') {
    message = 'Ukuran data melebihi batas yang diizinkan.';
  } else if (statusCode < 500) {
    message = err.message;
  }

  res.status(statusCode).json({
    error: message,
  });
}
