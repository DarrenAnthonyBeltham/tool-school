import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';
import { eq, sql } from 'drizzle-orm';
import { createDatabaseClient } from '../src/client';
import { courses, users } from '../src/schema/index';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
config({ path: path.resolve(currentDir, '../../../.env') });

interface ExplainRow {
  'QUERY PLAN': string;
}

function buildUnitVectorLiteral(dimensions: number): string {
  const value = (1 / Math.sqrt(dimensions)).toFixed(6);
  return `[${Array.from({ length: dimensions }, () => value).join(',')}]`;
}

async function printExplain(
  title: string,
  executePlan: () => Promise<{ rows: unknown[] }>
): Promise<void> {
  const result = await executePlan();
  const rows = result.rows as ExplainRow[];
  process.stdout.write(`\n=== ${title} ===\n`);
  for (const row of rows) {
    process.stdout.write(`${row['QUERY PLAN']}\n`);
  }
}

async function runBenchmarks(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to run database benchmarks');
  }

  const { db, pool } = createDatabaseClient(databaseUrl);

  try {
    const [courseRows, studentRows] = await Promise.all([
      db
        .select({ id: courses.id, slug: courses.slug })
        .from(courses)
        .where(eq(courses.slug, 'production-rag-systems-with-pgvector'))
        .limit(1),
      db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, 'student@toolschool.dev'))
        .limit(1)
    ]);

    const courseId = courseRows[0]?.id;
    const studentId = studentRows[0]?.id;
    if (!courseId || !studentId) {
      throw new Error('Seeded course or student not found. Run pnpm db:seed first.');
    }

    const vectorLiteral = buildUnitVectorLiteral(1536);

    await printExplain('1. Published Course Catalog Scan', () =>
      db.execute(sql`
        EXPLAIN (ANALYZE, BUFFERS)
        SELECT id, slug, title, category, level, price_idr
        FROM courses
        WHERE status = 'PUBLISHED'
        ORDER BY created_at DESC
        LIMIT 12
      `)
    );

    await printExplain('2. Active Enrollment Entitlement Lookup', () =>
      db.execute(sql`
        EXPLAIN (ANALYZE, BUFFERS)
        SELECT id
        FROM enrollments
        WHERE user_id = ${studentId}::uuid
          AND course_id = ${courseId}::uuid
          AND status = 'ACTIVE'
        LIMIT 1
      `)
    );

    await printExplain('3. Course-Scoped pgvector HNSW Cosine Similarity Search', () =>
      db.execute(sql`
        EXPLAIN (ANALYZE, BUFFERS)
        SELECT
          cc.id,
          cc.chapter_id,
          (1 - (cc.embedding <=> ${vectorLiteral}::vector))::float8 AS similarity
        FROM chapter_chunks cc
        WHERE cc.course_id = ${courseId}::uuid
        ORDER BY cc.embedding <=> ${vectorLiteral}::vector ASC
        LIMIT 5
      `)
    );

    process.stdout.write('\nBenchmark complete.\n');
  } finally {
    await pool.end();
  }
}

runBenchmarks().catch((error: unknown) => {
  process.stderr.write(`Benchmark failed: ${String(error)}\n`);
  process.exit(1);
});