import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { getDb } from './db/database.js';
import { errorHandler } from './middleware/errorHandler.js';
import { globalRateLimiter } from './middleware/rateLimits.js';
import { authRouter } from './routes/authRoutes.js';
import { foundItemsRouter } from './routes/foundItemsRoutes.js';
import { imagesRouter } from './routes/imagesRoutes.js';
import { lostItemsRouter } from './routes/lostItemsRoutes.js';
import { matchesAndRecoveryRouter } from './routes/matchesAndRecoveryRoutes.js';
import { notificationsAndAdminRouter } from './routes/notificationsAndAdminRoutes.js';
import { workflowRouter } from './routes/workflowRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveFrontendDistDir(): string | null {
  if (process.env.SERVE_FRONTEND === 'false' || process.env.VERCEL === '1') return null;
  const candidates = [
    process.env.FRONTEND_DIST_DIR ? path.resolve(process.env.FRONTEND_DIST_DIR) : '',
    path.resolve(process.cwd(), 'public'),
    path.resolve(process.cwd(), '../frontend/dist'),
    path.resolve(__dirname, '../../public'),
  ].filter(Boolean);
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return null;
}

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          connectSrc: ["'self'", 'https:'],
        },
      },
    })
  );

  // Structured Cloud Run request logging (never logs Authorization headers, cookies, or secrets)
  if (process.env.NODE_ENV !== 'test') {
    app.use((req, res, next) => {
      const start = Date.now();
      res.on('finish', () => {
        if (req.path === '/api/health/live') return;
        const latencyMs = Date.now() - start;
        if (process.env.NODE_ENV === 'production') {
          console.log(
            JSON.stringify({
              severity: res.statusCode >= 500 ? 'ERROR' : res.statusCode >= 400 ? 'WARNING' : 'INFO',
              message: `${req.method} ${req.originalUrl} -> ${res.statusCode} (${latencyMs}ms)`,
              httpRequest: {
                requestMethod: req.method,
                requestUrl: req.originalUrl,
                status: res.statusCode,
                latency: `${(latencyMs / 1000).toFixed(3)}s`,
              },
            })
          );
        }
      });
      next();
    });
  }

  const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);
  const allowVercelPreviews = process.env.CORS_ALLOW_VERCEL_PREVIEWS === 'true';

  app.use(
    cors((req, callback) => {
      const origin = req.headers.origin?.replace(/\/$/, '');
      const host = req.get('host');
      const sameOriginHttps = host ? `https://${host}` : '';
      const sameOriginHttp = host ? `http://${host}` : '';

      const isAllowed =
        !origin ||
        origin === sameOriginHttps ||
        origin === sameOriginHttp ||
        allowedOrigins.includes('*') ||
        allowedOrigins.includes(origin) ||
        (allowVercelPreviews && /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin));

      if (isAllowed) {
        callback(null, {
          origin: true,
          credentials: true,
          methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
          allowedHeaders: ['Content-Type', 'Authorization'],
        });
      } else {
        callback(new Error('Origin not allowed by CORS'));
      }
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use('/api', globalRateLimiter);

  // Cloud Run fast liveness probe
  app.get('/api/health/live', (_req, res) => {
    res.json({ status: 'alive', uptimeSeconds: Math.round(process.uptime()) });
  });

  // Cloud Run readiness & DB/AI/Storage telemetry check
  app.get('/api/health', async (_req, res) => {
    try {
      const db = getDb();
      await db.query('SELECT 1');
      res.json({
        status: 'ok',
        service: 'reclaimai-backend',
        version: '1.0.0',
        uptimeSeconds: Math.round(process.uptime()),
        databaseMode: db.mode,
        aiMode: process.env.GEMINI_API_KEY ? 'GEMINI_HYBRID' : 'SQL_FALLBACK',
        storageMode: process.env.GCS_BUCKET_NAME ? 'GCS' : 'LOCAL_QUARANTINE_DISK',
      });
    } catch {
      res.status(503).json({ status: 'degraded', error: 'Database unreachable' });
    }
  });

  app.use('/api/auth', authRouter);
  app.use('/api/lost-items', lostItemsRouter);
  app.use('/api/found-items', foundItemsRouter);
  app.use('/api/images', imagesRouter);
  app.use('/api/workflow', workflowRouter);
  app.use('/api', matchesAndRecoveryRouter);
  app.use('/api', notificationsAndAdminRouter);

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Unified production SPA hosting (used on Google Cloud Run single-service deploys)
  const frontendDist = resolveFrontendDistDir();
  if (frontendDist) {
    app.use(
      express.static(frontendDist, {
        index: false,
        maxAge: '7d',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
