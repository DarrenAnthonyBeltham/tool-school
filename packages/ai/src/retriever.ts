import type { Database } from '@tool-school/db';
import type {
  ChapterChunkMetadata,
  RetrievedChunkCitation
} from '@tool-school/shared';
import { sql } from 'drizzle-orm';
import { AI_TUNING } from './config';

interface RawChunkRow {
  chunk_id: string;
  chapter_id: string;
  chapter_position: number;
  chapter_slug: string;
  chapter_title: string;
  content: string;
  metadata_json: ChapterChunkMetadata | null;
  similarity: number | string;
}

export async function retrieveCourseScopedChunks(params: {
  db: Database;
  courseId: string;
  queryEmbedding: number[];
  topK?: number;
  minSimilarity?: number;
}): Promise<RetrievedChunkCitation[]> {
  const topK = params.topK ?? AI_TUNING.retrieverDefaultTopK;
  const minSimilarity =
    params.minSimilarity ?? AI_TUNING.retrieverDefaultMinSimilarity;
  const vectorLiteral = `[${params.queryEmbedding.join(',')}]`;

  const result = await params.db.execute(sql`
    SELECT
      cc.id AS chunk_id,
      cc.chapter_id AS chapter_id,
      c.position AS chapter_position,
      c.slug AS chapter_slug,
      c.title AS chapter_title,
      cc.content AS content,
      cc.metadata_json AS metadata_json,
      (1 - (cc.embedding <=> ${vectorLiteral}::vector))::float8 AS similarity
    FROM chapter_chunks cc
    INNER JOIN chapters c ON c.id = cc.chapter_id
    WHERE cc.course_id = ${params.courseId}::uuid
    ORDER BY cc.embedding <=> ${vectorLiteral}::vector ASC
    LIMIT ${topK}
  `);

  const rows = result.rows as unknown as RawChunkRow[];

  const mapped: RetrievedChunkCitation[] = [];
  for (const row of rows) {
    const similarity = Number(row.similarity);
    if (!Number.isFinite(similarity) || similarity < minSimilarity) {
      continue;
    }

    mapped.push({
      chunkId: row.chunk_id,
      chapterId: row.chapter_id,
      chapterPosition: Number(row.chapter_position),
      chapterSlug: row.chapter_slug,
      chapterTitle: row.chapter_title,
      heading: row.metadata_json?.heading ?? null,
      page: row.metadata_json?.page ?? null,
      similarity: Number(similarity.toFixed(4)),
      content: row.content
    });
  }

  return mapped;
}