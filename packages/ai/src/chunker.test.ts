import { describe, expect, it } from 'vitest';
import { chunkChapterContent } from './chunker';
import { computeDeterministicEmbedding, EMBEDDING_DIMENSIONS } from './embeddings';
import { estimateTokenCostUsd } from './openrouter';

describe('Structure-aware chapter chunker', () => {
  it('preserves markdown headings and splits long sections with overlap', () => {
    const repeatedParagraph =
      'PostgreSQL HNSW indexes accelerate cosine similarity search inside transactional workloads. '.repeat(
        45
      );

    const markdown = [
      '# Vector Indexing',
      '',
      'Intro paragraph explaining why vector indexes matter.',
      '',
      '## HNSW Tuning',
      '',
      repeatedParagraph
    ].join('\n');

    const chunks = chunkChapterContent({
      chapterTitle: 'PostgreSQL Indexing',
      markdown,
      options: { targetChars: 800, overlapChars: 120 }
    });

    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks[0]?.metadata.heading).toBe('Vector Indexing');
    expect(chunks.some((item) => item.metadata.heading === 'HNSW Tuning')).toBe(true);
    expect(chunks.every((item) => item.metadata.chapterTitle === 'PostgreSQL Indexing')).toBe(
      true
    );
  });

  it('produces unit-normalized 1536-dimensional deterministic embeddings', () => {
    const vec = computeDeterministicEmbedding('pgvector HNSW cosine similarity index');
    expect(vec.length).toBe(EMBEDDING_DIMENSIONS);
    const norm = Math.sqrt(vec.reduce((sum, value) => sum + value * value, 0));
    expect(norm).toBeGreaterThan(0.99);
    expect(norm).toBeLessThan(1.01);
  });

  it('estimates model token cost in USD', () => {
    const cost = estimateTokenCostUsd('google/gemini-2.5-flash', 1000, 500);
    expect(Number(cost)).toBeGreaterThan(0);
  });
});