import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDatabaseClient } from './client';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
config({ path: path.resolve(currentDir, '../../../.env') });
const migrationsFolder = path.resolve(currentDir, '../drizzle');

async function runMigrations(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL environment variable is required');
  }

  const { db, pool } = createDatabaseClient(databaseUrl);

  try {
    await pool.query('CREATE EXTENSION IF NOT EXISTS vector;');
    await pool.query('CREATE EXTENSION IF NOT EXISTS pgcrypto;');
    await migrate(db, { migrationsFolder });
    process.stdout.write('Database migrations applied successfully.\n');
  } finally {
    await pool.end();
  }
}

runMigrations().catch((error: unknown) => {
  process.stderr.write(`Migration failed: ${String(error)}\n`);
  process.exit(1);
});