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

export function createDatabaseClient(databaseUrl: string): {
  db: Database;
  pool: Pool;
} {
  const useSsl = shouldUseSsl(databaseUrl);

  const pool = new Pool({
    connectionString: databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: useSsl ? { rejectUnauthorized: false } : undefined
  });

  const db = drizzle(pool, { schema });
  return { db, pool };
}