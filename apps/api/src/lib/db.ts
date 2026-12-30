import { createDatabaseClient } from '@tool-school/db';
import { env, resolveDbSslRejectUnauthorized } from '../env';
import { rootLogger } from './logger';

const client = createDatabaseClient(env.DATABASE_URL, {
  max: env.DB_POOL_MAX,
  queryTimeoutMs: env.DB_QUERY_TIMEOUT_MS,
  statementTimeoutMs: env.DB_STATEMENT_TIMEOUT_MS,
  sslRejectUnauthorized: resolveDbSslRejectUnauthorized(env),
  onPoolError: (error) => {
    rootLogger.error({ err: error }, 'pg_pool_idle_client_error');
  }
});

export const db = client.db;
export const pool = client.pool;