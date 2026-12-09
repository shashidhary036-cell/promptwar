/**
 * VERCEL SERVERLESS ENTRYPOINT FOR RECLAIMAI EXPRESS BACKEND
 *
 * Lazily initializes PostgreSQL (Cloud/Managed pg.Pool if DATABASE_URL is set,
 * or /tmp/reclaimai-pgdata PGlite fallback) + idempotent demo seed ONCE per warm Lambda,
 * then dispatches incoming /api/* requests to Express.
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Express } from 'express';
import { createApp } from './app.js';
import { initDatabase } from './db/database.js';
import { seedDatabaseIfEmpty } from './db/seed.js';
import { getJwtSecret } from './middleware/auth.js';

let appPromise: Promise<Express> | null = null;

async function bootstrapVercelApp(): Promise<Express> {
  if (process.env.NODE_ENV === 'production') {
    getJwtSecret();
    const vaultKey = (process.env.VAULT_ENCRYPTION_KEY || process.env.JWT_SECRET)?.trim();
    if (!vaultKey || vaultKey.length < 32) {
      throw new Error('FATAL: VAULT_ENCRYPTION_KEY must be >= 32 characters in production.');
    }
  }
  await initDatabase();
  if (process.env.DISABLE_AUTO_SEED !== 'true') {
    await seedDatabaseIfEmpty();
  }
  return createApp();
}

function getReadyApp(): Promise<Express> {
  if (!appPromise) {
    appPromise = bootstrapVercelApp().catch((err) => {
      appPromise = null;
      throw err;
    });
  }
  return appPromise;
}

export default async function handleVercelRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const app = await getReadyApp();
    await new Promise<void>((resolve) => {
      res.once('finish', resolve);
      res.once('close', resolve);
      app(req as Parameters<Express>[0], res as Parameters<Express>[1]);
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Backend initialization failed';
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          error: 'Server initialization error. Verify backend environment variables (JWT_SECRET, VAULT_ENCRYPTION_KEY).',
          detail: process.env.NODE_ENV === 'production' ? undefined : message,
        })
      );
    }
  }
}
