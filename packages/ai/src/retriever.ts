import type { Database } from '@tool-school/db';
import type {
  ChapterChunkMetadata,
  ChapterChunkType,
  RetrievedChunkCitation
} from '@tool-school/shared';
import { sql } from 'drizzle-orm';
import { AI_TUNING } from './config';

const MAX_CONTEXTUAL_QUERY_CHARS = 600;
const MAX_PREVIOUS_TURN_CHARS = 220;
const MAX_SNIPPET_EXCERPT_CHARS = 220;
const MAX_CHAPTER_TITLE_CHARS = 120;
const FOLLOW_UP_WORD_THRESHOLD = 10;

const REFERENTIAL_QUERY_PATTERN =
  /\b(it|its|that|this|they|their|them|those|these|above|earlier|previous|former|latter)\b|\b(more detail|more details|why does|why is|how does that|how does it|what about|explain further|explain that|explain this|compare them|elaborate|go deeper|clarify|same thing)\b/i;

export interface BuildContextualRetrievalQueryParams {
  messages: ReadonlyArray<{ role: string; content: string }>;
  selectedSnippet?: string | null;
  activeChapterTitle?: string | null;
}

function normalizeQueryFragment(value: string): string {
  return value
    .replace(/```[a-zA-Z0-9_-]*\s*/g, ' ')
    .replace(/```/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateAtWordBoundary(value: string, maxChars: number): string {
  if (value.length <= maxChars) {
    return value;
  }
  const sliced = value.slice(0, maxChars);
  const lastSpace = sliced.lastIndexOf(' ');
  if (lastSpace > Math.floor(maxChars * 0.6)) {
    return sliced.slice(0, lastSpace).trimEnd();
  }
  return sliced.trimEnd();
}

function isFollowUpOrReferentialQuery(query: string): boolean {
  const words = query.split(/\s+/).filter(Boolean);
  if (words.length < FOLLOW_UP_WORD_THRESHOLD) {
    return true;
  }
  return REFERENTIAL_QUERY_PATTERN.test(query);
}

export function buildContextualRetrievalQuery(
  params: BuildContextualRetrievalQueryParams
): string {
  const userMessages = params.messages
    .filter((message) => message.role === 'user')
    .map((message) => normalizeQueryFragment(message.content))
    .filter((content) => content.length > 0);

  const latestUser = userMessages[userMessages.length - 1] ?? '';
  if (!latestUser) {
    return '';
  }

  const followUp = isFollowUpOrReferentialQuery(latestUser);
  const fragments: string[] = [
    truncateAtWordBoundary(latestUser, MAX_CONTEXTUAL_QUERY_CHARS)
  ];
  const seenLower = latestUser.toLowerCase();

  const appendFragment = (raw: string, maxFragmentChars: number) => {
    const cleaned = truncateAtWordBoundary(
      normalizeQueryFragment(raw),
      maxFragmentChars
    );
    if (!cleaned) {
      return;
    }
    const lowerCleaned = cleaned.toLowerCase();
    if (seenLower.includes(lowerCleaned)) {
      return;
    }
    const currentLength = fragments.reduce(
      (sum, item, idx) => sum + item.length + (idx > 0 ? 1 : 0),
      0
    );
    const remaining = MAX_CONTEXTUAL_QUERY_CHARS - currentLength - 1;
    if (remaining < 16) {
      return;
    }
    const bounded = truncateAtWordBoundary(cleaned, remaining);
    if (bounded.length > 0) {
      fragments.push(bounded);
    }
  };

  const snippet = params.selectedSnippet
    ? normalizeQueryFragment(params.selectedSnippet)
    : '';
  if (snippet.length > 0) {
    appendFragment(snippet, MAX_SNIPPET_EXCERPT_CHARS);
  }

  if (followUp) {
    for (let idx = userMessages.length - 2; idx >= 0; idx -= 1) {
      const prev = userMessages[idx];
      if (prev && prev.toLowerCase() !== seenLower) {
        appendFragment(prev, MAX_PREVIOUS_TURN_CHARS);
        break;
      }
    }

    if (params.activeChapterTitle) {
      appendFragment(params.activeChapterTitle, MAX_CHAPTER_TITLE_CHARS);
    }
  }

  return truncateAtWordBoundary(fragments.join(' '), MAX_CONTEXTUAL_QUERY_CHARS);
}

interface RawVectorChunkRow {
  chunk_id: string;
  chapter_id: string;
  chapter_position: number;
  chapter_slug: string;
  chapter_title: string;
  content: string;
  metadata_json: ChapterChunkMetadata | null;
  similarity: number | string;
}

interface RawLexicalChunkRow {
  chunk_id: string;
  chapter_id: string;
  chapter_position: number;
  chapter_slug: string;
  chapter_title: string;
  content: string;
  metadata_json: ChapterChunkMetadata | null;
  lexical_rank: number | string;
}

function isBaseChunkRow(value: unknown): value is {
  chunk_id: string;
  chapter_id: string;
  chapter_position: number | string;
  chapter_slug: string;
  chapter_title: string;
  content: string;
  metadata_json: ChapterChunkMetadata | null;
} {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const row = value as Record<string, unknown>;
  return (
    typeof row.chunk_id === 'string' &&
    typeof row.chapter_id === 'string' &&
    (typeof row.chapter_position === 'number' ||
      typeof row.chapter_position === 'string') &&
    typeof row.chapter_slug === 'string' &&
    typeof row.chapter_title === 'string' &&
    typeof row.content === 'string'
  );
}

function isRawVectorChunkRow(value: unknown): value is RawVectorChunkRow {
  if (!isBaseChunkRow(value)) {
    return false;
  }
  const similarity = (value as Record<string, unknown>).similarity;
  return typeof similarity === 'number' || typeof similarity === 'string';
}

function isRawLexicalChunkRow(value: unknown): value is RawLexicalChunkRow {
  if (!isBaseChunkRow(value)) {
    return false;
  }
  const lexicalRank = (value as Record<string, unknown>).lexical_rank;
  return typeof lexicalRank === 'number' || typeof lexicalRank === 'string';
}

export interface HybridCandidateRow {
  chunkId: string;
  chapterId: string;
  chapterPosition: number;
  chapterSlug: string;
  chapterTitle: string;
  heading: string | null;
  anchorSlug: string | null;
  chunkType?: ChapterChunkType;
  page: number | null;
  similarity: number;
  lexicalRank?: number;
  content: string;
}

export function mergeHybridChunksWithRrf(params: {
  vectorCandidates: readonly HybridCandidateRow[];
  lexicalCandidates: readonly HybridCandidateRow[];
  topK: number;
  activeChapterId?: string | null;
  rrfK?: number;
  activeChapterBoost?: number;
}): RetrievedChunkCitation[] {
  const rrfK = params.rrfK ?? 60;
  const activeChapterBoost = params.activeChapterBoost ?? 1.2;
  const entries = new Map<string, { score: number; chunk: HybridCandidateRow }>();

  for (const [index, candidate] of params.vectorCandidates.entries()) {
    const rankScore = 1 / (rrfK + index + 1);
    const existing = entries.get(candidate.chunkId);
    if (existing) {
      existing.score += rankScore;
      existing.chunk = {
        ...existing.chunk,
        similarity: Math.max(existing.chunk.similarity, candidate.similarity)
      };
    } else {
      entries.set(candidate.chunkId, { score: rankScore, chunk: candidate });
    }
  }

  for (const [index, candidate] of params.lexicalCandidates.entries()) {
    const rankScore = 1 / (rrfK + index + 1);
    const existing = entries.get(candidate.chunkId);
    if (existing) {
      existing.score += rankScore;
      existing.chunk = {
        ...existing.chunk,
        similarity: Math.max(existing.chunk.similarity, candidate.similarity),
        lexicalRank: candidate.lexicalRank ?? existing.chunk.lexicalRank
      };
    } else {
      entries.set(candidate.chunkId, { score: rankScore, chunk: candidate });
    }
  }

  const ranked = Array.from(entries.values())
    .map((entry) => {
      const boostedScore =
        params.activeChapterId && entry.chunk.chapterId === params.activeChapterId
          ? entry.score * activeChapterBoost
          : entry.score;
      return { ...entry, score: boostedScore };
    })
    .sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      return b.chunk.similarity - a.chunk.similarity;
    })
    .slice(0, params.topK);

  return ranked.map(({ chunk }) => ({
    chunkId: chunk.chunkId,
    chapterId: chunk.chapterId,
    chapterPosition: chunk.chapterPosition,
    chapterSlug: chunk.chapterSlug,
    chapterTitle: chunk.chapterTitle,
    heading: chunk.heading,
    anchorSlug: chunk.anchorSlug,
    chunkType: chunk.chunkType,
    page: chunk.page,
    similarity: Number(chunk.similarity.toFixed(4)),
    content: chunk.content
  }));
}

