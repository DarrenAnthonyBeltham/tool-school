import { describe, expect, it } from 'vitest';
import { mergeHybridChunksWithRrf, type HybridCandidateRow } from './retriever';

function makeCandidate(
  overrides: Partial<HybridCandidateRow> & Pick<HybridCandidateRow, 'chunkId' | 'chapterId'>
): HybridCandidateRow {
  return {
    chapterPosition: 1,
    chapterSlug: 'chapter-one',
    chapterTitle: 'Chapter One',
    heading: 'Overview',
    anchorSlug: 'overview',
    chunkType: 'concept',
    page: null,
    similarity: 0.7,
    content: 'Sample curriculum chunk',
    ...overrides
  };
}

describe('mergeHybridChunksWithRrf', () => {
  it('ranks candidates appearing in both vector and lexical lists ahead of single-source results', () => {
    const vecOnly = makeCandidate({
      chunkId: '11111111-1111-4111-8111-111111111111',
      chapterId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      similarity: 0.91
    });
    const both = makeCandidate({
      chunkId: '22222222-2222-4222-8222-222222222222',
      chapterId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      anchorSlug: 'hnsw-tuning',
      chunkType: 'code',
      similarity: 0.8
    });
    const lexOnly = makeCandidate({
      chunkId: '33333333-3333-4333-8333-333333333333',
      chapterId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      similarity: 0,
      lexicalRank: 0.9
    });

    const merged = mergeHybridChunksWithRrf({
      vectorCandidates: [vecOnly, both],
      lexicalCandidates: [lexOnly, both],
      topK: 2
    });

    expect(merged).toHaveLength(2);
    expect(merged[0]?.chunkId).toBe(both.chunkId);
    expect(merged[0]?.anchorSlug).toBe('hnsw-tuning');
    expect(merged[0]?.chunkType).toBe('code');
    expect(merged[0]?.similarity).toBe(0.8);
  });

  it('boosts chunks belonging to the active chapter', () => {
    const otherChapter = makeCandidate({
      chunkId: '11111111-1111-4111-8111-111111111111',
      chapterId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      similarity: 0.85
    });
    const activeChapter = makeCandidate({
      chunkId: '22222222-2222-4222-8222-222222222222',
      chapterId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      similarity: 0.78
    });

    const merged = mergeHybridChunksWithRrf({
      vectorCandidates: [otherChapter, activeChapter],
      lexicalCandidates: [],
      topK: 2,
      activeChapterId: activeChapter.chapterId,
      rrfK: 60,
      activeChapterBoost: 1.2
    });

    expect(merged[0]?.chunkId).toBe(activeChapter.chunkId);
  });
});
