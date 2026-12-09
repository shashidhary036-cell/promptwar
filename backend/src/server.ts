import 'dotenv/config';
import { createApp } from './app.js';
import { closeDatabase, initDatabase } from './db/database.js';
import { seedDatabaseIfEmpty } from './db/seed.js';
import { getJwtSecret } from './middleware/auth.js';

const PORT = Number(process.env.PORT || 4000);
const HOST = process.env.HOST || '0.0.0.0';

function validateProductionConfig() {
  if (process.env.NODE_ENV === 'production') {
    // Throws immediately if JWT_SECRET is missing or < 32 chars
    getJwtSecret();
    const vaultKey = (process.env.VAULT_ENCRYPTION_KEY || process.env.JWT_SECRET)?.trim();
    if (!vaultKey || vaultKey.length < 32) {
      throw new Error('FATAL: VAULT_ENCRYPTION_KEY must be >= 32 characters in production.');
    }
  }
}

async function bootstrap() {
  validateProductionConfig();
  const db = await initDatabase();
  const seeded = process.env.DISABLE_AUTO_SEED === 'true' ? false : await seedDatabaseIfEmpty();
  const app = createApp();

  const server = app.listen(PORT, HOST, () => {
    const aiMode = process.env.GEMINI_API_KEY ? 'GEMINI_HYBRID' : 'SQL_FALLBACK';
    const storageMode = process.env.GCS_BUCKET_NAME ? 'GCS' : 'LOCAL_QUARANTINE_DISK';
    console.log(
      JSON.stringify({
        severity: 'INFO',
        message: `[ReclaimAI] Listening on http://${HOST}:${PORT}`,
        databaseMode: db.mode,
        aiMode,
        storageMode,
        seeded,
        nodeEnv: process.env.NODE_ENV || 'development',
      })
    );
  });

  const shutdown = async () => {
    server.close(async () => {
      await closeDatabase();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error(JSON.stringify({ severity: 'CRITICAL', message: '[ReclaimAI] Startup failed', error: String(err) }));
  process.exit(1);
});
