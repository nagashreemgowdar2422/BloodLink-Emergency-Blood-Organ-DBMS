import type { Request, Response, NextFunction } from 'express';

export class AppError extends Error {
  statusCode: number;
  code: string;
  details?: unknown;

  constructor(statusCode: number, message: string, code = 'APP_ERROR', details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

const DB_CONNECTION_CODES = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'ETIMEDOUT',
  'ECONNRESET',
  'EHOSTUNREACH',
  'EPIPE',
  '28000',
  '28P01',
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
  '57P01',
  '57P02',
  '57P03',
]);

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const isProduction = process.env.NODE_ENV === 'production';

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      ...(isProduction ? {} : { details: err.details }),
    });
  }

  // PostgreSQL & driver error codes
  const pgErr = err as { code?: string; message?: string; detail?: string; constraint?: string };
  if (pgErr && typeof pgErr.code === 'string') {
    console.error(`[BloodLink DB Error] ${req.method} ${req.path} code=${pgErr.code} constraint=${pgErr.constraint || 'none'}: ${pgErr.message || 'Unknown DB error'}`);

    if (pgErr.code === '23505') {
      return res.status(409).json({
        error: 'A record with this unique value already exists.',
        code: 'UNIQUE_VIOLATION',
        ...(isProduction ? {} : { detail: pgErr.detail, constraint: pgErr.constraint }),
      });
    }
    if (pgErr.code === '23503') {
      return res.status(409).json({
        error: 'Operation blocked by referential integrity constraint (record is referenced by dependent rows).',
        code: 'FOREIGN_KEY_VIOLATION',
        ...(isProduction ? {} : { detail: pgErr.detail, constraint: pgErr.constraint }),
      });
    }
    if (pgErr.code === '23514') {
      return res.status(400).json({
        error: isProduction
          ? 'Submitted value does not satisfy database validation rules.'
          : pgErr.detail || pgErr.message || 'Value violates a database CHECK constraint.',
        code: 'CHECK_VIOLATION',
        ...(isProduction ? {} : { constraint: pgErr.constraint }),
      });
    }
    if (pgErr.code === '22P02' || pgErr.code === '22007' || pgErr.code === '22008') {
      return res.status(400).json({
        error: 'Invalid parameter or date format.',
        code: 'VALIDATION_ERROR',
      });
    }
    if (pgErr.code === 'P0001') {
      return res.status(400).json({
        error: pgErr.message || 'Database business rule rejected this operation.',
        code: 'DB_RULE_VIOLATION',
      });
    }
    if (pgErr.code === '42P01') {
      return res.status(503).json({
        error: 'Database schema is not initialized yet. Contact a system administrator.',
        code: 'SCHEMA_NOT_INITIALIZED',
      });
    }
    if (DB_CONNECTION_CODES.has(pgErr.code)) {
      return res.status(503).json({
        error: 'Database service is temporarily unavailable. Please try again shortly.',
        code: 'DB_CONNECTION_ERROR',
      });
    }
  }

  const safeMsg = err instanceof Error ? err.message : 'Unknown error';
  console.error(`[BloodLink Unhandled Error] ${req.method} ${req.path}: ${safeMsg}`);

  return res.status(500).json({
    error: isProduction ? 'An internal server error occurred.' : safeMsg,
    code: 'INTERNAL_ERROR',
  });
}
