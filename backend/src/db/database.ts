import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbClient {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  mode: 'POSTGRES_POOL' | 'POSTGRES_LOCAL_DISK';
}

let activeDb: DbClient | null = null;

function createPoolAdapter(pool: pg.Pool): DbClient {
  const clientAdapter: DbClient = {
    mode: 'POSTGRES_POOL',
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
      const res = await pool.query(sql, params);
      return { rows: res.rows as T[], rowCount: res.rowCount ?? res.rows.length };
    },
    async exec(sql: string): Promise<void> {
      await pool.query(sql);
    },
    async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      const conn = await pool.connect();
      try {
        await conn.query('BEGIN');
        const txClient: DbClient = {
          mode: 'POSTGRES_POOL',
          async query<R = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<R>> {
            const res = await conn.query(sql, params);
            return { rows: res.rows as R[], rowCount: res.rowCount ?? res.rows.length };
          },
          async exec(sql: string): Promise<void> {
            await conn.query(sql);
          },
          transaction: async <R>(nested: (inner: DbClient) => Promise<R>) => nested(txClient),
          close: async () => {},
        };
        const result = await fn(txClient);
        await conn.query('COMMIT');
        return result;
      } catch (err) {
        await conn.query('ROLLBACK');
        throw err;
      } finally {
        conn.release();
      }
    },
    async close(): Promise<void> {
      await pool.end();
    },
  };
  return clientAdapter;
}

function createPgliteAdapter(pglite: PGlite): DbClient {
  const clientAdapter: DbClient = {
    mode: 'POSTGRES_LOCAL_DISK',
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
      const res = await pglite.query<T>(sql, params);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    },
    async exec(sql: string): Promise<void> {
      await pglite.exec(sql);
    },
    async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      return pglite.transaction(async (rawTx) => {
        const txClient: DbClient = {
          mode: 'POSTGRES_LOCAL_DISK',
          async query<R = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<R>> {
            const res = await rawTx.query<R>(sql, params);
            return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
          },
          async exec(sql: string): Promise<void> {
            await rawTx.exec(sql);
          },
          transaction: async <R>(nested: (inner: DbClient) => Promise<R>) => nested(txClient),
          close: async () => {},
        };
        return fn(txClient);
      });
    },
    async close(): Promise<void> {
      await pglite.close();
    },
  };
  return clientAdapter;
}