export async function retrieveCourseScopedChunks(params: {
  db: Database;
  courseId: string;
  queryEmbedding: number[];
  queryText?: string;
  activeChapterId?: string | null;
  topK?: number;
  minSimilarity?: number;
  rrfK?: number;
  activeChapterBoost?: number;
}): Promise<RetrievedChunkCitation[]> {
  const topK = params.topK ?? AI_TUNING.retrieverDefaultTopK;
  const minSimilarity =
    params.minSimilarity ?? AI_TUNING.retrieverDefaultMinSimilarity;
  const vectorLiteral = `[${params.queryEmbedding.join(',')}]`;
  const trimmedQuery = params.queryText?.trim() ?? '';
  const candidateLimit = Math.max(topK * 3, 15);

  const vectorPromise = params.db.execute(sql`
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
    LIMIT ${candidateLimit}
  `);

  const lexicalPromise =
    trimmedQuery.length > 0
      ? params.db.execute(sql`
          SELECT
            cc.id AS chunk_id,
            cc.chapter_id AS chapter_id,
            c.position AS chapter_position,
            c.slug AS chapter_slug,
            c.title AS chapter_title,
            cc.content AS content,
            cc.metadata_json AS metadata_json,
            ts_rank_cd(cc.search_vector, plainto_tsquery('english', ${trimmedQuery}))::float8 AS lexical_rank
          FROM chapter_chunks cc
          INNER JOIN chapters c ON c.id = cc.chapter_id
          WHERE cc.course_id = ${params.courseId}::uuid
            AND cc.search_vector @@ plainto_tsquery('english', ${trimmedQuery})
          ORDER BY lexical_rank DESC
          LIMIT ${candidateLimit}
        `)
      : Promise.resolve(null);

  const [vectorResult, lexicalResult] = await Promise.all([vectorPromise, lexicalPromise]);

  const vectorRows: RawVectorChunkRow[] = [];
  if (Array.isArray(vectorResult.rows)) {
    for (const rawRow of vectorResult.rows) {
      if (isRawVectorChunkRow(rawRow)) {
        vectorRows.push(rawRow);
      }
    }
  }
  const vectorCandidates: HybridCandidateRow[] = [];
  for (const row of vectorRows) {
    const similarity = Number(row.similarity);
    if (!Number.isFinite(similarity) || similarity < minSimilarity) {
      continue;
    }
    vectorCandidates.push({
      chunkId: row.chunk_id,
      chapterId: row.chapter_id,
      chapterPosition: Number(row.chapter_position),
      chapterSlug: row.chapter_slug,
      chapterTitle: row.chapter_title,
      heading: row.metadata_json?.heading ?? null,
      anchorSlug: row.metadata_json?.anchorSlug ?? null,
      chunkType: row.metadata_json?.chunkType,
      page: row.metadata_json?.page ?? null,
      similarity,
      content: row.content
    });
  }

  const lexicalCandidates: HybridCandidateRow[] = [];
  if (lexicalResult) {
    const lexicalRows: RawLexicalChunkRow[] = [];
    if (Array.isArray(lexicalResult.rows)) {
      for (const rawRow of lexicalResult.rows) {
        if (isRawLexicalChunkRow(rawRow)) {
          lexicalRows.push(rawRow);
        }
      }
    }
    for (const row of lexicalRows) {
      const lexicalRank = Number(row.lexical_rank);
      if (!Number.isFinite(lexicalRank) || lexicalRank <= 0) {
        continue;
      }
      lexicalCandidates.push({
        chunkId: row.chunk_id,
        chapterId: row.chapter_id,
        chapterPosition: Number(row.chapter_position),
        chapterSlug: row.chapter_slug,
        chapterTitle: row.chapter_title,
        heading: row.metadata_json?.heading ?? null,
        anchorSlug: row.metadata_json?.anchorSlug ?? null,
        chunkType: row.metadata_json?.chunkType,
        page: row.metadata_json?.page ?? null,
        similarity: 0,
        lexicalRank,
        content: row.content
      });
    }
  }

  return mergeHybridChunksWithRrf({
    vectorCandidates,
    lexicalCandidates,
    topK,
    activeChapterId: params.activeChapterId,
    rrfK: params.rrfK,
    activeChapterBoost: params.activeChapterBoost
  });
}
