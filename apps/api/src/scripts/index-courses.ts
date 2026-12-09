import { chapters, courses } from '@tool-school/db';
import { eq, ne } from 'drizzle-orm';
import { indexChapterById } from '../lib/chapter-indexer';
import { db, pool } from '../lib/db';

async function indexPendingChapters(): Promise<void> {
  const reindexAll = process.argv.includes('--all');

  const query = db
    .select({
      chapterId: chapters.id,
      courseId: chapters.courseId,
      courseSlug: courses.slug,
      title: chapters.title
    })
    .from(chapters)
    .innerJoin(courses, eq(chapters.courseId, courses.id));

  const targets = reindexAll
    ? await query
    : await query.where(ne(chapters.indexStatus, 'READY'));

  let totalChunks = 0;
  for (const target of targets) {
    const result = await indexChapterById({
      chapterId: target.chapterId,
      courseId: target.courseId,
      courseSlug: target.courseSlug
    });
    if (result.indexed) {
      totalChunks += result.chunkCount;
      process.stdout.write(
        `Indexed "${target.title}" (${result.chunkCount} chunks)\n`
      );
    }
  }

  process.stdout.write(
    `Completed indexing ${targets.length} chapter(s) (${totalChunks} total chunks).\n`
  );
}

indexPendingChapters()
  .catch((error: unknown) => {
    process.stderr.write(`Chapter indexing failed: ${String(error)}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
