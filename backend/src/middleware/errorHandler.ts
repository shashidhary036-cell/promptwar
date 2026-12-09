import { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';

interface PgLikeError extends Error {
  code?: string;
  detail?: string;
  constraint?: string;
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Validation failed',
      details: err.errors.map((e) => ({ field: e.path.join('.'), message: e.message })),
    });
    return;
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: 'Uploaded file exceeds the 5 MB size limit.' });
      return;
    }
    res.status(400).json({ error: `File upload error: ${err.message}` });
    return;
  }

  const pgErr = err as PgLikeError;
  if (pgErr?.code) {
    switch (pgErr.code) {
      case '23505':
        res.status(409).json({
          error: 'Duplicate record or conflicting action detected.',
          constraint: pgErr.constraint,
        });
        return;
      case '22P02':
        res.status(400).json({ error: 'Invalid identifier or input format.' });
        return;
      case '23503':
        res.status(400).json({ error: 'Referenced record does not exist or cannot be removed while linked.' });
        return;
      case '23514':
        res.status(400).json({ error: 'Input violates database integrity constraints.' });
        return;
      default:
        break;
    }
  }

  const customStatus = (err as { statusCode?: number })?.statusCode;
  if (customStatus && customStatus >= 400 && customStatus < 600) {
    res.status(customStatus).json({ error: err instanceof Error ? err.message : 'Service error' });
    return;
  }

  const message = err instanceof Error ? err.message : 'Unexpected server error';
  if (
    message.includes('Unsupported or spoofed image') ||
    message.includes('Image exceeds') ||
    message.includes('Empty image')
  ) {
    res.status(400).json({ error: message });
    return;
  }

  console.error('[ReclaimAI Backend Error]', err);
  res.status(500).json({ error: 'An internal server error occurred. Please try again.' });
}
