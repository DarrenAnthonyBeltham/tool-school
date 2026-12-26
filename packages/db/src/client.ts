import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema/index';

export type Database = NodePgDatabase<typeof schema>;

function shouldUseSsl(databaseUrl: string): boolean {
  if (databaseUrl.includes('sslmode=disable')) {
    return false;
  }
  if (databaseUrl.includes('sslmode=require')) {
    return true;
  }
  try {
    const host = new URL(databaseUrl).hostname;
    return host !== 'localhost' && host !== '127.0.0.1' && host !== 'postgres';
  } catch {
    return false;
  }
}

export interface DatabaseClientOptions {
  max?: number;
  idleTimeoutMillis?: number;
  connectionTimeoutMillis?: number;
  queryTimeoutMs?: number;
  statementTimeoutMs?: number;
  idleInTransactionSessionTimeoutMs?: number;
  sslRejectUnauthorized?: boolean;
  onPoolError?: (error: Error) => void;
}

function isPooledNeonHost(databaseUrl: string): boolean {
  try {
    return new URL(databaseUrl).hostname.includes('-pooler.');
  } catch {
    return false;
  }
}

export function createDatabaseClient(
  databaseUrl: string,
  options?: DatabaseClientOptions
): {
  db: Database;
  pool: Pool;
} {
  const useSsl = shouldUseSsl(databaseUrl);
  const pooledNeon = isPooledNeonHost(databaseUrl);
  const statementTimeoutMs = options?.statementTimeoutMs ?? 15_000;
  const idleInTxTimeoutMs = options?.idleInTransactionSessionTimeoutMs ?? 30_000;

  const pool = new Pool({
    connectionString: databaseUrl,
    max: options?.max ?? 15,
    idleTimeoutMillis: options?.idleTimeoutMillis ?? 30_000,
    connectionTimeoutMillis: options?.connectionTimeoutMillis ?? 10_000,
    query_timeout: options?.queryTimeoutMs ?? 20_000,
    ...(pooledNeon
      ? {}
      : {
          statement_timeout: statementTimeoutMs,
          idle_in_transaction_session_timeout: idleInTxTimeoutMs
        }),
    ssl: useSsl
      ? { rejectUnauthorized: options?.sslRejectUnauthorized ?? false }
      : undefined
  });

  pool.on('error', (error) => {
    options?.onPoolError?.(error);
  });

  const db = drizzle(pool, { schema });
  return { db, pool };
}