export async function initDatabase(): Promise<DbClient> {
  if (activeDb) return activeDb;

  const databaseUrl = process.env.DATABASE_URL?.trim();
  const cloudSqlSocket = process.env.CLOUD_SQL_CONNECTION_NAME?.trim();
  if (databaseUrl || cloudSqlSocket) {
    const useSsl = process.env.DATABASE_SSL === 'true';
    const poolConfig: pg.PoolConfig = databaseUrl
      ? {
          connectionString: databaseUrl,
          max: Number(process.env.PG_POOL_MAX || 15),
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 10000,
          ...(useSsl ? { ssl: { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false' } } : {}),
        }
      : {
          host: `/cloudsql/${cloudSqlSocket}`,
          user: process.env.DB_USER,
          password: process.env.DB_PASS,
          database: process.env.DB_NAME || 'reclaimai',
          max: Number(process.env.PG_POOL_MAX || 15),
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 10000,
        };
    const pool = new pg.Pool(poolConfig);
    pool.on('error', (err) => {
      console.error(JSON.stringify({ severity: 'ERROR', message: 'Unexpected idle PostgreSQL pool error', error: err.message }));
    });
    await pool.query('SELECT 1');
    activeDb = createPoolAdapter(pool);
  } else {
    const rawDir = process.env.PG_DATA_DIR || (process.env.VERCEL ? '/tmp/reclaimai-pgdata' : './data/pgdata');
    const dataDir = path.isAbsolute(rawDir) ? rawDir : path.resolve(process.cwd(), rawDir);
    fs.mkdirSync(dataDir, { recursive: true });
    const pglite = new PGlite(dataDir);
    await pglite.waitReady;
    activeDb = createPgliteAdapter(pglite);
  }

  // Run schema migrations idempotently (supports tsx dev, compiled dist/, and Vercel /var/task)
  const schemaCandidates = [
    path.resolve(__dirname, 'schema.sql'),
    path.resolve(process.cwd(), 'src/db/schema.sql'),
    path.resolve(process.cwd(), 'backend/dist/db/schema.sql'),
    path.resolve(process.cwd(), 'backend/src/db/schema.sql'),
    path.resolve(__dirname, '../../src/db/schema.sql'),
  ];
  const schemaPath = schemaCandidates.find((p) => fs.existsSync(p));
  if (!schemaPath) {
    throw new Error(`schema.sql not found in candidates: ${schemaCandidates.join(', ')}`);
  }
  const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
  await activeDb.exec(schemaSql);

  // Additive forward-compatible migrations for existing on-disk pgdata directories
  const additiveMigrations = [
    `ALTER TABLE lost_items ADD COLUMN IF NOT EXISTS material VARCHAR(60) NOT NULL DEFAULT 'Unspecified'`,
    `ALTER TABLE found_items ADD COLUMN IF NOT EXISTS material VARCHAR(60) NOT NULL DEFAULT 'Unspecified'`,
    `ALTER TABLE item_images ADD COLUMN IF NOT EXISTS ai_analysis_json JSONB`,
    `ALTER TABLE item_images ADD COLUMN IF NOT EXISTS analysis_source VARCHAR(30) NOT NULL DEFAULT 'FALLBACK_RULE_BASED'`,
    `ALTER TABLE item_images ADD COLUMN IF NOT EXISTS image_quality VARCHAR(25) NOT NULL DEFAULT 'MEDIUM'`,
    `ALTER TABLE item_images ADD COLUMN IF NOT EXISTS contains_reported_object BOOLEAN`,
    `ALTER TABLE matches ADD COLUMN IF NOT EXISTS priority_tier VARCHAR(25) NOT NULL DEFAULT 'POSSIBLE_MATCH'`,
    `ALTER TABLE matches ADD COLUMN IF NOT EXISTS is_fallback BOOLEAN NOT NULL DEFAULT FALSE`,
    `ALTER TABLE matches ADD COLUMN IF NOT EXISTS fallback_notice TEXT`,
    `ALTER TABLE matches ADD COLUMN IF NOT EXISTS advisory_disclaimer TEXT`,
    `ALTER TABLE matches ADD COLUMN IF NOT EXISTS interest_confirmed_at TIMESTAMPTZ`,
    `ALTER TABLE recovery_requests ADD COLUMN IF NOT EXISTS verification_result VARCHAR(25) NOT NULL DEFAULT 'PENDING'`,
    `ALTER TABLE recovery_requests ADD COLUMN IF NOT EXISTS cooldown_until TIMESTAMPTZ`,
  ];
  for (const stmt of additiveMigrations) {
    await activeDb.exec(stmt);
  }
  // Ensure updated CHECK constraints apply cleanly on existing pgdata directories
  await activeDb.exec(`
    DO $$
    BEGIN
      ALTER TABLE matches DROP CONSTRAINT IF EXISTS matches_status_check;
      ALTER TABLE matches ADD CONSTRAINT matches_status_check
        CHECK (status IN ('NEW', 'VERIFICATION_STARTED', 'DISMISSED', 'CONVERTED_TO_CLAIM', 'RETIRED_ITEM_CLOSED'));

      ALTER TABLE recovery_requests DROP CONSTRAINT IF EXISTS recovery_requests_status_check;
      ALTER TABLE recovery_requests ADD CONSTRAINT recovery_requests_status_check
        CHECK (status IN (
          'SUBMITTED', 'UNDER_REVIEW', 'UNCERTAIN_ADMIN_REVIEW', 'FAILED_ATTEMPT', 'CONTESTED', 'AWAITING_2ND_APPROVAL',
          'APPROVED_FOR_PICKUP', 'EXTENDED_HOLD', 'COMPLETED', 'REJECTED', 'REVOKED', 'DISPUTED'
        ));

      ALTER TABLE recovery_requests DROP CONSTRAINT IF EXISTS recovery_requests_attempt_count_check;
      ALTER TABLE recovery_requests ADD CONSTRAINT recovery_requests_attempt_count_check
        CHECK (attempt_count BETWEEN 1 AND 3);

      ALTER TABLE reports_and_abuse DROP CONSTRAINT IF EXISTS reports_and_abuse_abuse_type_check;
      ALTER TABLE reports_and_abuse ADD CONSTRAINT reports_and_abuse_abuse_type_check
        CHECK (abuse_type IN (
          'EXTORTION_UPI', 'FISHING_RING', 'SLA_REFUSAL',
          'FAKE_CLAIM_ATTEMPT', 'NSFW_SPAM', 'MISTAKEN_HANDOVER',
          'AI_MANIPULATION', 'REPEATED_GUESSING'
        ));
    EXCEPTION WHEN others THEN NULL;
    END $$;
  `);

  return activeDb;
}

export function getDb(): DbClient {
  if (!activeDb) {
    throw new Error('Database not initialized. Call initDatabase() before querying.');
  }
  return activeDb;
}

export async function closeDatabase(): Promise<void> {
  if (activeDb) {
    await activeDb.close();
    activeDb = null;
  }
}
