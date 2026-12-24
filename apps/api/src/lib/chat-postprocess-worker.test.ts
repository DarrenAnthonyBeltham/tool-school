import { describe, expect, it } from 'vitest';
import {
  buildDeterministicRollingSummary,
  cleanGeneratedTitle,
  shouldGenerateThreadTitle,
  shouldUpdateRollingSummary
} from './chat-postprocess-worker';

describe('chat-postprocess-worker helpers', () => {
  it('triggers auto-titling at message #2 or when title is still default', () => {
    expect(
      shouldGenerateThreadTitle({ messageCount: 2, currentTitle: 'Draft question' })
    ).toBe(true);
    expect(
      shouldGenerateThreadTitle({ messageCount: 6, currentTitle: 'New Conversation' })
    ).toBe(true);
    expect(
      shouldGenerateThreadTitle({ messageCount: 6, currentTitle: 'HNSW Index Recall' })
    ).toBe(false);
  });

  it('triggers rolling summary at >= 16 messages initially and every 8 messages after', () => {
    expect(
      shouldUpdateRollingSummary({ messageCount: 14, hasExistingSummary: false })
    ).toBe(false);
    expect(
      shouldUpdateRollingSummary({ messageCount: 16, hasExistingSummary: false })
    ).toBe(true);
    expect(
      shouldUpdateRollingSummary({ messageCount: 18, hasExistingSummary: false })
    ).toBe(true);
    expect(
      shouldUpdateRollingSummary({ messageCount: 18, hasExistingSummary: true })
    ).toBe(false);
    expect(
      shouldUpdateRollingSummary({ messageCount: 24, hasExistingSummary: true })
    ).toBe(true);
  });

  it('cleans and truncates generated thread titles', () => {
    expect(cleanGeneratedTitle('  "### `HNSW Cosine Tuning`"  ')).toBe(
      'HNSW Cosine Tuning'
    );
    expect(cleanGeneratedTitle('   ')).toBe('Study Conversation');
    const longTitle = 'word '.repeat(30);
    expect(cleanGeneratedTitle(longTitle).length).toBeLessThanOrEqual(80);
    expect(cleanGeneratedTitle(longTitle).endsWith('...')).toBe(true);
  });

  it('builds a bounded deterministic rolling summary', () => {
    const summary = buildDeterministicRollingSummary(
      [
        { role: 'user', plainText: 'How does HNSW work in pgvector?' },
        { role: 'assistant', plainText: 'HNSW builds layered navigable graphs.' }
      ],
      'Prior focus: cosine distance.'
    );
    expect(summary).toContain('Prior focus: cosine distance.');
    expect(summary).toContain('Learner: How does HNSW work in pgvector?');
    expect(summary).toContain('Tutor: HNSW builds layered navigable graphs.');
    expect(summary.length).toBeLessThanOrEqual(1200);
  });
});
