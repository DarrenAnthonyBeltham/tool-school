import { createDatabaseClient } from '@tool-school/db';
import { env } from '../env';

const client = createDatabaseClient(env.DATABASE_URL);

export const db = client.db;
export const pool = client.pool;