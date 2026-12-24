import { describe, expect, it } from 'vitest';
import {
  chunkChapterContent,
  computeChunkContentHash,
  slugifyHeading
} from './chunker';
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
    expect(chunks[0]?.metadata.anchorSlug).toBe('vector-indexing');
    expect(chunks[0]?.metadata.chunkType).toBe('concept');
    expect(chunks.some((item) => item.metadata.heading === 'HNSW Tuning')).toBe(true);
    expect(chunks.every((item) => item.metadata.chapterTitle === 'PostgreSQL Indexing')).toBe(
      true
    );
    expect(chunks.every((item) => item.contentHash.length === 64)).toBe(true);
  });

  it('preserves fenced code blocks and ignores hash comments inside code fences', () => {
    const markdown = [
      '## Setup Script',
      '',
      'Run the following setup snippet to prepare your environment.',
      '',
      '```bash',
      '# Install dependencies',
      'pnpm install',
      '## Create database extension',
      'psql "$DATABASE_URL" -c "CREATE EXTENSION IF NOT EXISTS vector;"',
      '```',
      '',
      'Verify the extension is available afterwards.'
    ].join('\n');

    const chunks = chunkChapterContent({
      chapterTitle: 'Setup',
      markdown,
      options: { targetChars: 240, overlapChars: 40 }
    });

    expect(chunks.every((chunk) => chunk.metadata.heading === 'Setup Script')).toBe(true);
    const codeChunk = chunks.find((chunk) => chunk.content.includes('```bash'));
    expect(codeChunk).toBeDefined();
    expect(codeChunk?.metadata.chunkType).toBe('code');
    expect(codeChunk?.content).toContain('# Install dependencies');
    expect(codeChunk?.content).toContain('CREATE EXTENSION IF NOT EXISTS vector;');
    expect((codeChunk?.content.match(/```/g) ?? []).length % 2).toBe(0);
  });

  it('splits oversized fenced code blocks with balanced fences', () => {
    const codeLines = Array.from(
      { length: 80 },
      (_, index) => `const value${index} = computeMetric(${index}, "pgvector");`
    );
    const markdown = ['## Large Example', '', '```ts', ...codeLines, '```'].join('\n');

    const chunks = chunkChapterContent({
      chapterTitle: 'Large Code',
      markdown,
      options: { targetChars: 500, overlapChars: 50, maxCodeBlockChars: 600 }
    });

    const codeChunks = chunks.filter((chunk) => chunk.content.includes('computeMetric'));
    expect(codeChunks.length).toBeGreaterThan(2);
    for (const chunk of codeChunks) {
      expect(chunk.metadata.chunkType).toBe('code');
      expect(chunk.content.startsWith('```ts')).toBe(true);
      expect(chunk.content.endsWith('```')).toBe(true);
    }
  });

  it('classifies lab and pdf chunks with deterministic hashes', () => {
    const chunks = chunkChapterContent({
      chapterTitle: 'Hybrid RAG',
      markdown: [
        '## [Hands-On Lab] Build RRF',
        '',
        'Implement Reciprocal Rank Fusion.',
        '',
        '### Required Deliverables',
        '',
        '1. Submit repository link.'
      ].join('\n'),
      pdfPages: [{ pageNumber: 2, text: 'Reference notes on cosine distance.' }]
    });

    const labChunk = chunks.find((item) => item.metadata.chunkType === 'lab');
    const pdfChunk = chunks.find((item) => item.metadata.chunkType === 'pdf');
    expect(labChunk?.metadata.anchorSlug).toBe('hands-on-lab-build-rrf');
    expect(pdfChunk?.metadata.anchorSlug).toBe('pdf-page-2');
    expect(slugifyHeading('Why pgvector? (2026)')).toBe('why-pgvector-2026');
    expect(slugifyHeading(null)).toBeNull();
    if (labChunk) {
      expect(labChunk.contentHash).toBe(
        computeChunkContentHash(labChunk.content, labChunk.metadata)
      );
    }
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