import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';
import { AppError } from './errors.ts';

declare global {
  var _bloodlinkPgPool: Pool | undefined;
  var _bloodlinkPgUrl: string | undefined;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

export function getPool(): Pool {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new AppError(
      503,
      'PostgreSQL DATABASE_URL is not configured. Add DATABASE_URL to your environment (.env or host secrets) and run database setup.',
      'DB_NOT_CONFIGURED'
    );
  }

  if (!global._bloodlinkPgPool || global._bloodlinkPgUrl !== databaseUrl) {
    if (global._bloodlinkPgPool) {
      global._bloodlinkPgPool.end().catch(() => {});
    }

    const sslMode = (process.env.PGSSLMODE || 'prefer').toLowerCase();
    const isLocal = databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1');
    const ssl = sslMode === 'disable' || isLocal ? false : { rejectUnauthorized: false };

    global._bloodlinkPgPool = new Pool({
      connectionString: databaseUrl,
      ssl,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });

    global._bloodlinkPgPool.on('error', (err) => {
      console.error('Unexpected idle PostgreSQL client error:', err.message);
    });

    global._bloodlinkPgUrl = databaseUrl;
  }

  return global._bloodlinkPgPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = []
): Promise<QueryResult<T>> {
  const pool = getPool();
  return pool.query<T>(text, params);
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function checkDbHealth(): Promise<{
  configured: boolean;
  connected: boolean;
  schemaInitialized: boolean;
  serverVersion?: string;
  databaseName?: string;
  error?: string;
  code?: string;
}> {
  if (!isDatabaseConfigured()) {
    return {
      configured: false,
      connected: false,
      schemaInitialized: false,
      code: 'DB_NOT_CONFIGURED',
      error: 'DATABASE_URL environment variable is not set.',
    };
  }

  try {
    const pool = getPool();
    const res = await pool.query<{ version: string; db_name: string; has_users: boolean }>(`
      SELECT
        version() AS version,
        current_database() AS db_name,
        EXISTS (
          SELECT 1 FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'users'
        ) AS has_users
    `);

    const row = res.rows[0];
    return {
      configured: true,
      connected: true,
      schemaInitialized: Boolean(row?.has_users),
      serverVersion: row?.version?.split(' ').slice(0, 2).join(' '),
      databaseName: row?.db_name,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Connection failed';
    return {
      configured: true,
      connected: false,
      schemaInitialized: false,
      code: 'DB_CONNECTION_ERROR',
      error: message,
    };
  }
}
