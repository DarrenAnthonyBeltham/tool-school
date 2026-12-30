import { describe, expect, it } from 'vitest';
import {
  buildContextualRetrievalQuery,
  mergeHybridChunksWithRrf,
  type HybridCandidateRow
} from './retriever';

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

describe('buildContextualRetrievalQuery', () => {
  it('returns an empty string when there are no user messages', () => {
    expect(
      buildContextualRetrievalQuery({
        messages: [{ role: 'assistant', content: 'Hello!' }]
      })
    ).toBe('');
  });

  it('keeps self-contained multi-word first-turn queries clean without extra chapter noise', () => {
    const query = buildContextualRetrievalQuery({
      messages: [
        {
          role: 'user',
          content:
            'How do HNSW index parameters ef_construction and m affect pgvector query recall and memory usage?'
        }
      ],
      activeChapterTitle: 'Vector Indexing Fundamentals'
    });

    expect(query).toBe(
      'How do HNSW index parameters ef_construction and m affect pgvector query recall and memory usage?'
    );
  });

  it('contextualizes short follow-up queries with the previous user turn and active chapter title', () => {
    const query = buildContextualRetrievalQuery({
      messages: [
        { role: 'user', content: 'Explain pgvector HNSW indexing trade-offs' },
        { role: 'assistant', content: 'HNSW builds a navigable small world graph...' },
        { role: 'user', content: 'Why does it use more memory?' }
      ],
      activeChapterTitle: 'HNSW Memory Tuning'
    });

    expect(query).toContain('Why does it use more memory?');
    expect(query).toContain('Explain pgvector HNSW indexing trade-offs');
    expect(query).toContain('HNSW Memory Tuning');
    expect(query.length).toBeLessThanOrEqual(600);
  });

  it('contextualizes longer referential follow-up queries containing pronouns or referential phrases', () => {
    const query = buildContextualRetrievalQuery({
      messages: [
        {
          role: 'user',
          content: 'Compare IVFFlat and HNSW indexes for multi-tenant SaaS workloads'
        },
        { role: 'assistant', content: 'Both approximate nearest neighbor indexes...' },
        {
          role: 'user',
          content:
            'Can you explain further how those behave during heavy concurrent writes in production?'
        }
      ]
    });

    expect(query).toContain('how those behave during heavy concurrent writes');
    expect(query).toContain('Compare IVFFlat and HNSW indexes');
  });

  it('includes a concise selectedSnippet excerpt (<= 220 chars) even on first turns', () => {
    const longSnippet = `\`\`\`sql\nCREATE INDEX ON chapter_chunks USING hnsw (embedding vector_cosine_ops) WITH (m = 16, ef_construction = 64);\n${'SELECT id FROM chapter_chunks ORDER BY embedding <=> $1 LIMIT 10; '.repeat(6)}\`\`\``;

    const query = buildContextualRetrievalQuery({
      messages: [
        {
          role: 'user',
          content:
            'Explain every parameter in this index definition and how query latency responds under production load'
        }
      ],
      selectedSnippet: longSnippet
    });

    expect(query).toContain('Explain every parameter in this index definition');
    expect(query).toContain('CREATE INDEX ON chapter_chunks USING hnsw');
    expect(query).not.toContain('```');
    const latestLen =
      'Explain every parameter in this index definition and how query latency responds under production load'
        .length;
    const appendedSnippetLen = query.length - latestLen - 1;
    expect(appendedSnippetLen).toBeGreaterThan(0);
    expect(appendedSnippetLen).toBeLessThanOrEqual(220);
  });

  it('caps the combined contextualized query at 600 characters', () => {
    const query = buildContextualRetrievalQuery({
      messages: [
        { role: 'user', content: 'pgvector '.repeat(80) },
        { role: 'assistant', content: 'Answer...' },
        { role: 'user', content: 'Tell me more detail about that ' + 'indexing '.repeat(45) }
      ],
      selectedSnippet: 'cosine_distance '.repeat(40),
      activeChapterTitle: 'Production Vector Search Architecture '.repeat(10)
    });

    expect(query.length).toBeLessThanOrEqual(600);
    expect(query.startsWith('Tell me more detail about that')).toBe(true);
  });
});
